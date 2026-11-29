// Oracle: the official Go generator (ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0) compiled
// to WebAssembly (cmd/danfse-wasm), run inside Node. Its PDFs are byte-identical to the HTTP service.
// Dev tool only (the 29 MB .wasm is not part of the repository):
//   GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o <bin>/danfse.wasm ./cmd/danfse-wasm
//   cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" <bin>/wasm_exec.cjs
// Default <bin>: .work/danfse/bin (override with DANFSE_ORACULO_BIN).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const RAIZ = new URL('../../../', import.meta.url).pathname;

let api = null;

export async function carregarOraculo(bin = process.env.DANFSE_ORACULO_BIN ?? join(RAIZ, '.work', 'danfse', 'bin')) {
  if (api) return api;
  createRequire(import.meta.url)(join(bin, 'wasm_exec.cjs'));
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(readFileSync(join(bin, 'danfse.wasm')), go.importObject);
  go.run(instance); // never resolves (select{}); exports globalThis.danfseWasm
  api = globalThis.danfseWasm;
  if (!api?.ready) throw new Error(`oráculo WASM indisponível: ${api?.error}`);
  return api;
}

/** → { pdf: Buffer } or { erro: string } (the service error, without the WASM "PDF generation failed: " prefix). */
export function gerarOraculo(xml, { stc = 0, canhoto = true } = {}) {
  if (!api) throw new Error('chame carregarOraculo() antes');
  const texto = Buffer.isBuffer(xml) ? xml.toString('utf8') : xml;
  const r = api.gerarPdf(JSON.stringify({ xml: texto, stc, canhoto }));
  if (r.error) return { erro: String(r.error).replace(/^PDF generation failed: /, '') };
  return { pdf: Buffer.from(r.pdf, 'base64') };
}
