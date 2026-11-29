// /api/dados/** over HTTP, with a temporary DATA_DIR: companies CRUD, states with 409 versioning,
// backup round trip and import validation, "erase all" confirmation, body limits, and the app
// guards (Host/Origin, token, rate limit, public mode without token, CORS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { subir, raiz } from '../lib/servidor.js';

const MiB = 1024 * 1024;
const TOKEN = 'segredo-de-teste-com-32-caracteres!';
const versaoApp = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).version;

async function comDados(env, fn) {
  const pasta = mkdtempSync(join(tmpdir(), 'rotas-dados-'));
  const s = await subir({ DATA_DIR: pasta, ...env });
  try { return await fn(s, pasta); } finally { await s.fechar(); rmSync(pasta, { recursive: true, force: true }); }
}

const criar = (s, corpo, headers) => s.chamar('/api/dados/empresas', { method: 'POST', body: corpo, headers });

function hojeLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('GET /api/dados sem nada salvo: lista vazia, diz onde fica o arquivo e não cria nada', () => comDados({}, async (s, pasta) => {
  const r = await s.chamar('/api/dados');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { pasta, arquivo: join(pasta, 'dados.db'), empresas: [] });
  assert.equal(existsSync(join(pasta, 'dados.db')), false);
}));

test('empresas: criar, listar por nome, alterar, apagar (com os estados)', () => comDados({}, async (s, pasta) => {
  const r = await criar(s, { nome: '  Zebra Serviços  ', cnpj: '12.abc.345/01de-35', regime: 'regular' });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.json), ['id', 'nome', 'cnpj', 'regime', 'criadaEm', 'atualizadaEm']);
  assert.equal(r.json.nome, 'Zebra Serviços');
  assert.equal(r.json.cnpj, '12ABC34501DE35');
  assert.ok(existsSync(join(pasta, 'dados.db')), 'arquivo criado na primeira gravação');
  for (const nome of ['Éden Ltda', 'abacate ME', 'Ágata']) assert.equal((await criar(s, { nome, regime: 'simples' })).status, 201);
  assert.deepEqual((await s.chamar('/api/dados')).json.empresas.map((e) => e.nome), ['abacate ME', 'Ágata', 'Éden Ltda', 'Zebra Serviços']);

  const id = r.json.id;
  const alt = await s.chamar(`/api/dados/empresas/${id}`, { method: 'PUT', body: { nome: 'Zebra Serviços Ltda', cnpj: null } });
  assert.equal(alt.status, 200);
  assert.equal(alt.json.nome, 'Zebra Serviços Ltda');
  assert.equal(alt.json.cnpj, null);
  assert.equal(alt.json.regime, 'regular', 'campo não enviado fica como estava');
  assert.equal(alt.json.criadaEm, r.json.criadaEm);
  assert.ok(alt.json.atualizadaEm >= r.json.atualizadaEm);
  // the object the client got back can be sent as is (read-only fields are ignored)
  assert.equal((await s.chamar(`/api/dados/empresas/${id}`, { method: 'PUT', body: alt.json })).status, 200);
  assert.equal((await s.chamar(`/api/dados/empresas/${id.toUpperCase()}`, { method: 'PUT', body: { regime: 'simples' } })).json.regime, 'simples');

  assert.equal((await s.chamar(`/api/dados/empresas/${id}/estado/simples`, { method: 'PUT', body: { dados: { x: 1 } } })).status, 200);
  assert.equal((await s.chamar(`/api/dados/empresas/${id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await s.chamar(`/api/dados/empresas/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await s.chamar(`/api/dados/empresas/${id}/estado/simples`)).status, 404);
  assert.equal((await s.chamar('/api/dados')).json.empresas.length, 3);
  const inexistente = '0b7e9c1a-1111-4222-8333-444455556666';
  assert.equal((await s.chamar(`/api/dados/empresas/${inexistente}`, { method: 'PUT', body: { nome: 'x' } })).status, 404);
  assert.equal((await s.chamar('/api/dados/empresas/nao-e-uuid', { method: 'PUT', body: { nome: 'x' } })).status, 404);
  assert.equal((await s.chamar('/api/dados/empresas/nao-e-uuid', { method: 'DELETE' })).status, 404);
}));

