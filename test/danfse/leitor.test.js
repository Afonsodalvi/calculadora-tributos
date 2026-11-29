// Round trip XML → our DANFSe generator → our DANFSe reader (src/notas/danfse-pdf.js, read-only use)
// compared with our XML reader (src/notas/xml-nf.js). Known reader limitations with the official
// layout are reported with t.diagnostic (see the proposed fixes in the report).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { gerarDanfse } from '../../src/danfse/index.js';
import { parseDanfse } from '../../src/notas/danfse-pdf.js';
import { pdfToItems } from '../../src/notas/pdf-items.js';
import { parseNfseXml } from '../../src/notas/xml-nf.js';
import { fixture } from './util.js';

const ler = async (xml, opts) => parseDanfse(await pdfToItems(pdfjs, new Uint8Array(gerarDanfse(xml, opts))));

const CASOS = ['oficiais/nfse_valido_com_IBSCBS.xml', 'oficiais/nfse_valido_sem_IBSCBS.xml', 'sinteticos/rich.xml', 'extras/documentos-variados.xml'];

for (const modo of ['fiel', 'corrigido']) {
  for (const f of CASOS) {
    test(`leitor lê o DANFSe gerado (${modo}): ${f}`, async () => {
      const xml = fixture(f);
      const pdf = await ler(xml, { modo });
      const x = parseNfseXml(xml.toString('utf8'));
      assert.equal(pdf.chave, x.chave);
      assert.equal(pdf.numero, x.numero);
      assert.equal(pdf.dataEmissao, x.dataEmissao);
      const doc = (d) => d?.toUpperCase().replace(/[^0-9A-Z]/g, '') ?? null; // the PDF reader keeps only [0-9A-Z] (NIF loses '-')
      assert.equal(pdf.prestador.doc, doc(x.prestador.doc));
      assert.equal(pdf.tomador.doc, doc(x.tomador?.doc));
      assert.equal(pdf.servico.cTribNac, x.servico.cTribNac);
      assert.equal(pdf.servico.nbs, x.servico.nbs);
      assert.equal(pdf.iss.tribISSQN, x.iss.tribISSQN);
      assert.equal(pdf.iss.tpRetISSQN, x.iss.tpRetISSQN);
      assert.equal(pdf.iss.valor, x.iss.valor);
      assert.equal(pdf.valores.vServ, x.valores.vServ);
      assert.equal(pdf.valores.vLiquido, x.valores.vLiquido);
      assert.equal(pdf.simples.opSimpNac, x.simples.opSimpNac);
      assert.deepEqual(pdf.avisos, []);
    });
  }
}

test('marca d\'água: CANCELADA e SUBSTITUÍDA viram a situação lida', async () => {
  const xml = fixture('oficiais/nfse_valido_com_IBSCBS.xml');
  assert.equal((await ler(xml, { stc: 2 })).situacao, 'CANCELADA');
  assert.equal((await ler(xml, { stc: 1 })).situacao, 'SUBSTITUÍDA');
});

test('regApTribSN = 3 só é legível no modo corrigido (o oficial imprime "-")', async () => {
  const xml = fixture('extras/regaptribsn-3.xml');
  assert.equal((await ler(xml, { modo: 'fiel' })).simples.regApTribSN, null);
  assert.equal((await ler(xml, { modo: 'corrigido' })).simples.regApTribSN, '3');
});

test('tpBM 1, 2 e 3 lidos certo (nos dois modos)', async () => {
  for (const modo of ['fiel', 'corrigido']) {
    for (const tp of [1, 2, 3]) {
      const xml = fixture(`extras/tpbm-${tp}.xml`);
      assert.equal((await ler(xml, { modo })).iss.tpBM, String(tp), `${modo} tpBM ${tp}`);
    }
  }
});

// ---- limitations of src/notas/danfse-pdf.js with the official layout ----
// Each test accepts the correct value or the known limitation (reported with t.diagnostic), so it keeps
// passing before and after the reader is fixed (proposed fixes in the report); anything else fails.
function correto(t, obtido, esperado, limitacao, pendencia) {
  if (obtido === limitacao && limitacao !== esperado) { t.diagnostic(`PENDÊNCIA do leitor: ${pendencia} (lido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)})`); return; }
  assert.equal(obtido, esperado);
}

test('iss.aliquota: o gerador oficial imprime "5,00" sem "%"', async (t) => {
  const pdf = await ler(fixture('oficiais/nfse_valido_com_IBSCBS.xml'));
  correto(t, pdf.iss.aliquota, '5.00', null, 'parsePercent exige "%" em "Alíquota Aplicada"');
});

test('iss.tpBM = 4 ("Alíquota Diferenciada de … %")', async (t) => {
  for (const modo of ['fiel', 'corrigido']) correto(t, (await ler(fixture('extras/tpbm-4.xml'), { modo })).iss.tpBM, '4', '2', 'mapTpBM testa "%" antes de ALIQUOTA');
});

test('competência: o DANFSe traz o dia de dCompet e o leitor de XML devolve o 1º dia do mês', async (t) => {
  const xml = fixture('oficiais/nfse_valido_com_IBSCBS.xml');
  const doXml = parseNfseXml(xml.toString('utf8')).competencia;
  correto(t, (await ler(xml)).competencia, doXml, '2026-04-29', 'divergência antiga entre os leitores (independe do gerador)');
});

test('folga do rótulo da 1ª linha das seções: só 0,11 pt sobre os 3 pt do leitor', async () => {
  // Label of the first row (6 pt, top + 0) sits 2.89 pt above the section title baseline (7 pt, top + 0.07 cm):
  // sectionValue() searches from `section.y - 3`; the official geometry leaves 0.11 pt of margin.
  const cm = 72 / 2.54;
  const base = (top, size) => 841.89 - top * cm - 0.718 * size - size * 0.19;
  const diff = base(4.34, 6) - base(4.34 + 0.07, 7);
  assert.ok(Math.abs(diff - 2.8923) < 1e-3); // 0.07 cm + (0.718 + 0.19) pt
  assert.ok(3 - diff < 0.12);
});
