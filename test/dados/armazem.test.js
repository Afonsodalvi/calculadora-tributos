// Local data store (src/dados): default folder per OS, lazy creation, schema/ownership checks,
// optimistic versions across two connections, atomic import and a real "erase all".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, statSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { criarArmazem, VERSAO_ESQUEMA } from '../../src/dados/armazem.js';
import { pastaDados } from '../../src/dados/pasta.js';
import { validarBackup, validarCnpj, validarNome } from '../../src/dados/validacao.js';

const temporaria = () => mkdtempSync(join(tmpdir(), 'armazem-'));

test('pasta de dados: DATA_DIR ou a pasta de dados do usuário de cada sistema', () => {
  const casa = '/home/maria';
  assert.equal(pastaDados({ env: { DATA_DIR: '/srv/calc' }, plataforma: 'linux', casa }), '/srv/calc');
  assert.equal(pastaDados({ env: { DATA_DIR: 'dados-relativos' }, plataforma: 'linux', casa }), resolve('dados-relativos'));
  assert.equal(pastaDados({ env: {}, plataforma: 'darwin', casa: '/Users/maria' }), '/Users/maria/Library/Application Support/Calculadora de Tributos');
  assert.equal(pastaDados({ env: { APPDATA: 'C:\\Users\\maria\\AppData\\Roaming' }, plataforma: 'win32', casa: 'C:\\Users\\maria' }),
    'C:\\Users\\maria\\AppData\\Roaming\\Calculadora de Tributos');
  assert.equal(pastaDados({ env: {}, plataforma: 'win32', casa: 'C:\\Users\\maria' }), 'C:\\Users\\maria\\AppData\\Roaming\\Calculadora de Tributos');
  assert.equal(pastaDados({ env: {}, plataforma: 'linux', casa }), '/home/maria/.local/share/calculadora-tributos');
  assert.equal(pastaDados({ env: { XDG_DATA_HOME: '/dados/xdg' }, plataforma: 'linux', casa }), '/dados/xdg/calculadora-tributos');
  assert.equal(pastaDados({ env: { XDG_DATA_HOME: 'relativo' }, plataforma: 'linux', casa }), '/home/maria/.local/share/calculadora-tributos', 'XDG relativo é ignorado');
  assert.equal(pastaDados({ env: { DATA_DIR: '  ' }, plataforma: 'linux', casa }), '/home/maria/.local/share/calculadora-tributos');
  assert.ok(pastaDados({ env: {} }).startsWith(homedir()));
});

test('ler sem arquivo não cria nada; a primeira gravação cria a pasta (só do dono) e o arquivo', () => {
  const raiz = temporaria();
  const pasta = join(raiz, 'sub', 'Calculadora de Tributos');
  const a = criarArmazem(pasta);
  try {
    assert.deepEqual(a.listarEmpresas(), []);
    assert.equal(a.obterEmpresa('00000000-0000-4000-8000-000000000000'), null);
    assert.equal(a.lerEstado('00000000-0000-4000-8000-000000000000', 'simples'), null);
    assert.equal(a.gravarEstado('00000000-0000-4000-8000-000000000000', 'simples', {}, null), null);
    assert.equal(a.apagarEmpresa('00000000-0000-4000-8000-000000000000'), false);
    a.apagarTudo();
    assert.equal(a.exportar().empresas.length, 0);
    assert.equal(existsSync(pasta), false, 'nenhuma pasta criada só por ler');

    const e = a.criarEmpresa({ nome: 'Padaria Exemplo', cnpj: null, regime: 'simples' });
    assert.equal(existsSync(a.arquivo), true);
    if (process.platform !== 'win32') {
      assert.equal(statSync(pasta).mode & 0o777, 0o700);
      assert.equal(statSync(a.arquivo).mode & 0o777, 0o600);
    }
    assert.match(e.id, /^[0-9a-f-]{36}$/);
    assert.equal(e.criadaEm, e.atualizadaEm);
  } finally { a.fechar(); rmSync(raiz, { recursive: true, force: true }); }
});

