// Mode 'corrigido': one test per deviation documented in src/danfse/CORRECOES.md, each checking that
// 'fiel' keeps the official text and 'corrigido' prints the NT-008 / XSD one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarDanfse } from '../../src/danfse/index.js';
import { HELVETICA } from '../../src/danfse/fonte.js';
import { conteudo, fixture, itensTexto, textos, tj } from './util.js';

const rich = fixture('sinteticos/rich.xml').toString();
const ambos = (xml, opts = {}) => ({
  fiel: gerarDanfse(Buffer.from(xml), opts),
  corr: gerarDanfse(Buffer.from(xml), { ...opts, modo: 'corrigido' }),
});
const tem = (pdf, texto) => conteudo(pdf).includes(tj(texto));
/** Value drawn right below a label (same x), as the reader would pair them. */
function valorAbaixo(pdf, rotulo) {
  const it = itensTexto(pdf);
  const r = it.find((i) => i.str === rotulo);
  return it.filter((i) => i.x === r.x && i.y < r.y && r.y - i.y < 12).sort((a, b) => b.y - a.y)[0]?.str;
}

test('modo inválido é recusado; fiel é o padrão', () => {
  assert.throws(() => gerarDanfse(rich, { modo: 'x' }), /modo inválido/);
  assert.deepEqual(gerarDanfse(rich), gerarDanfse(rich, { modo: 'fiel' }));
});

test('1. Ambiente Gerador conforme TSAmbGeradorNFSe (1 Prefeitura, 2 Sistema Nacional)', () => {
  const p1 = ambos(rich);
  assert.ok(tem(p1.fiel, 'Ambiente Gerador: Ambiente de Produção'));
  assert.ok(tem(p1.corr, 'Ambiente Gerador: Prefeitura'));
  const p2 = ambos(rich.replace('<ambGer>1</ambGer>', '<ambGer>2</ambGer>'));
  assert.ok(tem(p2.fiel, 'Ambiente Gerador: Ambiente de Homologação'));
  assert.ok(tem(p2.corr, 'Ambiente Gerador: Sistema Nacional da NFS-e'));
  assert.ok(tem(p2.corr, 'Tipo de Ambiente: Homologação'));
});

test('2. municípios com apóstrofo resolvidos pela tabela oficial MUNICIPIO', () => {
  const p = ambos(fixture('extras/municipios-apostrofo-todos.xml'));
  assert.ok(tem(p.fiel, 'Município:  - SP')); // name not found; the UF comes from the XML
  assert.ok(tem(p.corr, "Município: Santa Bárbara d'Oeste - SP"));
  for (const t of ["Santa Bárbara d'Oeste / SP", "Dias d'Ávila / BA", "Sant'Ana do Livramento / RS", "Alta Floresta D'Oeste / RO / BR"]) {
    assert.ok(textos(p.corr).some((x) => x.includes(t)), t);
    assert.ok(!textos(p.fiel).some((x) => x.includes(t)), t);
  }
});

test('3. Benefício Municipal com os valores do XML no lugar dos marcadores', () => {
  const casos = [
    [1, '', 'Isenção', 'Isenção'],
    [2, '<pRedBCBM>12.5</pRedBCBM>', "Redução da BC em 'ppBM' %'", 'Redução da BC em 12,50 %'],
    [2, '', "Redução da BC em 'ppBM' %'", 'Redução da BC em percentual'],
    [3, '<vRedBCBM>250.50</vRedBCBM>', "Redução da BC em R$ 'vInfoBM'", 'Redução da BC em R$ 250,50'],
    [4, '', "Alíquota Diferenciada de 'aliqDifBM' %", 'Alíquota Diferenciada de 2,50 %'],
  ];
  for (const [tp, bm, oficial, corrigido] of casos) {
    const xml = rich.replace('<tpBM>2</tpBM>', `<tpBM>${tp}</tpBM>`).replace('<vRedBCBM>250.50</vRedBCBM>', bm);
    const p = ambos(xml);
    assert.equal(valorAbaixo(p.fiel, 'Benefício Municipal'), oficial);
    assert.equal(valorAbaixo(p.corr, 'Benefício Municipal'), corrigido);
  }
});