test('empresas: entrada inválida → 400 com mensagem em português', () => comDados({}, async (s) => {
  const casos = [
    [{ regime: 'simples' }, /nome/],
    [{ nome: '   ', regime: 'simples' }, /nome/],
    [{ nome: 'x'.repeat(121), regime: 'simples' }, /120 caracteres/],
    [{ nome: 'a\u0000b', regime: 'simples' }, /caracteres inválidos/],
    [{ nome: 'Loja', regime: 'lucro-real' }, /regime inválido/],
    [{ nome: 'Loja', regime: 'simples', cnpj: '123' }, /CNPJ ou CPF inválido/],
    [{ nome: 'Loja', regime: 'simples', cnpj: 12345678000195 }, /CNPJ ou CPF inválido/],
    [{ nome: 'Loja', regime: 'simples', apelido: 'x' }, /campo desconhecido: "apelido"/],
    [['Loja'], /JSON/],
    ['"Loja"', /JSON/],
  ];
  for (const [corpo, msg] of casos) {
    const r = await criar(s, corpo, { 'content-type': 'application/json' });
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.match(r.json.erro, msg, JSON.stringify(corpo));
  }
  assert.equal((await s.chamar('/api/dados/empresas', { method: 'POST', body: '{"nome":' })).json.erro, 'JSON inválido.');
  const e = (await criar(s, { nome: 'Loja', regime: 'simples' })).json;
  assert.equal((await s.chamar(`/api/dados/empresas/${e.id}`, { method: 'PUT', body: { regime: 'mei' } })).status, 400);
  assert.equal((await s.chamar(`/api/dados/empresas/${e.id}`, { method: 'PUT', body: [] })).status, 400);
  assert.equal((await s.chamar('/api/dados')).json.empresas.length, 1, 'nada gravado pelas entradas inválidas');
}));

test('estado por empresa: versões, 409 quando outra aba salvou antes, dados de volta como foram', () => comDados({}, async (s) => {
  const { id } = (await criar(s, { nome: 'Loja', regime: 'simples' })).json;
  const url = `/api/dados/empresas/${id}/estado/simples`;
  // nothing saved yet: 200 with version 0 (no 404 in the browser console); 404 only for a missing company
  const vazio = await s.chamar(url);
  assert.equal(vazio.status, 200);
  assert.deepEqual(vazio.json, { versao: 0, dados: null, atualizadoEm: null });

  const dados = { notas: [{ id: 'n1', valor: '1234.50', cancelada: false, itens: [1, null, 'São Paulo'] }], rbt12: '120000.00', obs: null };
  const g1 = await s.chamar(url, { method: 'PUT', body: { dados, versao: 0 } });
  assert.equal(g1.status, 200);
  assert.deepEqual(Object.keys(g1.json), ['versao', 'atualizadoEm']);
  assert.equal(g1.json.versao, 1);
  const lido = await s.chamar(url);
  assert.deepEqual(lido.json, { versao: 1, dados, atualizadoEm: g1.json.atualizadoEm });

  assert.equal((await s.chamar(url, { method: 'PUT', body: { dados: { a: 2 }, versao: 1 } })).json.versao, 2);
  const conflito = await s.chamar(url, { method: 'PUT', body: { dados: { a: 'aba velha' }, versao: 1 } });
  assert.equal(conflito.status, 409);
  assert.equal(conflito.json.versao, 2);
  assert.equal(typeof conflito.json.atualizadoEm, 'string');
  assert.match(conflito.json.erro, /outra aba/);
  assert.deepEqual((await s.chamar(url)).json.dados, { a: 2 });
  assert.equal((await s.chamar(url, { method: 'PUT', body: { dados: 'sem versão grava por cima' } })).json.versao, 3);
  assert.equal((await s.chamar(url, { method: 'PUT', body: { dados: null, versao: 3 } })).json.versao, 4);
  assert.deepEqual((await s.chamar(url)).json.dados, null);

  const nunca = await s.chamar(`/api/dados/empresas/${id}/estado/meses`, { method: 'PUT', body: { dados: [], versao: 7 } });
  assert.equal(nunca.status, 409);
  assert.deepEqual([nunca.json.versao, nunca.json.atualizadoEm], [0, null]);
  for (const chave of ['regular', 'meses', 'preferencias', 'a', 'x'.repeat(40), 'ano-2026']) {
    assert.equal((await s.chamar(`/api/dados/empresas/${id}/estado/${chave}`, { method: 'PUT', body: { dados: 1 } })).status, 200, chave);
  }
  for (const chave of ['Simples', 'x'.repeat(41), 'a_b', 'a.b', '%20']) {
    assert.equal((await s.chamar(`/api/dados/empresas/${id}/estado/${chave}`, { method: 'PUT', body: { dados: 1 } })).status, 400, chave);
    assert.equal((await s.chamar(`/api/dados/empresas/${id}/estado/${chave}`)).status, 400, chave);
  }
  for (const corpo of [{}, { versao: 1 }, { dados: 1, versao: -1 }, { dados: 1, versao: 1.5 }, { dados: 1, versao: '1' }, { dados: 1, outro: 2 }, [1]]) {
    assert.equal((await s.chamar(url, { method: 'PUT', body: corpo })).status, 400, JSON.stringify(corpo));
  }
  const outra = '0b7e9c1a-1111-4222-8333-444455556666';
  assert.equal((await s.chamar(`/api/dados/empresas/${outra}/estado/simples`, { method: 'PUT', body: { dados: 1 } })).status, 404);
  const semEmpresa = await s.chamar(`/api/dados/empresas/${outra}/estado/simples`);
  assert.equal(semEmpresa.status, 404);
  assert.match(semEmpresa.json.erro, /Empresa não encontrada/);
}));