test('esquema versionado: WAL, application_id, user_version; recusa arquivo de versão mais nova ou de outro programa', () => {
  const pasta = temporaria();
  try {
    const a = criarArmazem(pasta);
    a.criarEmpresa({ nome: 'A', cnpj: null, regime: 'regular' });
    a.fechar();
    const db = new DatabaseSync(join(pasta, 'dados.db'));
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, VERSAO_ESQUEMA);
    assert.equal(db.prepare('PRAGMA application_id').get().application_id, 0x43544231);
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    db.exec('PRAGMA user_version = 99');
    db.close();
    assert.throws(() => criarArmazem(pasta).listarEmpresas(), (e) => e.status === 500 && /versão mais nova da calculadora/.test(e.message));

    const outra = temporaria();
    const alheio = new DatabaseSync(join(outra, 'dados.db'));
    alheio.exec('CREATE TABLE clientes (x)');
    alheio.close();
    assert.throws(() => criarArmazem(outra).listarEmpresas(), (e) => e.status === 500 && /não é um arquivo de dados da calculadora/.test(e.message));
    rmSync(outra, { recursive: true, force: true });

    const arquivoNoLugar = join(temporaria(), 'ocupado');
    writeFileSync(arquivoNoLugar, 'um arquivo onde deveria estar a pasta');
    assert.throws(() => criarArmazem(join(arquivoNoLugar, 'sub')).criarEmpresa({ nome: 'A', cnpj: null, regime: 'simples' }),
      (e) => e.status === 500 && /não pode ser criada/.test(e.message));

    const lixo = temporaria();
    writeFileSync(join(lixo, 'dados.db'), 'isto não é um banco SQLite, é texto qualquer com tamanho suficiente '.repeat(20));
    assert.throws(() => criarArmazem(lixo).listarEmpresas(), (e) => e.status === 500 && /danificado/.test(e.message));
    rmSync(lixo, { recursive: true, force: true });
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test('versão otimista vale entre duas conexões (duas janelas da calculadora no mesmo arquivo)', () => {
  const pasta = temporaria();
  const a = criarArmazem(pasta);
  const b = criarArmazem(pasta);
  try {
    const e = a.criarEmpresa({ nome: 'Loja', cnpj: '12345678000195', regime: 'simples' });
    assert.deepEqual(Object.keys(a.gravarEstado(e.id, 'simples', { notas: [] }, 0)), ['versao', 'atualizadoEm']);
    const lidaPorB = b.lerEstado(e.id, 'simples');
    assert.equal(lidaPorB.versao, 1);
    assert.equal(a.gravarEstado(e.id, 'simples', { notas: ['a'] }, 1).versao, 2);
    const conflito = b.gravarEstado(e.id, 'simples', { notas: ['b'] }, lidaPorB.versao);
    assert.equal(conflito.conflito.versao, 2);
    assert.ok(conflito.conflito.atualizadoEm);
    assert.deepEqual(b.lerEstado(e.id, 'simples').dados, { notas: ['a'] }, 'o conflito não grava');
    assert.equal(b.gravarEstado(e.id, 'simples', { notas: ['b'] }, null).versao, 3, 'sem versão: grava por cima');
    assert.deepEqual(a.gravarEstado(e.id, 'meses', 1, 4).conflito, { versao: 0, atualizadoEm: null }, 'estado nunca salvo = versão 0');
  } finally { a.fechar(); b.fechar(); rmSync(pasta, { recursive: true, force: true }); }
});

test('conexões concorrentes conseguem gravar no primeiro uso da mesma pasta', async (t) => {
  const pasta = temporaria();
  const armazem = criarArmazem(pasta);
  const sinal = new Int32Array(new SharedArrayBuffer(4));
  const total = 4;
  const modulo = new URL('../../src/dados/armazem.js', import.meta.url).href;
  const fonte = `
    import { parentPort, workerData } from 'node:worker_threads';
    import { criarArmazem } from ${JSON.stringify(modulo)};
    const { pasta, sinal, total, nome } = workerData;
    Atomics.add(sinal, 0, 1);
    Atomics.notify(sinal, 0);
    while (Atomics.load(sinal, 0) < total) {
      const prontos = Atomics.load(sinal, 0);
      if (prontos < total) Atomics.wait(sinal, 0, prontos, 1000);
    }
    const a = criarArmazem(pasta);
    try { a.criarEmpresa({ nome, regime: 'simples' }); }
    finally { a.fechar(); }
    parentPort.close();
  `;
  const script = new URL(`data:text/javascript,${encodeURIComponent(fonte)}`);
  const nomes = Array.from({ length: total }, (_, i) => `Empresa ${i + 1}`);
  const workers = nomes.map((nome) => new Worker(script, { workerData: { pasta, sinal, total, nome } }));
  t.after(async () => {
    await Promise.all(workers.map((worker) => worker.terminate()));
    armazem.fechar();
    rmSync(pasta, { recursive: true, force: true });
  });
  await Promise.all(workers.map((worker) => new Promise((resolve, reject) => {
    worker.on('error', reject);
    worker.on('exit', (codigo) => codigo === 0 ? resolve() : reject(new Error(`Worker saiu com código ${codigo}`)));
  })));
  assert.deepEqual(armazem.listarEmpresas().map((empresa) => empresa.nome), nomes);
});

test('importar é atômico e continua as versões; apagar tudo some com o conteúdo do disco', () => {
  const pasta = temporaria();
  const a = criarArmazem(pasta);
  try {
    const e = a.criarEmpresa({ nome: 'Oficina', cnpj: null, regime: 'regular' });
    a.gravarEstado(e.id, 'regular', { marca: 'MARCADOR-UNICO-1' }, null);
    a.gravarEstado(e.id, 'regular', { marca: 'MARCADOR-UNICO-2' }, null);
    const backup = a.exportar();
    // a failing second company (CHECK on regime) rolls back the first one too
    const id2 = '11111111-1111-4111-8111-111111111111';
    assert.throws(() => a.importar([
      { ...backup.empresas[0], nome: 'Trocada', estados: {} },
      { id: id2, nome: 'X', cnpj: null, regime: 'lucro', criadaEm: backup.exportadoEm, atualizadaEm: backup.exportadoEm, estados: {} },
    ]));
    assert.equal(a.obterEmpresa(e.id).nome, 'Oficina');
    assert.equal(a.lerEstado(e.id, 'regular').versao, 2);

    assert.equal(a.importar(validarBackup(backup)), 1);
    assert.equal(a.lerEstado(e.id, 'regular').versao, 3, 'versão continua: aba com a versão 2 recebe 409');
    assert.equal(a.gravarEstado(e.id, 'regular', {}, 2).conflito.versao, 3);

    a.apagarTudo();
    assert.deepEqual(a.listarEmpresas(), []);
    a.fechar();
    for (const f of ['dados.db', 'dados.db-wal']) {
      const caminho = join(pasta, f);
      if (existsSync(caminho)) assert.ok(!readFileSync(caminho).includes('MARCADOR-UNICO'), `${f} ainda tem dados apagados`);
    }
  } finally { a.fechar(); rmSync(pasta, { recursive: true, force: true }); }
});

test('validação: nome, CNPJ (inclusive alfanumérico) ou CPF', () => {
  assert.equal(validarNome('  Padaria   do  Zé  '), 'Padaria do Zé');
  assert.throws(() => validarNome(''), /informe o nome/);
  assert.throws(() => validarNome('a'.repeat(121)), /120 caracteres/);
  assert.equal(validarNome('é'.repeat(120)).length, 120);
  assert.throws(() => validarNome('Linha\nquebrada'), /caracteres inválidos/);
  assert.equal(validarCnpj('12.345.678/0001-95'), '12345678000195');
  assert.equal(validarCnpj('12.abc.345/01de-35'), '12ABC34501DE35');
  assert.equal(validarCnpj('123.456.789-09'), '12345678909');
  assert.equal(validarCnpj(''), null);
  assert.equal(validarCnpj(null), null);
  for (const ruim of ['123', '1234567800', '1234567800019X', 'ABCDEFGHIJKLMN', '12.345.678/0001-951', 5]) {
    assert.throws(() => validarCnpj(ruim), /CNPJ ou CPF inválido/, String(ruim));
  }
});
