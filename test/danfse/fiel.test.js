// Mode 'fiel': every case of the corpus must produce the very same bytes as the official generator
// (ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0, Go 1.27). Expected SHA-256 / error messages
// come from the official build (WASM, checked byte for byte against the HTTP service) — see
// test/danfse/ferramentas/gerar-casos.mjs. Inputs: official samples, the upstream tests' XMLs and
// synthetic XMLs (no real taxpayer data; nothing from test/fixtures/private).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gerarDanfse } from '../../src/danfse/index.js';
import { conteudo, fixture, manifesto, objetos } from './util.js';

const casos = manifesto();

test('corpus: 216 casos, todos com XML em test/fixtures/danfse (nada de fixtures privadas)', () => {
  assert.equal(casos.length, 216);
  for (const c of casos) assert.match(c.xml, /^(oficiais|upstream|sinteticos|extras)\/[\w.-]+\.xml$/);
  assert.equal(casos.filter((c) => c.erro).length, 19);
});

for (const c of casos) {
  test(`fiel byte a byte: ${c.nome} (stc=${c.stc}, canhoto=${c.canhoto})`, () => {
    const xml = fixture(c.xml);
    if (c.erro) {
      assert.throws(() => gerarDanfse(xml, { stc: c.stc, canhoto: c.canhoto }), (e) => e.message === c.erro);
      return;
    }
    const pdf = gerarDanfse(xml, { stc: c.stc, canhoto: c.canhoto });
    assert.equal(pdf.length, c.tamanho);
    assert.equal(createHash('sha256').update(pdf).digest('hex'), c.sha256);
  });
}

test('estrutura do PDF: 8 objetos sem marca d\'água, 9 com (ExtGState GS1 0,35)', () => {
  const xml = fixture('oficiais/nfse_valido_com_IBSCBS.xml');
  const sem = objetos(gerarDanfse(xml));
  assert.deepEqual(sem.map((o) => o.num), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.match(sem[7].dict, /\/MediaBox \[0 0 595\.28 841\.89\] \/Resources << \/Font << \/F1 3 0 R \/F2 4 0 R >> \/XObject << \/Im1 6 0 R >> >> \/Contents 7 0 R/);
  const com = gerarDanfse(xml, { stc: 2 });
  assert.equal(objetos(com)[6].dict, '<< /Type /ExtGState /ca 0.35 /CA 0.35 >>');
  assert.match(conteudo(com), /\/GS1 gs\nBT\n\/F2 60 Tf\n0\.35 0\.35 0\.35 rg\n0\.707107 0\.707107 -0\.707107 0\.707107 [\d.]+ [\d.]+ Tm\n\(CANCELADA\) Tj\nET\nQ$/);
  assert.match(com.toString('latin1'), /\/ID \[<[0-9A-F]{32}> <[0-9A-F]{32}>\] \/Size 10 >>\nstartxref\n\d+\n%%EOF\n$/);
});

test('determinístico: mesma entrada, mesmos bytes; string ou Buffer', () => {
  const xml = fixture('sinteticos/rich.xml');
  assert.deepEqual(gerarDanfse(xml), gerarDanfse(xml.toString('utf8')));
});
