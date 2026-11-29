// POST /api/danfse: contract of the official service (cmd/danfse), through the project's router.
// The route is mounted on a minimal server here (src/app.js wiring is done separately).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { request } from 'node:http';
import { createHash } from 'node:crypto';
import { criarContexto, criarRoteador } from '../../src/http/roteador.js';
import { moduloDanfse, registrar } from '../../src/danfse/modulo.js';
import { fixture, manifesto } from './util.js';

let servidor;
let base;

before(async () => {
  const r = criarRoteador();
  registrar(r);
  servidor = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const { rota, params } = r.achar(req.method, url.pathname);
    if (!rota) { res.writeHead(404); res.end(); return; }
    const s = await rota.handler(criarContexto(req, url, params));
    const texto = typeof s.body === 'string' || Buffer.isBuffer(s.body);
    res.writeHead(s.status, { 'content-type': s.tipo ?? 'application/json', ...s.headers });
    res.end(texto ? s.body : JSON.stringify(s.body));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => new Promise((ok) => servidor.close(ok)));

const post = async (q, corpo, headers = {}) => {
  const r = await fetch(`${base}/api/danfse${q}`, { method: 'POST', body: corpo, headers: { 'content-type': 'application/xml', ...headers } });
  return { status: r.status, tipo: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), corpo: Buffer.from(await r.arrayBuffer()) };
};
const xml = fixture('oficiais/nfse_valido_com_IBSCBS.xml');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const esperado = (nome) => manifesto().find((c) => c.nome === nome).sha256;
const erro = (r, status, mensagem) => {
  assert.equal(r.status, status);
  assert.equal(r.tipo, 'application/json');
  assert.equal(r.corpo.toString('utf8'), `${JSON.stringify({ sucesso: false, mensagem }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')}\n`);
};

test('módulo: id "danfse" e rota POST /api/danfse', () => {
  const r = criarRoteador();
  moduloDanfse().registrar(r);
  assert.equal(moduloDanfse().id, 'danfse');
  assert.deepEqual(r.rotas.map((x) => [x.method, x.path]), [['POST', '/api/danfse']]);
});

test('200: PDF idêntico ao oficial, Content-Disposition do serviço oficial', async () => {
  const r = await post('', xml);
  assert.equal(r.status, 200);
  assert.equal(r.tipo, 'application/pdf');
  assert.equal(r.disp, 'attachment; filename="danfse.pdf"');
  assert.equal(sha(r.corpo), esperado('nfse_valido_com_IBSCBS_stc0'));
  assert.equal(sha((await post('?stc=2&canhoto=FALSE', xml, { 'content-type': 'text/plain' })).corpo), esperado('nfse_valido_com_IBSCBS_stc2_semcanhoto'));
  assert.equal(sha((await post('?stc=&canhoto=', xml)).corpo), esperado('nfse_valido_com_IBSCBS_stc0'));
  const c = await post('?modo=corrigido', xml);
  assert.equal(c.status, 200);
  assert.notEqual(sha(c.corpo), esperado('nfse_valido_com_IBSCBS_stc0'));
});

test('400: parâmetros inválidos e XML vazio, com as mensagens do serviço oficial', async () => {
  erro(await post('?stc=7', xml), 400, 'parâmetro stc inválido: deve ser 0, 1 ou 2');
  erro(await post('?stc=abc', xml), 400, 'parâmetro stc inválido: deve ser 0, 1 ou 2');
  erro(await post('?canhoto=talvez', xml), 400, 'parâmetro canhoto inválido: deve ser true ou false');
  erro(await post('?modo=x', xml), 400, 'parâmetro modo inválido: deve ser fiel ou corrigido');
  erro(await post('', ''), 400, 'Xml não informado.');
  erro(await post('', ' \n\t '), 400, 'Xml não informado.');
});

test('400: erros do XML (DTD, raiz, sintaxe, número) iguais aos do Go, com escape HTML do encoding/json', async () => {
  erro(await post('', '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><NFSe><infNFSe Id="NFS1"/></NFSe>'), 400, 'XML contains DTD or entity declaration');
  const nfe = await post('', fixture('extras/erro-raiz-errada.xml'));
  assert.equal(nfe.corpo.toString(), '{"sucesso":false,"mensagem":"expected element type \\u003cNFSe\\u003e but have \\u003cenviNFe\\u003e"}\n');
  erro(await post('', '<NFSe><infNFSe Id="NFS1">'), 400, 'XML syntax error on line 1: unexpected EOF');
  erro(await post('', fixture('extras/erro-numero-virgula.xml')), 400, 'strconv.ParseFloat: parsing "1,00": invalid syntax');
  erro(await post('', '<NFSe><infNFSe Id=" "/></NFSe>'), 400, 'infNFSe Id is empty');
});

test('500: pânico do código oficial (valor NaN formatado) vira "Internal Server Error"', async () => {
  erro(await post('', '<NFSe><infNFSe Id="NFS1"><valores><vLiq>NaN</vLiq></valores></infNFSe></NFSe>'), 500, 'Internal Server Error');
});

test('413 com Content-Length acima de 5 MiB; 400 quando o corpo sem tamanho declarado passa do limite', async () => {
  erro(await post('', Buffer.alloc(5 * 1024 * 1024 + 1, 0x20)), 413, 'Request Entity Too Large');
  const chunked = await new Promise((ok, falha) => {
    const req = request(`${base}/api/danfse`, { method: 'POST', headers: { 'transfer-encoding': 'chunked' } }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => ok({ status: res.statusCode, tipo: res.headers['content-type'], corpo: Buffer.concat(partes) }));
    });
    req.on('error', falha);
    const bloco = Buffer.alloc(1024 * 1024, 0x20);
    for (let i = 0; i < 6; i++) req.write(bloco);
    req.end();
  });
  erro(chunked, 400, 'Request Entity Too Large');
});