test('4. endereço no exterior (endExt): cidade/província e código postal', () => {
  const p = ambos(fixture('extras/enderecos-exterior.xml'));
  const munUF = (pdf) => textos(pdf).filter((t) => /Lisboa|Buenos Aires|New York/.test(t));
  assert.deepEqual(munUF(p.fiel), []);
  assert.deepEqual(munUF(p.corr), ['Lisboa / Lisboa', 'Buenos Aires / CABA', 'New York / NY']);
  for (const cep of ['1000-001', 'C1002', '10001']) assert.ok(textos(p.corr).includes(cep), cep);
});

test('5. "\\n" na descrição e no complemento força nova linha (sem colar palavras)', () => {
  const p = ambos(fixture('extras/desc-quebras-de-linha.xml'));
  assert.ok(conteudo(p.fiel).includes('Linha um do serviço\\nLinha dois'.replace('ç', '\xe7')));
  const t = textos(p.corr);
  for (const l of ['Linha um do serviço', 'Linha dois do serviço', 'Linha três com CRLF', 'Linha após linhas em branco']) assert.ok(t.includes(l), l);
  assert.ok(t.includes('Inf. Cont.: Primeira linha da informação'));
  assert.ok(!conteudo(p.corr).includes('\\n'));
});

test('6. município do cabeçalho cortado para caber na moldura, mantendo a UF', () => {
  const p = ambos(fixture('extras/municipio-nome-longo.xml'));
  const oficial = 'Município: Vila Bela da Santíssima Trindade - MT';
  assert.ok(tem(p.fiel, oficial));
  const it = itensTexto(p.corr).find((i) => i.size === 8);
  const texto = textos(p.corr).find((t) => t.startsWith('Município: '));
  assert.match(texto, /^Município: Vila Bela da .+\.\.\. - MT$/);
  assert.ok(it.x + HELVETICA.medir(texto, 8) <= 20.62 * 72 / 2.54 + 1e-9);
  assert.ok(it.x + HELVETICA.medir(oficial, 8) > 20.85 * 72 / 2.54); // the official one crosses the frame
});

test('7. Total Deduções/Reduções = vDR, ou vCalcDR + vCalcReeRepRes', () => {
  const sem = rich.replace('<vDedRed><vDR>100.00</vDR></vDedRed>', '');
  const p = ambos(sem);
  assert.equal(valorAbaixo(p.fiel, 'Total Deduções/Reduções'), '-');
  assert.equal(valorAbaixo(p.corr, 'Total Deduções/Reduções'), 'R$ 110,00'); // 100,00 + 10,00
  assert.equal(valorAbaixo(ambos(rich).corr, 'Total Deduções/Reduções'), 'R$ 100,00');
});

test('8. Exclusões e Reduções da BC sem vCalcDR (NT-008)', () => {
  const p = ambos(rich);
  assert.equal(valorAbaixo(p.fiel, 'Exclusões e Reduções da Base de Cálculo'), 'R$ 869,26');
  assert.equal(valorAbaixo(p.corr, 'Exclusões e Reduções da Base de Cálculo'), 'R$ 769,26');
});

test('9. regApTribSN = 3 descrito (XSD TSRegimeApuracaoSimpNac)', () => {
  const p = ambos(fixture('extras/regaptribsn-3.xml'));
  assert.equal(valorAbaixo(p.fiel, 'Regime de Apuração Tributária pelo SN'), '-');
  assert.match(valorAbaixo(p.corr, 'Regime de Apuração Tributária pelo SN'), /^3 - Regime de apuração dos tributos federais e municipal por fora do SN conforme/);
});

test('fora das correções, os dois modos desenham o mesmo conteúdo', () => {
  const xml = fixture('oficiais/nfse_valido_com_IBSCBS.xml');
  const p = ambos(xml);
  const norm = (c) => c.replace(/\(Ambiente Gerador: [^)]*\) Tj/, '').replace(/\(R\$ [\d.,]+\) Tj/g, '');
  assert.equal(norm(conteudo(p.corr)), norm(conteudo(p.fiel)));
});