test('estado nunca salvo: duas abas mandam versao 0 e a segunda recebe 409', () => comDados({}, async (s) => {
  const { id } = (await criar(s, { nome: 'Loja', regime: 'simples' })).json;
  const url = `/api/dados/empresas/${id}/estado/simples`;
  assert.equal((await s.chamar(url)).json.versao, 0);
  const a = await s.chamar(url, { method: 'PUT', body: { dados: { notas: ['trabalho da aba A'] }, versao: 0 } });
  assert.equal(a.json.versao, 1);
  const b = await s.chamar(url, { method: 'PUT', body: { dados: { notas: ['aba B'] }, versao: 0 } });
  assert.equal(b.status, 409);
  assert.equal(b.json.versao, 1);
  assert.deepEqual((await s.chamar(url)).json.dados, { notas: ['trabalho da aba A'] });
}));

test('estado com níveis demais: 400 com mensagem clara (não 500), também no backup', () => comDados({}, async (s) => {
  const { id } = (await criar(s, { nome: 'Loja', regime: 'simples' })).json;
  const url = `/api/dados/empresas/${id}/estado/fundo`;
  const aninhado = (n) => JSON.parse('['.repeat(n) + ']'.repeat(n));
  const ok = await s.chamar(url, { method: 'PUT', body: { dados: aninhado(256) } });
  assert.equal(ok.status, 200);
  const r = await s.chamar(url, { method: 'PUT', body: { dados: aninhado(257) } });
  assert.equal(r.status, 400);
  assert.match(r.json.erro, /níveis demais \(no máximo 256/);
  const enorme = `{"dados":${'['.repeat(200000)}${']'.repeat(200000)}}`;
  const r2 = await s.chamar(url, { method: 'PUT', body: enorme, headers: { 'content-type': 'application/json' } });
  assert.equal(r2.status, 400);
  assert.match(r2.json.erro, /níveis demais/);
  // the 256-level state still exports
  const exp = await s.chamar('/api/dados/backup');
  assert.equal(exp.status, 200);
  const backup = { ...exp.json, empresas: [{ ...exp.json.empresas[0], estados: { fundo: aninhado(257) } }] };
  const imp = await s.chamar('/api/dados/backup', { method: 'POST', body: backup });
  assert.equal(imp.status, 400);
  assert.match(imp.json.erro, /empresa 1: o estado "fundo" tem níveis demais/);
}));

test('backup: exportar, apagar tudo, importar e conferir; importar por cima continua as versões', () => comDados({}, async (s) => {
  const a = (await criar(s, { nome: 'Alfa', cnpj: '12345678000195', regime: 'simples' })).json;
  const b = (await criar(s, { nome: 'Beta', regime: 'regular' })).json;
  await s.chamar(`/api/dados/empresas/${a.id}/estado/simples`, { method: 'PUT', body: { dados: { notas: ['ç', 1.5] } } });
  await s.chamar(`/api/dados/empresas/${a.id}/estado/preferencias`, { method: 'PUT', body: { dados: { tema: 'escuro' } } });
  await s.chamar(`/api/dados/empresas/${b.id}/estado/regular`, { method: 'PUT', body: { dados: [] } });

  const exp = await s.chamar('/api/dados/backup');
  assert.equal(exp.status, 200);
  assert.match(exp.headers['content-type'], /^application\/json/);
  assert.equal(exp.headers['content-disposition'], `attachment; filename="calculadora-tributos-backup-${hojeLocal()}.json"`);
  assert.equal(exp.json.formato, 'calculadora-tributos-backup');
  assert.equal(exp.json.versao, 1);
  assert.ok(!Number.isNaN(Date.parse(exp.json.exportadoEm)));
  assert.deepEqual(exp.json.empresas, [
    { ...a, estados: { preferencias: { tema: 'escuro' }, simples: { notas: ['ç', 1.5] } } },
    { ...b, estados: { regular: [] } },
  ]);

  assert.equal((await s.chamar('/api/dados', { method: 'DELETE', headers: { 'x-confirmar': 'apagar-tudo' } })).status, 204);
  assert.deepEqual((await s.chamar('/api/dados')).json.empresas, []);
  const imp = await s.chamar('/api/dados/backup', { method: 'POST', body: exp.texto, headers: { 'content-type': 'application/json' } });
  assert.equal(imp.status, 200);
  assert.deepEqual(imp.json, { importadas: 2 });
  const de2 = await s.chamar('/api/dados/backup');
  assert.deepEqual(de2.json.empresas, exp.json.empresas);

  // importing over existing data replaces by id and bumps state versions (open tabs get 409)
  const antes = (await s.chamar(`/api/dados/empresas/${a.id}/estado/simples`)).json.versao;
  const outro = { ...exp.json, empresas: [{ ...exp.json.empresas[0], nome: 'Alfa Renomeada', estados: { simples: { notas: [] } } }] };
  assert.deepEqual((await s.chamar('/api/dados/backup', { method: 'POST', body: outro })).json, { importadas: 1 });
  const depois = await s.chamar(`/api/dados/empresas/${a.id}/estado/simples`);
  assert.equal(depois.json.versao, antes + 1);
  assert.deepEqual((await s.chamar(`/api/dados/empresas/${a.id}/estado/preferencias`)).json, { versao: 0, dados: null, atualizadoEm: null }, 'estado ausente no backup sai');
  assert.equal((await s.chamar(`/api/dados/empresas/${a.id}/estado/simples`, { method: 'PUT', body: { dados: 1, versao: antes } })).status, 409);
  assert.deepEqual((await s.chamar('/api/dados')).json.empresas.map((e) => e.nome), ['Alfa Renomeada', 'Beta']);
}));

test('backup: importação valida o formato inteiro antes de gravar qualquer coisa', () => comDados({}, async (s) => {
  const e = {
    id: '0b7e9c1a-1111-4222-8333-444455556666', nome: 'Alfa', cnpj: null, regime: 'simples',
    criadaEm: '2026-11-01T10:00:00.000Z', atualizadaEm: '2026-11-02T10:00:00.000Z', estados: { simples: { a: 1 } },
  };
  const ok = { formato: 'calculadora-tributos-backup', versao: 1, exportadoEm: '2026-11-28T12:00:00.000Z', empresas: [e] };
  const casos = [
    [{ ...ok, formato: 'outra-coisa' }, /não é um backup/],
    [{ empresas: [] }, /não é um backup/],
    [[ok], /não é um backup/],
    [{ ...ok, versao: 2 }, /versão mais nova/],
    [{ ...ok, versao: '1' }, /"versao" inválida/],
    [{ ...ok, exportadoEm: 'ontem' }, /exportadoEm/],
    [{ ...ok, empresas: {} }, /lista/],
    [{ ...ok, extra: 1 }, /campo desconhecido/],
    [{ ...ok, empresas: [e, { ...e, id: 'nao-uuid' }] }, /empresa 2: "id" inválido/],
    [{ ...ok, empresas: [e, { ...e }] }, /empresa 2: "id" repetido/],
    [{ ...ok, empresas: [{ ...e, nome: '' }] }, /empresa 1: informe o nome/],
    [{ ...ok, empresas: [{ ...e, regime: 'mei' }] }, /empresa 1: regime inválido/],
    [{ ...ok, empresas: [{ ...e, cnpj: '1' }] }, /empresa 1: CNPJ/],
    [{ ...ok, empresas: [{ ...e, criadaEm: 1 }] }, /criadaEm/],
    [{ ...ok, empresas: [{ ...e, estados: [] }] }, /"estados" precisa ser um objeto/],
    [{ ...ok, empresas: [{ ...e, estados: { 'Chave Ruim': 1 } }] }, /chave inválida/],
    [{ ...ok, empresas: [{ ...e, senha: 'x' }] }, /campo desconhecido/],
    [{ ...ok, empresas: [e, null] }, /empresa 2: precisa ser um objeto/],
  ];
  for (const [corpo, msg] of casos) {
    const r = await s.chamar('/api/dados/backup', { method: 'POST', body: corpo });
    assert.equal(r.status, 400, JSON.stringify(corpo).slice(0, 120));
    assert.match(r.json.erro, msg, JSON.stringify(corpo).slice(0, 120));
  }
  assert.deepEqual((await s.chamar('/api/dados')).json.empresas, [], 'nada importado');
  assert.deepEqual((await s.chamar('/api/dados/backup', { method: 'POST', body: { ...ok, empresas: [{ ...e, estados: undefined }] } })).json, { importadas: 1 });
  assert.deepEqual((await s.chamar('/api/dados/backup', { method: 'POST', body: ok })).json, { importadas: 1 });
  assert.deepEqual((await s.chamar(`/api/dados/empresas/${e.id}/estado/simples`)).json.dados, { a: 1 });
}));

test('apagar tudo exige o cabeçalho x-confirmar: apagar-tudo', () => comDados({}, async (s) => {
  await criar(s, { nome: 'Fica', regime: 'simples' });
  for (const headers of [{}, { 'x-confirmar': 'sim' }, { 'x-confirmar': 'APAGAR-TUDO' }]) {
    const r = await s.chamar('/api/dados', { method: 'DELETE', headers });
    assert.equal(r.status, 400);
    assert.match(r.json.erro, /x-confirmar: apagar-tudo/);
  }
  assert.equal((await s.chamar('/api/dados')).json.empresas.length, 1);
  const r = await s.chamar('/api/dados', { method: 'DELETE', headers: { 'x-confirmar': 'apagar-tudo' } });
  assert.equal(r.status, 204);
  assert.equal(r.texto, '');
  assert.equal((await s.chamar('/api/dados')).json.empresas.length, 0);
  const metodo = await s.chamar('/api/dados', { method: 'POST', body: {} });
  assert.equal(metodo.status, 405);
  assert.equal(metodo.headers.allow, 'GET, DELETE');
}));

test('limite de 16 MB nas rotas de dados (as demais seguem com 2 MB)', () => comDados({}, async (s) => {
  const { id } = (await criar(s, { nome: 'Grande', regime: 'regular' })).json;
  const url = `/api/dados/empresas/${id}/estado/regular`;
  const tresMB = JSON.stringify({ dados: { texto: 'x'.repeat(3 * MiB) } });
  assert.equal((await s.chamar(url, { method: 'PUT', body: tresMB, headers: { 'content-type': 'application/json' } })).status, 200, '3 MB passa');
  assert.equal((await s.chamar(url)).json.dados.texto.length, 3 * MiB);
  const grande = await s.chamar(url, { method: 'PUT', body: 'x'.repeat(16 * MiB + 1), headers: { 'content-type': 'application/json' } });
  assert.equal(grande.status, 413);
  assert.equal((await s.chamar('/api/dados/backup', { method: 'POST', body: ' '.repeat(16 * MiB + 1) })).status, 413);
  assert.equal((await s.chamar('/api/simples/calcular', { method: 'POST', body: tresMB, headers: { 'content-type': 'application/json' } })).status, 413, 'rota de cálculo continua em 2 MB');
}));

test('proteções: Host e Origin desta máquina; CORS_ORIGINS=* não abre os dados; site listado pode', () => comDados({ CORS_ORIGINS: '*' }, async (s) => {
  assert.equal((await s.chamar('/api/dados', { headers: { host: 'evil.example:5181' } })).status, 403);
  const evil = { origin: 'https://evil.example' };
  assert.equal((await s.chamar('/api/saude', { headers: evil })).status, 200, 'cálculo aberto a qualquer site com CORS_ORIGINS=*');
  for (const [path, method] of [['/api/dados', 'GET'], ['/api/dados/backup', 'GET'], ['/api/dados', 'OPTIONS']]) {
    const r = await s.chamar(path, { method, headers: evil });
    assert.equal(r.status, 403, `${method} ${path}`);
    assert.equal(r.headers['access-control-allow-origin'], undefined);
  }
  assert.equal((await s.chamar('/api/dados', { method: 'DELETE', headers: { ...evil, 'x-confirmar': 'apagar-tudo' } })).status, 403);
  assert.equal((await s.chamar('/api/dados', { headers: { origin: 'http://localhost:5181' } })).status, 200, 'a própria página');
})
  .then(() => comDados({ CORS_ORIGINS: 'https://app.exemplo.com.br' }, async (s) => {
    const pre = await s.chamar('/api/dados/empresas/x', { method: 'OPTIONS', headers: { origin: 'https://app.exemplo.com.br' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers['access-control-allow-origin'], 'https://app.exemplo.com.br');
    assert.match(pre.headers['access-control-allow-methods'], /PUT, DELETE/);
    assert.match(pre.headers['access-control-allow-headers'], /x-confirmar/);
    const calc = await s.chamar('/api/simples/calcular', { method: 'OPTIONS', headers: { origin: 'https://app.exemplo.com.br' } });
    assert.equal(calc.headers['access-control-allow-methods'], 'GET, POST, OPTIONS', 'rotas de cálculo sem mudança');
    assert.equal((await s.chamar('/api/dados', { headers: { origin: 'https://app.exemplo.com.br' } })).status, 200);
  })));

test('proteções: token e limite por IP valem; sem token na rede (PUBLIC_API=1) os dados ficam desligados', async () => {
  await comDados({ API_TOKEN: TOKEN, RATE_LIMIT: '3' }, async (s) => {
    assert.equal((await s.chamar('/api/dados')).status, 401);
    assert.equal((await criar(s, { nome: 'x', regime: 'simples' })).status, 401);
    assert.equal((await s.chamar('/api/dados', { headers: { authorization: `Bearer ${TOKEN}` } })).status, 200);
    assert.equal((await s.chamar('/api/dados', { headers: { 'x-api-key': TOKEN } })).status, 429, 'quarta requisição no minuto');
  });
  await comDados({ HOST: '0.0.0.0', PUBLIC_API: '1' }, async (s) => {
    const r = await s.chamar('/api/dados', { headers: { host: 'calc.exemplo.com.br' } });
    assert.equal(r.status, 403);
    assert.match(r.json.erro, /API_TOKEN/);
    assert.equal((await criar(s, { nome: 'x', regime: 'simples' }, { host: 'calc.exemplo.com.br' })).status, 403);
    assert.equal((await s.chamar('/api/info', { headers: { host: 'calc.exemplo.com.br' } })).json.dadosSalvos, false);
  });
  // local bind but published through a proxy without a token: data off too
  for (const env of [{ ALLOWED_HOSTS: 'calc.exemplo.com.br' }, { TRUST_PROXY: '1' }]) {
    await comDados(env, async (s) => {
      const r = await s.chamar('/api/dados', { headers: { host: env.ALLOWED_HOSTS ?? 'localhost:5181' } });
      assert.equal(r.status, 403, JSON.stringify(env));
      assert.match(r.json.erro, /API_TOKEN/);
    });
  }
  await comDados({ ALLOWED_HOSTS: 'calc.exemplo.com.br', TRUST_PROXY: '1', API_TOKEN: TOKEN }, async (s) => {
    assert.equal((await s.chamar('/api/dados', { headers: { host: 'calc.exemplo.com.br', authorization: `Bearer ${TOKEN}` } })).status, 200);
  });
  await comDados({ HOST: '0.0.0.0', API_TOKEN: TOKEN }, async (s) => {
    const h = { host: 'calc.exemplo.com.br', authorization: `Bearer ${TOKEN}` };
    assert.equal((await criar(s, { nome: 'Na rede', regime: 'simples' }, h)).status, 201);
  });
});

test('/api/info para a tela "Sobre": versão do app, regimes, pasta dos dados (só no uso local sem token)', async () => {
  await comDados({}, async (s, pasta) => {
    const r = await s.chamar('/api/info');
    assert.equal(r.status, 200);
    for (const k of ['versaoBase', 'modulos', 'autenticacao']) assert.ok(k in r.json, `campo antigo ${k}`);
    assert.equal(r.json.versaoApp, versaoApp);
    assert.equal(r.json.versaoBase.v, s.app.versaoBase.v);
    assert.deepEqual(r.json.regimes.map((x) => x.id), ['simples', 'regular']);
    assert.equal(r.json.pastaDados, pasta);
    assert.equal(r.json.modo, 'local');
    assert.equal(r.json.dadosSalvos, true);
    assert.match(r.json.calculadorasOficiais.regimeRegular, /^\d+\.\d+\.\d+$/);
    assert.match(r.json.calculadorasOficiais.simplesNacional, /^\d+\.\d+\.\d+$/);
    assert.match(r.json.calculadorasOficiais.geradorDanfse, /^\d+\.\d+\.\d+$/);
    assert.equal(typeof r.json.interfaceGerada, 'boolean');
  });
  await comDados({ API_TOKEN: TOKEN }, async (s) => {
    const r = await s.chamar('/api/info');
    assert.equal(r.status, 200, 'continua pública');
    assert.equal(r.json.pastaDados, null, 'rota pública não mostra a pasta (tem o nome do usuário)');
  });
  // published behind a proxy, CORS open, or another site asking: never the folder
  const casos = [
    [{ ALLOWED_HOSTS: 'calc.exemplo.com.br' }, { host: 'calc.exemplo.com.br' }],
    [{ TRUST_PROXY: '1' }, {}],
    [{ ALLOWED_HOSTS: 'calc.exemplo.com.br', TRUST_PROXY: '1' }, { host: 'calc.exemplo.com.br' }],
    [{ CORS_ORIGINS: '*' }, { origin: 'https://outro.exemplo' }],
    [{ CORS_ORIGINS: 'https://app.exemplo' }, { origin: 'https://app.exemplo' }],
    [{}, { 'x-forwarded-for': '203.0.113.7' }],
  ];
  for (const [env, headers] of casos) {
    await comDados(env, async (s) => {
      const r = await s.chamar('/api/info', { headers });
      assert.equal(r.status, 200, JSON.stringify(env));
      assert.equal(r.json.pastaDados, null, JSON.stringify([env, headers]));
    });
  }
});

test('API publicada preserva as empresas autenticadas, mas oculta caminhos e fecha os dados no modo público', async () => {
  const token = { authorization: `Bearer ${TOKEN}` };
  await comDados({ ALLOWED_HOSTS: 'calc.exemplo.com.br', API_TOKEN: TOKEN }, async (s, pasta) => {
    const headers = { host: 'calc.exemplo.com.br', ...token };
    await criar(s, { nome: 'Empresa fictícia', regime: 'simples' }, headers);
    const lista = await s.chamar('/api/dados', { headers });
    assert.equal(lista.status, 200);
    assert.equal(lista.json.empresas[0].nome, 'Empresa fictícia');
    assert.equal(lista.json.pasta, null);
    assert.equal(lista.json.arquivo, null);
    assert.ok(!lista.texto.includes(pasta));
    const info = await s.chamar('/api/info', { headers });
    assert.equal(info.json.modo, 'servidor');
    assert.equal(info.json.dadosSalvos, true);
    assert.equal(s.cfg.limitePorMinuto, 120);
  });
  await comDados({ PUBLIC_API: '1' }, async (s) => {
    assert.equal((await s.chamar('/api/dados')).status, 403);
    const info = await s.chamar('/api/info');
    assert.equal(info.json.modo, 'servidor');
    assert.equal(info.json.dadosSalvos, false);
    assert.equal(info.json.pastaDados, null);
  });
  await comDados({ CORS_ORIGINS: 'https://app.exemplo.com.br' }, async (s) => {
    const remoto = await s.chamar('/api/dados', { headers: { origin: 'https://app.exemplo.com.br' } });
    assert.equal(remoto.status, 200);
    assert.deepEqual(remoto.json, { pasta: null, arquivo: null, empresas: [] });
    assert.equal((await s.chamar('/api/info', { headers: { 'sec-fetch-site': 'cross-site' } })).json.pastaDados, null);
  });
});

test('rede de segurança: testes sem DATA_DIR nunca usam a pasta real do usuário', async () => {
  const s = await subir({});
  try {
    assert.ok(s.app.pastaDados.startsWith(tmpdir()), s.app.pastaDados);
    assert.equal((await criar(s, { nome: 'Teste', regime: 'simples' })).status, 201);
    assert.ok(existsSync(s.app.arquivoDados));
  } finally { await s.fechar(); }
  assert.equal(existsSync(s.app.pastaDados), false, 'pasta temporária removida ao fechar');
});
