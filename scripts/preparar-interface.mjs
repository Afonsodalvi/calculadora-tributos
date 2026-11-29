// Runs before the server in `npm start`: builds the web interface (web/ → web/dist) when it was
// never built or when its sources changed since the last build (web/src, web/public,
// web/index.html, web/vite.config.ts, package.json). Otherwise it does nothing and costs a few
// milliseconds. It never stops the server from starting: when the build is not possible (dev
// tools not installed, as after `npm ci --omit=dev`) or fails, it says why and the server opens
// anyway (the API works; the page explains how to build the interface).
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const web = join(raiz, 'web');
const indice = join(web, 'dist', 'index.html');
const FONTES = ['src', 'public', 'index.html', 'vite.config.ts'].map((f) => join(web, f)).concat(join(raiz, 'package.json'));

/** Newest modification time (ms) of a file or of every file under a folder. */
function maisRecente(caminho) {
  let st;
  try { st = statSync(caminho); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  let max = 0;
  for (const nome of readdirSync(caminho)) max = Math.max(max, maisRecente(join(caminho, nome)));
  return max;
}

function precisaGerar() {
  if (!existsSync(indice)) return 'ausente';
  const gerada = statSync(indice).mtimeMs;
  return FONTES.some((f) => maisRecente(f) > gerada) ? 'desatualizada' : null;
}

const motivo = precisaGerar();
if (motivo) {
  let vite = null;
  try {
    createRequire(join(raiz, 'package.json')).resolve('vite/package.json');
    vite = await import('vite');
  } catch {
    vite = null;
  }
  if (!vite) {
    console.log(motivo === 'ausente'
      ? 'A interface ainda não foi gerada e as ferramentas para gerá-la não estão instaladas. Na pasta do projeto, rode "npm install" e depois "npm start" de novo. A API funciona mesmo assim.'
      : 'Os arquivos da interface mudaram, mas as ferramentas para gerá-la de novo não estão instaladas ("npm install"). Usando a interface gerada antes.');
  } else {
    console.log(motivo === 'ausente'
      ? 'Preparando a interface pela primeira vez (leva alguns segundos)…'
      : 'Atualizando a interface (leva alguns segundos)…');
    const inicio = Date.now();
    try {
      await vite.build({ root: web, configFile: join(web, 'vite.config.ts'), logLevel: 'error' });
      console.log(`Interface pronta em ${((Date.now() - inicio) / 1000).toFixed(1).replace('.', ',')} s.`);
    } catch (e) {
      console.error(`Não foi possível gerar a interface: ${String(e?.message ?? e).split('\n')[0]}`);
      console.error(existsSync(indice)
        ? 'A calculadora vai abrir com a interface gerada antes.'
        : 'A calculadora vai abrir mesmo assim (a API funciona). Para tentar de novo: npm run build');
    }
  }
}
