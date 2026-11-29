// Composition: shared official database + modules + HTTP guards + local data store + the web
// interface (web/dist, built by Vite). Each module registers its routes in the router (see
// src/*/modulo.js).
import { readFile, realpath } from 'node:fs/promises';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { abrirBanco } from './core/db.js';
import { ehModoLocal } from './http/config.js';
import { criarRoteador, criarContexto, ErroHttp } from './http/roteador.js';
import { criarSeguranca, registrarErro, chaveLimite, CABECALHOS_SEGURANCA, CSP_PAGINA } from './http/seguranca.js';
import { moduloNotas } from './notas/modulo.js';
import { moduloSimples } from './simples/modulo.js';
import { moduloRegimeRegular } from './regime-regular/modulo.js';
import { moduloAplicacaoRegimeRegular } from './regime-regular/aplicacao.js';
import { moduloDanfse } from './danfse/modulo.js';
import { estiloOficial, tratarOficial } from './regime-regular/comum/spring.js';
import { VERSAO_APLICACAO as VERSAO_REGIME_REGULAR } from './regime-regular/comum/problema.js';
import { VERSAO_APLICACAO as VERSAO_SIMPLES } from './simples/rtc/versao.js';
import { VERSAO_GERADOR_DANFSE } from './danfse/index.js';
import { criarArmazem } from './dados/armazem.js';
import { moduloDados } from './dados/modulo.js';
import { pastaDados } from './dados/pasta.js';
import { REGIMES } from './dados/validacao.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};

