// Friendly startup (server.js + src/http/porta.js + src/http/navegador.js): next free port when
// PORT was not given, a one-line Portuguese error when the given PORT is busy, the data file
// printed, the browser opened only with ABRIR_NAVEGADOR=1 in local mode, and a prompt exit on
// SIGTERM even with an open keep-alive connection. Never uses the default port 5180.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { createServer, Agent, request } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { escolherPorta, ErroPorta, outraLoopbackOcupada } from '../../src/http/porta.js';
import { comandoNavegador } from '../../src/http/navegador.js';
import { raiz } from '../lib/servidor.js';

const NODE = process.execPath;

/** A port held by a plain TCP server on host (default 127.0.0.1); close() frees it. */
const ocupar = (host = '127.0.0.1', porta = 0, opcoes = {}) => new Promise((resolve, reject) => {
  const s = createNetServer();
  s.once('error', reject);
  s.listen({ port: porta, host, ...opcoes }, () => resolve({ porta: s.address().port, fechar: () => new Promise((r) => s.close(r)) }));
});

const temIpv6 = await ocupar('::1').then((o) => o.fechar().then(() => true), () => false);

/** Random port P with P+1 also free right now (so the fallback has somewhere to go). */
async function parDePortas() {
  for (let i = 0; i < 20; i++) {
    const a = await ocupar();
    const livre = await ocupar('127.0.0.1', a.porta + 1).then((b) => b.fechar().then(() => true), () => false);
    if (livre) return a;
    await a.fechar();
  }
  throw new Error('sem par de portas livres');
}

test('porta ocupada sem PORT: abre na próxima livre e avisa qual', async () => {
  const ocupada = await parDePortas();
  const server = createServer();
  try {
    const porta = await escolherPorta(server, { host: '127.0.0.1', porta: ocupada.porta, fixa: false });
    assert.ok(porta > ocupada.porta && porta <= ocupada.porta + 20, String(porta));
    assert.equal(server.address().port, porta);
  } finally { server.close(); await ocupada.fechar(); }
});

test('porta ocupada com PORT: erro de uma linha em português, sem pilha', async () => {
  const ocupada = await ocupar();
  const server = createServer();
  try {
    await assert.rejects(escolherPorta(server, { host: '127.0.0.1', porta: ocupada.porta, fixa: true }), (e) => {
      assert.ok(e instanceof ErroPorta);
      assert.match(e.message, new RegExp(`^A porta ${ocupada.porta} já está em uso por outro programa`));
      assert.ok(!e.message.includes('\n'));
      return true;
    });
    await assert.rejects(escolherPorta(server, { host: '127.0.0.1', porta: ocupada.porta, fixa: false, extras: 0 }), /As portas \d+ a \d+ estão todas em uso/);
    assert.equal(server.listening, false);
  } finally { await ocupada.fechar(); }
});

test('outro programa em ::1 na mesma porta: a porta automática é pulada (o navegador poderia cair nele)', { skip: !temIpv6 && 'sem IPv6' }, async () => {
  for (const opcoes of [{ host: '::1' }, { host: '::', ipv6Only: false }]) {
    const outro = await ocupar(opcoes.host, 0, opcoes.ipv6Only === false ? { ipv6Only: false } : {});
    const server = createServer();
    try {
      assert.equal(await outraLoopbackOcupada('127.0.0.1', outro.porta), true);
      const porta = await escolherPorta(server, { host: '127.0.0.1', porta: outro.porta, fixa: false });
      assert.notEqual(porta, outro.porta, JSON.stringify(opcoes));
    } finally { server.close(); await outro.fechar(); }
  }
  const livre = await ocupar();
  await livre.fechar();
  assert.equal(await outraLoopbackOcupada('127.0.0.1', livre.porta), false);
  assert.equal(await outraLoopbackOcupada('0.0.0.0', livre.porta), false, 'só as loopbacks são sondadas');
});

test('comando do navegador por sistema', () => {
  assert.deepEqual(comandoNavegador('http://localhost:5199/', 'darwin').slice(0, 2), ['open', ['http://localhost:5199/']]);
  assert.deepEqual(comandoNavegador('http://localhost:5199/', 'linux').slice(0, 2), ['xdg-open', ['http://localhost:5199/']]);
  const [cmd, args, extra] = comandoNavegador('http://localhost:5199/', 'win32');
  assert.equal(cmd, 'cmd');
  assert.equal(args.at(-1), 'start "" "http://localhost:5199/"');
  assert.equal(extra.windowsVerbatimArguments, true);
});

/** Runs server.js; resolves once the first line is printed (or the process ends). */
function rodarServidor(env) {
  const filho = spawn(NODE, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: raiz, env });
  let saida = '';
  let erro = '';
  filho.stdout.on('data', (c) => { saida += c; });
  filho.stderr.on('data', (c) => { erro += c; });
  const fim = new Promise((resolve) => filho.on('exit', (codigo) => resolve(codigo)));
  const pronto = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`não respondeu: ${saida}${erro}`)), 20_000);
    filho.stdout.on('data', () => { if (saida.includes('Seus dados') || saida.includes('Proteções')) { clearTimeout(t); resolve(); } });
    fim.then(() => { clearTimeout(t); resolve(); });
  });
  return { filho, pronto, fim, saida: () => saida, erro: () => erro };
}

