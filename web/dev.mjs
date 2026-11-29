// npm run dev: the local server (server.js, API on PORT, default 5180) plus the Vite dev server
// (VITE_PORT, default 5173) with hot reload, which forwards /api to the local server.
// Open the address Vite prints (http://localhost:5173). Ctrl+C stops both.
//   PORT=5190 VITE_PORT=5174 npm run dev   → other ports
// The saved data goes to a development folder (.dados-dev, ignored by git), never to the real
// dados.db of the calculator; DATA_DIR=... npm run dev chooses another one.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const web = fileURLToPath(new URL('.', import.meta.url));
const porta = process.env.PORT ?? '5180';
const pastaDev = process.env.DATA_DIR?.trim() || join(raiz, '.dados-dev');
process.env.CALCULADORA_API = `http://127.0.0.1:${porta}`;
console.log(`Dados salvos do desenvolvimento em ${pastaDev} (para outra pasta: DATA_DIR=... npm run dev).`);

const servidor = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], {
  cwd: raiz,
  env: { ...process.env, PORT: porta, DATA_DIR: pastaDev },
  stdio: 'inherit',
});

const { createServer } = await import('vite');
const vite = await createServer({ root: web, configFile: `${web}vite.config.ts` });
await vite.listen();
vite.printUrls();
console.log(`API da calculadora em ${process.env.CALCULADORA_API} (o Vite repassa /api para ela).`);

let saindo = false;
async function parar(codigo = 0) {
  if (saindo) return;
  saindo = true;
  servidor.kill('SIGTERM');
  await vite.close();
  process.exit(codigo);
}
servidor.on('exit', (codigo) => {
  if (!saindo) {
    console.error(`O servidor da calculadora parou (código ${codigo}).`);
    parar(codigo ?? 1);
  }
});
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => parar(0));
