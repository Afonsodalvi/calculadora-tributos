// The web interface served from web/dist (Vite build): MIME types, CSP, cache of hashed assets,
// the Portuguese 503 page while the build is missing (the API keeps working), /api.html → /#/api,
// and no way out of the folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerConfig } from '../../src/http/config.js';
import { criarApp } from '../../src/app.js';
import { raiz } from '../lib/servidor.js';

async function subir(interfaceWeb, env = {}) {
  const cfg = lerConfig({ PORT: '5181', ...env });
  const app = criarApp(cfg, { raiz, interfaceWeb });
  const server = createServer(app.handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  const chamar = (path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: porta, path, method, headers: { host: 'localhost:5181', ...headers } }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, texto: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
  return { chamar, app, fechar: () => new Promise((r) => server.close(() => { app.fechar(); r(); })) };
}

/** A small fake Vite build. */
function construir() {
  const dist = mkdtempSync(join(tmpdir(), 'dist-'));
  mkdirSync(join(dist, 'assets', 'fontes'), { recursive: true });
  const arquivos = {
    'index.html': '<!doctype html><html lang="pt-BR"><head><script type="module" src="/assets/index-B1x2Y3z4.js"></script></head><body><div id="raiz"></div></body></html>',
    'assets/index-B1x2Y3z4.js': 'export const a = 1;',
    'assets/index-C9d8E7f6.css': 'body{margin:0}',
    'assets/chunk-a1B2c3D4.mjs': 'export {};',
    'assets/index-B1x2Y3z4.js.map': '{"version":3}',
    'assets/fontes/inter-latin-400-normal-Dx4kXJAl.woff2': 'wOF2',
    'assets/fontes/inter-latin-400-normal-Dx4kXJAl.woff': 'wOFF',
    'assets/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'assets/marca-whatever.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'favicon.ico': 'ico',
    'icone-192.png': 'png',
    'manifest.webmanifest': '{"name":"Calculadora"}',
    'robots.txt': 'User-agent: *',
    'dados.json': '{}',
  };
  for (const [p, c] of Object.entries(arquivos)) writeFileSync(join(dist, p), c);
  return dist;
}

test('sem web/dist: GET / responde 503 em português com o comando, e a API segue funcionando', async () => {
  const vazia = join(mkdtempSync(join(tmpdir(), 'sem-dist-')), 'web', 'dist');
  const s = await subir(vazia);
  try {
    for (const p of ['/', '/index.html']) {
      const r = await s.chamar(p);
      assert.equal(r.status, 503, p);
      assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
      assert.match(r.headers['content-security-policy'], /script-src 'self'/);
      assert.equal(r.headers['cache-control'], 'no-store');
      assert.ok(r.texto.includes('A interface ainda não foi gerada. No terminal, na pasta do projeto, rode: npm ci e depois npm run build'), r.texto);
      assert.doesNotMatch(r.texto, /<style|<script|style=/, 'a CSP bloquearia estilo e script inline');
    }
    assert.equal((await s.chamar('/', { method: 'HEAD' })).status, 503);
    assert.equal((await s.chamar('/assets/index-B1x2Y3z4.js')).status, 404);
    assert.equal((await s.chamar('/api/saude')).status, 200);
    assert.equal(s.app.interfaceGerada(), false);
  } finally { await s.fechar(); }
});

test('com web/dist: tipos MIME, CSP com font-src, cache longo só para assets com hash', async () => {
  const dist = construir();
  const s = await subir(dist);
  try {
    const pagina = await s.chamar('/');
    assert.equal(pagina.status, 200);
    assert.equal(pagina.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(pagina.headers['cache-control'], 'no-store', 'index.html nunca em cache (aponta para os hashes novos)');
    const csp = pagina.headers['content-security-policy'];
    for (const d of ["script-src 'self'", "style-src 'self'", "connect-src 'self'", "img-src 'self' data:", "font-src 'self'", "frame-ancestors 'none'"]) assert.ok(csp.includes(d), d);
    assert.equal(pagina.headers['x-content-type-options'], 'nosniff');
    assert.equal(s.app.interfaceGerada(), true);

    const esperados = [
      ['/index.html', 'text/html; charset=utf-8', 'no-store'],
      ['/assets/index-B1x2Y3z4.js', 'text/javascript; charset=utf-8', 'public, max-age=31536000, immutable'],
      ['/assets/index-C9d8E7f6.css', 'text/css; charset=utf-8', 'public, max-age=31536000, immutable'],
      ['/assets/chunk-a1B2c3D4.mjs', 'text/javascript; charset=utf-8', 'public, max-age=31536000, immutable'],
      ['/assets/index-B1x2Y3z4.js.map', 'application/json; charset=utf-8', 'no-store'],
      ['/assets/fontes/inter-latin-400-normal-Dx4kXJAl.woff2', 'font/woff2', 'public, max-age=31536000, immutable'],
      ['/assets/fontes/inter-latin-400-normal-Dx4kXJAl.woff', 'font/woff', 'public, max-age=31536000, immutable'],
      ['/assets/logo.svg', 'image/svg+xml', 'no-store'],
      ['/assets/marca-whatever.svg', 'image/svg+xml', 'no-store'],
      ['/favicon.ico', 'image/x-icon', 'no-store'],
      ['/icone-192.png', 'image/png', 'no-store'],
      ['/manifest.webmanifest', 'application/manifest+json; charset=utf-8', 'no-store'],
      ['/robots.txt', 'text/plain; charset=utf-8', 'no-store'],
      ['/dados.json', 'application/json; charset=utf-8', 'no-store'],
    ];
    for (const [p, tipo, cache] of esperados) {
      const r = await s.chamar(p);
      assert.equal(r.status, 200, p);
      assert.equal(r.headers['content-type'], tipo, p);
      assert.equal(r.headers['cache-control'], cache, p);
      assert.equal(r.headers['content-security-policy'] !== undefined, tipo.startsWith('text/html'), `${p}: CSP só nas páginas`);
    }
    assert.equal((await s.chamar('/assets/nao-existe-B1x2Y3z4.js')).status, 404);
    assert.equal((await s.chamar('/', { method: 'POST' })).status, 405);
  } finally { await s.fechar(); rmSync(dist, { recursive: true, force: true }); }
});

test('/api.html (a página antiga da API) e /api levam para #/api da interface nova', async () => {
  const dist = construir();
  const s = await subir(dist);
  try {
    for (const p of ['/api.html', '/api']) {
      const r = await s.chamar(p);
      assert.equal(r.status, 302, p);
      assert.equal(r.headers.location, '/#/api', p);
      assert.equal(r.texto, '', p);
    }
    assert.equal((await s.chamar('/api/')).status, 404, '/api/ é da API');
  } finally { await s.fechar(); rmSync(dist, { recursive: true, force: true }); }
});

test('não sai da pasta da interface (nem para public/, src/ ou a base oficial)', async () => {
  const dist = construir();
  const s = await subir(dist);
  try {
    const casos = ['/..%2fpackage.json', '/%2e%2e%2fserver.js', '/assets/..%2f..%2fpackage.json', '/..%5cpackage.json',
      '/%2e%2e/%2e%2e/data/calculadora-pro.db', '/public/index.html', '/src/app.js', '/index.html/x', '/%00', '/assets%2f..%2f..%2f..%2fetc%2fpasswd'];
    for (const p of casos) assert.ok([400, 403, 404].includes((await s.chamar(p)).status), p);
  } finally { await s.fechar(); rmSync(dist, { recursive: true, force: true }); }
});

test('um link simbólico na pasta da interface só pode apontar para outro asset', { skip: process.platform === 'win32' && 'links simbólicos podem exigir privilégio' }, async () => {
  const dist = construir();
  const fora = mkdtempSync(join(tmpdir(), 'fora-do-dist-'));
  const s = await subir(dist);
  try {
    writeFileSync(join(fora, 'fixture.txt'), 'conteúdo de teste fora da interface');
    symlinkSync(join(fora, 'fixture.txt'), join(dist, 'assets', 'externo.txt'));
    symlinkSync('logo.svg', join(dist, 'assets', 'alias.svg'));
    assert.equal((await s.chamar('/assets/externo.txt')).status, 403);
    assert.equal((await s.chamar('/assets/alias.svg')).status, 200);
  } finally {
    await s.fechar();
    rmSync(fora, { recursive: true, force: true });
    rmSync(dist, { recursive: true, force: true });
  }
});