test('server.js: PORT ocupada → mensagem de uma linha e código 1', async () => {
  const ocupada = await ocupar();
  try {
    const s = rodarServidor({ PATH: process.env.PATH, PORT: String(ocupada.porta), DATA_DIR: mkdtempSync(join(tmpdir(), 'inicio-')) });
    assert.equal(await s.fim, 1);
    const linhas = s.erro().trim().split('\n');
    assert.equal(linhas.length, 1, s.erro());
    assert.match(linhas[0], new RegExp(`A porta ${ocupada.porta} já está em uso`));
    assert.doesNotMatch(s.erro(), /EADDRINUSE|at .*\.js|Error:/);
  } finally { await ocupada.fechar(); }
});

test('server.js: mostra onde ficam os dados, abre o navegador com ABRIR_NAVEGADOR=1 e fecha logo com SIGTERM', { skip: process.platform === 'win32' && 'abre o navegador pelo cmd' }, async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'inicio-'));
  const falsos = mkdtempSync(join(tmpdir(), 'navegador-'));
  const registro = join(falsos, 'aberto.txt');
  for (const nome of ['open', 'xdg-open']) {
    writeFileSync(join(falsos, nome), `#!/bin/sh\necho "$@" >> "${registro}"\n`);
    chmodSync(join(falsos, nome), 0o755);
  }
  const livre = await ocupar();
  await livre.fechar();
  const env = { PATH: `${falsos}${delimiter}${dirname(NODE)}${delimiter}/usr/bin${delimiter}/bin`, PORT: String(livre.porta), DATA_DIR: pasta, ABRIR_NAVEGADOR: '1' };
  const s = rodarServidor(env);
  try {
    await s.pronto;
    const saida = s.saida();
    assert.match(saida, new RegExp(`pronta em http://localhost:${livre.porta}\\n`));
    assert.ok(saida.includes(`Seus dados ficam em: ${join(pasta, 'dados.db')}`), saida);
    assert.ok(saida.includes(`documentação: http://localhost:${livre.porta}/#/api`), saida);
    assert.equal(saida.includes('a interface ainda não foi gerada'), !existsSync(join(raiz, 'web', 'dist', 'index.html')));
    for (let i = 0; i < 50 && !existsSync(registro); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(readFileSync(registro, 'utf8').trim(), `http://localhost:${livre.porta}/`);

    // a browser tab keeps a keep-alive connection open: SIGTERM must not hang on it
    const agente = new Agent({ keepAlive: true });
    await new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port: livre.porta, path: '/api/saude', agent: agente, headers: { host: `localhost:${livre.porta}` } }, (res) => { res.resume(); res.on('end', resolve); })
        .on('error', reject).end();
    });
    const antes = Date.now();
    s.filho.kill('SIGTERM');
    assert.equal(await s.fim, 0);
    assert.ok(Date.now() - antes < 4000, `demorou ${Date.now() - antes} ms`);
    agente.destroy();
    assert.equal(existsSync(join(pasta, 'dados.db')), false, 'subir não cria o arquivo de dados');
  } finally { s.filho.kill('SIGKILL'); rmSync(pasta, { recursive: true, force: true }); rmSync(falsos, { recursive: true, force: true }); }
});

test('server.js: no modo servidor nunca abre o navegador nem mostra a pasta dos dados', { skip: (process.platform === 'win32' || !temIpv6) && 'precisa de IPv6 e sh' }, async () => {
  const falsos = mkdtempSync(join(tmpdir(), 'navegador-'));
  const registro = join(falsos, 'aberto.txt');
  for (const nome of ['open', 'xdg-open']) {
    writeFileSync(join(falsos, nome), `#!/bin/sh\necho "$@" >> "${registro}"\n`);
    chmodSync(join(falsos, nome), 0o755);
  }
  const livre = await ocupar('::1');
  await livre.fechar();
  // "0:0:0:0:0:0:0:1" is ::1 written in full: server mode for the config, yet reachable only from this machine
  const env = { PATH: `${falsos}${delimiter}${dirname(NODE)}${delimiter}/usr/bin${delimiter}/bin`, HOST: '0:0:0:0:0:0:0:1', PUBLIC_API: '1', PORT: String(livre.porta), ABRIR_NAVEGADOR: '1', DATA_DIR: mkdtempSync(join(tmpdir(), 'inicio-')) };
  const s = rodarServidor(env);
  try {
    await s.pronto;
    assert.match(s.saida(), /pronta em http:\/\/\[0:0:0:0:0:0:0:1\]:/);
    assert.match(s.saida(), /Proteções: token DESLIGADO/);
    assert.doesNotMatch(s.saida(), /Seus dados ficam em/);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(existsSync(registro), false, 'navegador aberto no modo servidor');
  } finally { s.filho.kill('SIGTERM'); await s.fim; rmSync(falsos, { recursive: true, force: true }); }
});
