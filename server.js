// Entry point. Local mode by default (127.0.0.1:5180). To publish the API for other users,
// see README "Publicar a API" (HOST, API_TOKEN, ALLOWED_HOSTS, CORS_ORIGINS, RATE_LIMIT, TRUST_PROXY).
// Local conveniences: a busy port moves to the next free one when PORT was not given (up to +20),
// ABRIR_NAVEGADOR=1 opens the browser, and the data file (DATA_DIR) is printed at startup.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { exigirNodeSuportado } from './src/http/versao-node.js';

// Check before loading modules that depend on node:sqlite.
exigirNodeSuportado();
const { ehModoLocal, lerConfig } = await import('./src/http/config.js');
const { criarApp } = await import('./src/app.js');
const { escolherPorta, ErroPorta } = await import('./src/http/porta.js');
const { abrirNavegador } = await import('./src/http/navegador.js');

let cfg;
try {
  cfg = lerConfig();
} catch (e) {
  console.error(`Configuração inválida: ${e.message}`);
  process.exit(1);
}
let app;
try {
  app = criarApp(cfg, { raiz: fileURLToPath(new URL('.', import.meta.url)) });
} catch (e) {
  console.error(`A calculadora não conseguiu abrir: ${e.message}`);
  process.exit(1);
}
const server = createServer(app.handler);
server.requestTimeout = 60_000;
server.headersTimeout = 20_000;

let porta;
try {
  porta = await escolherPorta(server, { host: cfg.host, porta: cfg.port, fixa: cfg.portaFixa });
} catch (e) {
  if (!(e instanceof ErroPorta)) throw e;
  console.error(e.message);
  app.fechar();
  process.exit(1);
}
app.usarPorta(porta); // Host checks follow the port actually used

const endereco = cfg.local ? `http://localhost:${porta}` : `http://${cfg.host.includes(':') ? `[${cfg.host}]` : cfg.host}:${porta}`;
console.log(`Calculadora de tributos pronta em ${endereco}`);
if (porta !== cfg.port) console.log(`(A porta ${cfg.port} estava ocupada; a calculadora abriu na ${porta}.)`);
if (!app.interfaceGerada()) console.log('Atenção: a interface ainda não foi gerada. Na pasta do projeto, rode "npm ci" e depois "npm run build" (a API já funciona).');
console.log(`API: ${endereco}/api  (documentação: ${endereco}/#/api)`);
console.log(`Base de dados oficial da Receita: ${app.versaoBase?.v} (${app.versaoBase?.d})`);
const modoLocal = ehModoLocal(cfg);
// local mode without a token: the data is open to whoever reaches this port (a proxy forwarding to it too)
if (modoLocal && !cfg.token) {
  console.log(`Seus dados ficam em: ${app.arquivoDados}`);
  console.log('Dados salvos: ligados, só para quem usa nesta máquina. Para publicar atrás de um proxy, defina API_TOKEN e ALLOWED_HOSTS.');
}
// also behind a reverse proxy (HOST=127.0.0.1 with a token): say what is enforced
if (!modoLocal || cfg.token || cfg.limitePorMinuto) {
  const protecao = cfg.token ? 'exigido' : cfg.publico ? 'DESLIGADO (PUBLIC_API=1)' : 'desligado';
  console.log(`Proteções: token ${protecao}, limite ${cfg.limitePorMinuto || 'sem'} req/min por IP${cfg.confiarProxy ? ' (IP do cliente pelo X-Forwarded-For)' : ''}.`);
}
// never in server mode: nobody sits in front of that machine's browser
if (cfg.abrirNavegador && modoLocal) abrirNavegador(`${endereco}/`);

let saindo = false;
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sinal, () => {
    if (saindo) process.exit(0); // second Ctrl+C: leave now
    saindo = true;
    server.close(() => { app.fechar(); process.exit(0); });
    server.closeIdleConnections?.();
    // open browser tabs keep connections alive: do not hang on them
    setTimeout(() => server.closeAllConnections?.(), 1500).unref();
  });
}
