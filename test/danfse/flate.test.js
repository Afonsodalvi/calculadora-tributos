// Go 1.27 compress/zlib at BestCompression (src/danfse/flate.js): reference vectors produced by the
// Go toolchain (test/danfse/ferramentas/go/zlib) and the logo streams of the official PDFs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { zlibGo } from '../../src/danfse/flate.js';
import { FIX } from './util.js';

const lcg = (n, seed, mod) => {
  const o = Buffer.alloc(n);
  let x = seed >>> 0;
  for (let i = 0; i < n; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; o[i] = (x >>> 24) % mod; }
  return o;
};
const ENTRADAS = {
  vazio: Buffer.alloc(0),
  'um-byte': Buffer.from('a'),
  curto: Buffer.from('hello hello hello hello'),
  'texto-pdf': Buffer.from('q\n0.5 w\n0 0 0 RG\n8.503937 799.937244 m\n586.771654 799.937244 l\nS\nQ\n'.repeat(40)),
  'aleatorio-1k': lcg(1000, 7, 256), // stored block
  'aleatorio-100k': lcg(100000, 11, 256), // window shifts, literal skipping
  'baixa-entropia-200k': lcg(200000, 13, 4), // several blocks, table reuse (EstimatedBits in float32)
  'repetitivo-300k': Buffer.from('abcabcabd'.repeat(33334)),
  'literais-longos': lcg(70000, 17, 64),
};

for (const v of JSON.parse(readFileSync(`${FIX}zlib-go.json`, 'utf8'))) {
  test(`zlib nível 9 igual ao Go: ${v.nome}`, () => {
    const z = zlibGo(ENTRADAS[v.nome]);
    if (v.hex) assert.equal(z.toString('hex'), v.hex);
    assert.equal(z.length, v.tamanho);
    assert.equal(createHash('sha256').update(z).digest('hex'), v.sha256);
    assert.deepEqual(inflateSync(z), ENTRADAS[v.nome]);
  });
}

test('logo: recomprimir os pixels gera os mesmos streams do PDF oficial (2,2 MB e 0,7 MB)', () => {
  for (const f of ['logo-rgb.flate', 'logo-smask.flate']) {
    const original = readFileSync(new URL(`../../data/danfse/${f}`, import.meta.url));
    assert.deepEqual(zlibGo(inflateSync(original)), original);
  }
});