/** readFile errors that only mean "no such static file" for a client-chosen path (404, nothing logged). */
const ARQUIVO_INEXISTENTE = new Set(['ENOENT', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE']);

/**
 * Vite output with a content hash in the name (assets/index-B1x2Y3z4.js: 8 base64url characters
 * before the extension, not all lowercase letters, so "assets/whatever.svg" is not taken for one):
 * safe to cache for a year.
 */
function comHash(rel) {
  const m = /^assets\/(?:[^/]+\/)*[^/]*[-.]([A-Za-z0-9_-]{8})\.[a-z0-9]+$/.exec(rel);
  return Boolean(m && /[A-Z0-9_-]/.test(m[1]));
}

const NOMES_REGIMES = { simples: 'Simples Nacional', regular: 'Lucro Presumido ou Lucro Real (regime regular)' };

/** GET / while web/dist was not built yet (the API keeps working). Plain HTML: the CSP forbids inline styles. */
const PAGINA_SEM_INTERFACE = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Calculadora de tributos</title></head>
<body>
<h1>Calculadora de tributos</h1>
<p>A interface ainda não foi gerada. No terminal, na pasta do projeto, rode: npm ci e depois npm run build</p>
<p>Depois, recarregue esta página. A API continua funcionando em <a href="/api/info">/api</a>.</p>
</body>
</html>
`;

const MSG_DADOS_PUBLICO = 'Os dados salvos ficam desligados quando a calculadora é publicada sem token (PUBLIC_API=1, ALLOWED_HOSTS ou TRUST_PROXY sem API_TOKEN): defina API_TOKEN para usá-los.';

const ehRotaDados = (p) => p === '/api/dados' || p.startsWith('/api/dados/');

/** Headers a reverse proxy adds: in local mode without a token, a request that carries one did not come from this computer. */
const CABECALHOS_PROXY = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via'];
const MSG_ORIGEM = 'Origem não permitida. Configure CORS_ORIGINS.';
const MSG_ORIGEM_PROXY = 'Origem não permitida. Atrás de um proxy, repasse o nome do site (nginx: proxy_set_header Host $host) e configure ALLOWED_HOSTS e API_TOKEN; CORS_ORIGINS é só para outros sites.';
const HOST_LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Same-origin browser requests and local CLI calls without browser metadata. */
const mesmaOrigem = (req) => req.headers.origin == null
  ? [undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site'])
  : String(req.headers.origin).replace(/^https?:\/\//, '').toLowerCase() === String(req.headers.host ?? '').toLowerCase();

/**
 * @param cfg    lerConfig()
 * @param raiz   repository root (data/, docs/, web/dist/, package.json)
 * @param interfaceWeb  folder of the built interface (default <raiz>/web/dist; tests pass a temporary one)
 */
export function criarApp(cfg, { raiz, interfaceWeb = join(raiz, 'web', 'dist') }) {
  const base = abrirBanco(join(raiz, 'data', 'calculadora-pro.db'));
  const versaoBase = base.versao();
  const versaoApp = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).version;

  // Saved data. Safety net: a test run (node --test) without DATA_DIR never touches the user's real data.
  let pastaTemporaria = null;
  let pasta = cfg.pastaDados ?? pastaDados();
  if (!cfg.pastaDadosExplicita && process.env.NODE_TEST_CONTEXT) {
    // a fresh path, created only if a test writes (the store creates its folder on the first write)
    pastaTemporaria = join(tmpdir(), `calculadora-dados-teste-${process.pid}-${randomUUID()}`);
    pasta = pastaTemporaria;
  }
  const armazem = criarArmazem(pasta);
  // published without a token (HOST on the network with PUBLIC_API=1, or behind a proxy: ALLOWED_HOSTS
  // or TRUST_PROXY): the calculations stay open, the saved business data does not
  const modoLocal = ehModoLocal(cfg);
  const dadosLigados = Boolean(cfg.token) || modoLocal;
  // only the plain local use shows the data folder (it carries the OS user name): no token, not
  // published behind a proxy (ALLOWED_HOSTS / TRUST_PROXY), no CORS_ORIGINS=*
  const pastaVisivel = modoLocal && !cfg.token && !cfg.corsOrigens?.includes('*');
  // local mode without a token behind a proxy someone forgot to configure (nginx proxy_pass sends
  // Host 127.0.0.1:PORT): a request with proxy headers is treated as published, the data stays shut
  const viaProxy = (req) => cfg.local && !cfg.token && CABECALHOS_PROXY.some((h) => req.headers[h] != null);
  const mostrarPasta = (req) => pastaVisivel && !viaProxy(req) && mesmaOrigem(req);
  let avisouProxy = false;
  const avisarProxyUmaVez = () => {
    if (avisouProxy) return;
    avisouProxy = true;
    console.warn('Pedido chegou por um proxy com a calculadora em modo local e sem API_TOKEN: os dados salvos foram bloqueados. Defina API_TOKEN e ALLOWED_HOSTS (e TRUST_PROXY=1).');
  };

  const modulos = [
    moduloNotas(), moduloSimples({ base, raiz }), moduloRegimeRegular({ base, raiz }), moduloAplicacaoRegimeRegular({ base }),
    moduloDanfse(),
    moduloDados({ armazem, mostrarPasta, bloqueio: dadosLigados ? null : MSG_DADOS_PUBLICO }),
  ];
  const r = criarRoteador();
  for (const m of modulos) m.registrar(r);

  const pastaWeb = normalize(interfaceWeb);
  const paginaIndice = join(pastaWeb, 'index.html');
  const interfaceGerada = () => existsSync(paginaIndice);

  r.get('/api/saude', () => ({ status: 200, body: { status: 'ok' } }), { publica: true });
  r.get('/api/info', ({ req }) => ({
    status: 200,
    body: {
      versaoBase,
      modulos: modulos.filter((m) => m.nome).map((m) => ({ id: m.id, nome: m.nome })),
      autenticacao: Boolean(cfg.token),
      versaoApp,
      versaoNode: process.versions.node,
      calculadorasOficiais: { regimeRegular: VERSAO_REGIME_REGULAR, simplesNacional: VERSAO_SIMPLES, geradorDanfse: VERSAO_GERADOR_DANFSE },
      regimes: REGIMES.map((id) => ({ id, nome: NOMES_REGIMES[id] })),
      modo: modoLocal && !viaProxy(req) ? 'local' : 'servidor',
      dadosSalvos: dadosLigados && !viaProxy(req),
      // this route is public: the folder (it carries the user name) only for the plain local use,
      // and only to the page itself (same origin)
      pastaDados: mostrarPasta(req) ? armazem.pasta : null,
      interfaceGerada: interfaceGerada(),
    },
  }), { publica: true });
  const openapi = async () => ({ status: 200, body: JSON.parse(await readFile(join(raiz, 'docs', 'openapi.json'), 'utf8')) });
  r.get('/api/openapi.json', openapi, { publica: true });
  r.get('/api/api-docs', openapi, { publica: true }); // springdoc path of the official Java APIs

  let seg = criarSeguranca(cfg);

  /** A loopback Host with a named site in Origin is a proxy that did not pass the site name on: say how to fix it (not "use CORS_ORIGINS", which opens the data). */
  function mensagemOrigem(req) {
    const origem = String(req.headers.origin ?? '');
    let nome = '';
    try { nome = new URL(origem).hostname; } catch { nome = ''; }
    const outroNome = nome && !['localhost', '127.0.0.1', '[::1]', '::1'].includes(nome);
    return HOST_LOOPBACK.test(String(req.headers.host ?? '')) && outroNome ? MSG_ORIGEM_PROXY : MSG_ORIGEM;
  }

  function enviar(res, status, body, headers = {}, tipo) {
    const texto = typeof body === 'string' || Buffer.isBuffer(body);
    const vazio = body == null || (texto && body.length === 0);
    // serialized before the head goes out: a body that cannot be serialized becomes a 500 with a
    // message and a log line (handler), never a connection dropped in silence
    const saida = body == null ? undefined : texto ? body : JSON.stringify(body);
    res.writeHead(status, {
      ...CABECALHOS_SEGURANCA,
      // no body → no Content-Type (as Spring does)
      ...(vazio && !tipo ? {} : { 'content-type': tipo ?? (texto ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8') }),
      'cache-control': 'no-store',
      ...headers,
    });
    res.end(saida);
  }

  async function tratar(req, res) {
    if (!seg.hostPermitido(req)) return enviar(res, 403, { erro: 'Host não permitido. Configure ALLOWED_HOSTS.' });
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return enviar(res, 400, { erro: 'Requisição inválida.' }); }

    // Official API paths (/api/calculadora/**, /api/versao/**): same answers as the Java APIs
    // (Spring mapping, 404/405/415/406, firewall), after the app's own guards.
    const estilo = estiloOficial(req.url);
    if (estilo) {
      const cors = seg.cabecalhosCors(req);
      if (!seg.origemPermitida(req)) return enviar(res, 403, { erro: mensagemOrigem(req) });
      if (req.method === 'OPTIONS' && cors['access-control-allow-origin']) return enviar(res, 204, null, cors);
      const espera = seg.limite(req);
      if (espera) return enviar(res, 429, { erro: 'Muitas requisições. Tente de novo em instantes.' }, { ...cors, 'retry-after': String(espera) });
      if (!seg.tokenValido(req)) return enviar(res, 401, { erro: 'Token ausente ou inválido. Envie Authorization: Bearer <API_TOKEN>.' }, { ...cors, 'www-authenticate': 'Bearer' });
      return tratarOficial(req, res, { rotas: r.rotas.filter((x) => x.oficial), estilo, cors, criarContexto, enviarApp: enviar });
    }

    if (url.pathname.startsWith('/api/')) {
      // saved data: cross-site browser calls only from sites listed by name in CORS_ORIGINS (not "*")
      const dados = ehRotaDados(url.pathname);
      const cors = seg.cabecalhosCors(req, { dados });
      if (!seg.origemPermitida(req, { soListadas: dados })) return enviar(res, 403, { erro: mensagemOrigem(req) });
      if (dados && viaProxy(req)) {
        avisarProxyUmaVez();
        return enviar(res, 403, { erro: MSG_DADOS_PUBLICO }, cors);
      }
      if (req.method === 'OPTIONS') return enviar(res, 204, null, cors);
      const espera = seg.limite(req);
      if (espera) return enviar(res, 429, { erro: 'Muitas requisições. Tente de novo em instantes.' }, { ...cors, 'retry-after': String(espera) });
      const { rota, params, outroMetodo } = r.achar(req.method, url.pathname);
      if (!rota?.publica && !seg.tokenValido(req)) {
        return enviar(res, 401, { erro: 'Token ausente ou inválido. Envie Authorization: Bearer <API_TOKEN>.' }, { ...cors, 'www-authenticate': 'Bearer' });
      }
      if (!rota) {
        return outroMetodo
          ? enviar(res, 405, { erro: 'Método não permitido.' }, { ...cors, allow: outroMetodo.join(', ') })
          : enviar(res, 404, { erro: 'Rota não encontrada.' }, cors);
      }
      // cliente = the rate-limit key (client IP, IPv6 /64), for per-client caps inside handlers
      const saida = await rota.handler({ ...criarContexto(req, url, params), cliente: chaveLimite(seg.ipCliente(req)) });
      return enviar(res, saida.status, saida.body, { ...cors, ...saida.headers }, saida.tipo);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return enviar(res, 405, { erro: 'Método não permitido.' }, { allow: 'GET' });
    // the API documentation moved into the interface (#/api); "/api" is the address printed at startup
    if (url.pathname === '/api.html' || url.pathname === '/api') return enviar(res, 302, null, { location: '/#/api' });
    let rel;
    try { rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); } catch { return enviar(res, 400, { erro: 'Caminho inválido.' }); }
    if (rel.includes('\0')) return enviar(res, 404, { erro: 'Não encontrado.' });
    const arquivo = normalize(join(pastaWeb, rel));
    if (!arquivo.startsWith(pastaWeb + sep)) return enviar(res, 403, { erro: 'Proibido.' });
    if (arquivo === paginaIndice && !interfaceGerada()) {
      return enviar(res, 503, PAGINA_SEM_INTERFACE, { 'content-security-policy': CSP_PAGINA }, MIME['.html']);
    }
    let conteudo;
    try {
      const [raizReal, arquivoReal] = await Promise.all([realpath(pastaWeb), realpath(arquivo)]);
      if (!arquivoReal.startsWith(raizReal + sep)) return enviar(res, 403, { erro: 'Proibido.' });
      conteudo = await readFile(arquivoReal);
    } catch (e) {
      if (ARQUIVO_INEXISTENTE.has(e.code)) return enviar(res, 404, { erro: 'Não encontrado.' });
      throw e;
    }
    const tipo = MIME[extname(arquivo).toLowerCase()] ?? 'application/octet-stream';
    const cabecalhos = tipo.startsWith('text/html') ? { 'content-security-policy': CSP_PAGINA } : {};
    if (comHash(rel)) cabecalhos['cache-control'] = 'public, max-age=31536000, immutable';
    return enviar(res, 200, conteudo, cabecalhos, tipo);
  }

  async function handler(req, res) {
    try {
      await tratar(req, res);
    } catch (e) {
      if (res.headersSent) { res.destroy(); return; }
      if (e?.code === 'ENOENT' || e?.code === 'EISDIR') return enviar(res, 404, { erro: 'Não encontrado.' });
      if (e instanceof SyntaxError) return enviar(res, 400, { erro: 'JSON inválido.' });
      if (e instanceof URIError) return enviar(res, 400, { erro: 'Requisição inválida (codificação %XX malformada).' });
      if (e instanceof ErroHttp) return enviar(res, e.status, { erro: e.message });
      registrarErro(e);
      return enviar(res, 500, { erro: 'Erro interno.' });
    }
  }

  return {
    handler,
    versaoBase,
    versaoApp,
    modulos,
    rotas: r.rotas,
    pastaDados: armazem.pasta,
    arquivoDados: armazem.arquivo,
    interfaceGerada,
    /** The port actually listened on (server.js may move to the next free one): Host checks follow it. */
    usarPorta(porta) { seg = criarSeguranca({ ...cfg, port: porta }); },
    fechar() {
      base.close();
      armazem.fechar();
      if (pastaTemporaria) rmSync(pastaTemporaria, { recursive: true, force: true });
    },
  };
}
