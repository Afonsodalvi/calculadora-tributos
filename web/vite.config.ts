// Vite (build + dev server) and Vitest configuration of the web interface.
//  - npm run build  → web/dist (index.html + assets/ with hashed names), served by server.js at "/".
//  - npm run dev    → web/dev.mjs starts server.js and this dev server, which proxies /api to it.
//  - npm run test:web → Vitest (jsdom) over web/src/**/*.test.ts(x).
// The page runs under a strict CSP (script-src 'self'; style-src 'self'; font-src via default-src
// 'self'): nothing may be inlined into index.html, and no asset may become a data: URI (fonts would
// be blocked), hence assetsInlineLimit 0.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { origemDoProprioDev } from './src/lib/origemDev.ts';

const raiz = fileURLToPath(new URL('.', import.meta.url));
/** Local server the dev/preview servers forward /api to (web/dev.mjs sets it). */
const alvo = process.env.CALCULADORA_API ?? 'http://127.0.0.1:5180';

type CabecalhosEntrada = Record<string, string | string[] | undefined>;

const proxy = {
  '/api': {
    target: alvo,
    changeOrigin: true, // Host = the server's own (it only accepts localhost:PORT)
    configure(p: { on(evento: 'proxyReq', fn: (proxyReq: { removeHeader(nome: string): void }, req: { headers: CabecalhosEntrada }) => void): void }) {
      // only the dev page's own Origin (http://localhost:<VITE_PORT>, compared with the Host the
      // browser sent to Vite) is dropped; any other site keeps its Origin and the server refuses it (403)
      p.on('proxyReq', (proxyReq, req) => {
        if (origemDoProprioDev(req.headers.origin, req.headers.host)) proxyReq.removeHeader('origin');
      });
    },
  },
};

export default defineConfig({
  root: raiz,
  base: '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    assetsInlineLimit: 0,
    target: 'es2022',
    sourcemap: false,
    reportCompressedSize: false,
  },
  // cors: false → Vite answers no preflight and adds no Access-Control-Allow-Origin for other
  // localhost pages: the calculator answers them (and refuses them)
  server: { port: Number(process.env.VITE_PORT ?? 5173), strictPort: false, cors: false, proxy },
  preview: { port: Number(process.env.VITE_PORT ?? 4173), strictPort: false, cors: false, proxy },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/testes/preparar.ts'],
    restoreMocks: true,
    testTimeout: 15_000,
  },
});
