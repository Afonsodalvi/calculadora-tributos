// Invoice reading errors in plain Portuguese (POST /api/notas): technical messages (pdf.js in English,
// JS runtime errors) never reach the user; they become a message that says what to do, with the original
// text in `detalheTecnico`. HTTP statuses stay as they were (422 unreadable file, 429 full PDF queue).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subir } from '../lib/servidor.js';
import {
  ErroNota, traduzirErroTecnico, mensagemDoErro, MSG_PDF_PROTEGIDO, MSG_PDF_DANIFICADO, MSG_PDF_SEM_PAGINA, MSG_PDF_VAZIO, MSG_ARQUIVO_ILEGIVEL,
} from '../../src/notas/erros.js';
import { verificarPdf, lerDanfseIsolado, FilaPdfCheia } from '../../src/notas/pdf-items.js';
import { parseNfeXml, parseNfseXml } from '../../src/notas/xml-nf.js';

const INGLES = /\b(invalid|request|structure|password|undefined|cannot|error|failed|unexpected|missing)\b/i;

/** One-page PDF with the given content stream (uncompressed). */
function pdf(conteudo) {
  const dados = Buffer.from(conteudo, 'latin1');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${dados.length} >>\nstream\n${conteudo}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let b = Buffer.from('%PDF-1.4\n');
  const offs = [];
  objs.forEach((o, i) => { offs.push(b.length); b = Buffer.concat([b, Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')]); });
  const xref = b.length;
  return Buffer.concat([b, Buffer.from(`xref\n0 6\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)]);
}
const SO_CABECALHO = Buffer.from('%PDF-1.4\n%%EOF\n');
const SEM_PAGINAS = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const TRUNCADO = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595');
const CIFRADO = Buffer.concat([pdf('BT /F1 8 Tf 50 780 Td (DANFSe) Tj ET'), Buffer.from('trailer << /Encrypt 7 0 R >>\n')]);

test('pdf.js e erros do JavaScript → mensagem em português que diz o que fazer', () => {
  const casos = [
    ['InvalidPDFException', 'Invalid PDF structure.', MSG_PDF_DANIFICADO],
    ['Error', 'Invalid page request.', MSG_PDF_SEM_PAGINA],
    ['PasswordException', 'No password given', MSG_PDF_PROTEGIDO],
    ['PasswordException', 'Incorrect Password', MSG_PDF_PROTEGIDO],
    ['FormatError', 'Bad FCHECK in flate stream: 120, 239', MSG_PDF_DANIFICADO],
    ['Error', 'Invalid XRef stream header', MSG_PDF_DANIFICADO],
    ['InvalidPDFException', 'The PDF file is empty, i.e. its size is zero bytes.', MSG_PDF_VAZIO],
    ['UnknownErrorException', 'Unknown error', MSG_ARQUIVO_ILEGIVEL],
    ['TypeError', "Cannot read properties of undefined (reading 'str')", MSG_ARQUIVO_ILEGIVEL],
    ['RangeError', 'Invalid code point 99999999', MSG_ARQUIVO_ILEGIVEL],
    [undefined, undefined, MSG_ARQUIVO_ILEGIVEL],
  ];
  for (const [nome, msg, esperado] of casos) assert.equal(traduzirErroTecnico(nome, msg), esperado, `${nome}: ${msg}`);
  for (const m of [MSG_PDF_PROTEGIDO, MSG_PDF_DANIFICADO, MSG_PDF_SEM_PAGINA, MSG_PDF_VAZIO, MSG_ARQUIVO_ILEGIVEL]) {
    assert.doesNotMatch(m, INGLES, m);
    assert.match(m, /envie|digite/i, `diz o que fazer: ${m}`);
  }
});

test('mensagemDoErro: mensagem do usuário passa como está; a técnica vira português com o original à parte', () => {
  assert.deepEqual(mensagemDoErro(new ErroNota('Formato não reconhecido. Envie o PDF (DANFSe) ou o XML da nota.')), { erro: 'Formato não reconhecido. Envie o PDF (DANFSe) ou o XML da nota.' });
  const tecnico = Object.assign(new Error('Invalid PDF structure.'), { name: 'InvalidPDFException' });
  assert.deepEqual(mensagemDoErro(tecnico), { erro: MSG_PDF_DANIFICADO, detalheTecnico: 'Invalid PDF structure.' });
  assert.equal(mensagemDoErro(new TypeError('x'.repeat(1000))).detalheTecnico.length, 300);
  assert.ok(new FilaPdfCheia('cheia') instanceof ErroNota, 'a fila cheia continua sendo 429 (modulo.js testa a classe antes)');
});

test('verificarPdf: PDF cifrado tem mensagem própria (senha), filtros não suportados a de compactação', async () => {
  await assert.rejects(verificarPdf(CIFRADO), (e) => e instanceof ErroNota && e.message === MSG_PDF_PROTEGIDO && /não lê/.test(e.message));
  const lzw = Buffer.from('%PDF-1.4\n1 0 obj << /Length 1 /Filter /LZWDecode >>\nstream\nx\nendstream endobj\n%%EOF\n');
  await assert.rejects(verificarPdf(lzw), (e) => e instanceof ErroNota && /compactação que esta calculadora não lê/.test(e.message));
});

test('worker do PDF: erro técnico volta com o nome do pdf.js; erro do usuário volta como ErroNota', async () => {
  await assert.rejects(lerDanfseIsolado(new Uint8Array(SO_CABECALHO)), (e) => !(e instanceof ErroNota) && e.name === 'InvalidPDFException' && e.message === 'Invalid PDF structure.');
  await assert.rejects(lerDanfseIsolado(new Uint8Array(SEM_PAGINAS)), (e) => !(e instanceof ErroNota) && e.message === 'Invalid page request.');
  await assert.rejects(lerDanfseIsolado(new Uint8Array(pdf('BT /F1 8 Tf 50 780 Td (Boleto bancario) Tj ET'))), (e) => e instanceof ErroNota && /não parece ser um DANFSe/.test(e.message) && /envie o XML/.test(e.message));
});

test('leitores de XML: mensagens do usuário (ErroNota) que dizem o que enviar', () => {
  assert.throws(() => parseNfseXml('<NFSe><infNFSe></infNFSe></NFSe>'), (e) => e instanceof ErroNota && /infDPS/.test(e.message) && /Envie/.test(e.message));
  assert.throws(() => parseNfeXml('<nfeProc></nfeProc>'), (e) => e instanceof ErroNota && /infNFe/.test(e.message) && /Envie/.test(e.message));
  assert.throws(() => parseNfeXml(`<a>${' '.repeat(1024 * 1024)}</a>`), (e) => e instanceof ErroNota && /grande demais/.test(e.message));
});

test('POST /api/notas: 422 com mensagem em português, nunca o texto do pdf.js', async () => {
  const s = await subir();
  try {
    const enviar = (nome, corpo) => s.chamar('/api/notas', { method: 'POST', headers: { 'x-filename': nome }, body: corpo });
    const casos = [
      ['so-cabecalho.pdf', SO_CABECALHO, MSG_PDF_DANIFICADO, 'Invalid PDF structure.'],
      ['truncado.pdf', TRUNCADO, MSG_PDF_DANIFICADO, 'Invalid PDF structure.'],
      ['sem-paginas.pdf', SEM_PAGINAS, MSG_PDF_SEM_PAGINA, 'Invalid page request.'],
      ['cifrado.pdf', CIFRADO, MSG_PDF_PROTEGIDO, undefined],
      ['entidade.xml', Buffer.from('<NFSe><infNFSe><DPS><infDPS><nDPS>&#99999999;</nDPS></infDPS></DPS></infNFSe></NFSe>'), MSG_ARQUIVO_ILEGIVEL, 'Invalid code point 99999999'],
    ];
    for (const [nome, corpo, erro, detalheTecnico] of casos) {
      const r = await enviar(nome, corpo);
      assert.equal(r.status, 422, nome);
      assert.deepEqual(r.json, { erro, arquivo: nome, ...(detalheTecnico ? { detalheTecnico } : {}) }, nome);
      assert.doesNotMatch(r.json.erro, INGLES, nome);
    }
    const txt = await enviar('nada.txt', Buffer.from('ola'));
    assert.deepEqual(txt.json, { erro: 'Formato não reconhecido. Envie o PDF (DANFSe) ou o XML da nota.', arquivo: 'nada.txt' });
  } finally { await s.fechar(); }
});
