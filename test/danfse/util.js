// Helpers for the DANFSe tests: fixtures, PDF object/content-stream extraction.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { escaparLiteral } from '../../src/danfse/conteudo.js';
import { winAnsi } from '../../src/danfse/fonte.js';

export const FIX = new URL('../fixtures/danfse/', import.meta.url).pathname;
export const fixture = (rel) => readFileSync(FIX + rel);
export const manifesto = () => JSON.parse(readFileSync(`${FIX}esperado.json`, 'utf8')).casos;

/** Indirect objects of a PDF written by our writer / folio: [{ num, dict, stream }]. */
export function objetos(buf) {
  const s = buf.toString('latin1');
  const out = [];
  const re = /(\d+) 0 obj\n/g;
  let m;
  while ((m = re.exec(s))) {
    const ini = m.index + m[0].length;
    const fimObj = s.indexOf('\nendobj\n', ini);
    let dict = s.slice(ini, fimObj);
    let stream = null;
    const k = dict.indexOf('\nstream\n');
    if (k >= 0) {
      const len = Number(/\/Length (\d+)/.exec(dict.slice(0, k))[1]);
      stream = buf.subarray(ini + k + 8, ini + k + 8 + len);
      dict = dict.slice(0, k);
      re.lastIndex = s.indexOf('\nendobj\n', ini + k + 8 + len) + 8;
    } else re.lastIndex = fimObj + 8;
    out.push({ num: Number(m[1]), dict, stream });
  }
  return out;
}

/** Inflated page content stream as a latin1 string. */
export function conteudo(pdf) {
  const objs = objetos(pdf);
  const pagina = objs.find((o) => o.dict.includes('/Type /Page '));
  const n = Number(/\/Contents (\d+) 0 R/.exec(pagina.dict)[1]);
  return inflateSync(objs.find((o) => o.num === n).stream).toString('latin1');
}

/** Text shown with Tj, in content-stream form (WinAnsi bytes, escaped). */
export const tj = (texto) => `(${escaparLiteral(winAnsi(texto))}) Tj`;

/** Every string drawn with Tj, decoded back from WinAnsi (enough for assertions on Latin text). */
export function textos(pdf) {
  const out = [];
  for (const m of conteudo(pdf).matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)) {
    out.push(m[1].replace(/\\([nrt\\()]|[0-7]{3})/g, (_, e) => ({ n: '\n', r: '\r', t: '\t' }[e] ?? (e.length === 3 ? String.fromCharCode(parseInt(e, 8)) : e))));
  }
  return out.map((s) => Buffer.from(s, 'latin1').toString('latin1'));
}

/** Text items positioned like pdf.js would see them, from our own content stream (x, baseline y). */
export function itensTexto(pdf) {
  const c = conteudo(pdf);
  const out = [];
  for (const m of c.matchAll(/BT\n\/(F\d) ([\d.]+) Tf\n(-?[\d.]+) (-?[\d.]+) Td\n\(((?:\\.|[^\\)])*)\) Tj\nET/g)) {
    out.push({ fonte: m[1], size: Number(m[2]), x: Number(m[3]), y: Number(m[4]), str: m[5] });
  }
  return out;
}
