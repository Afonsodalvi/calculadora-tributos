// Errors of invoice reading (POST /api/notas) as the user reads them: what happened and what to do.
// ErroNota = a message written for the user (thrown by this folder). Anything else is technical
// (pdf.js in English: "Invalid PDF structure.", "Invalid page request.", PasswordException...; a JS
// TypeError/RangeError) and is translated by mensagemDoErro; the original text goes to `detalheTecnico`
// so it can still be reported. Plain JS, no Node imports (the readers also run in the browser).

export class ErroNota extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroNota';
  }
}

const DE_NOVO = 'Baixe o DANFSe de novo (no portal da NFS-e ou no e-mail em que ele chegou) e envie outra vez, ou envie o XML da nota.';
export const MSG_PDF_PROTEGIDO = 'Este PDF está protegido por senha ou criptografia, que esta calculadora não lê (o DANFSe original não tem senha). '
  + 'Baixe o DANFSe de novo no portal da NFS-e e envie outra vez, ou envie o XML da nota.';
export const MSG_PDF_DANIFICADO = `Este PDF está danificado ou incompleto e não pôde ser aberto. ${DE_NOVO}`;
export const MSG_PDF_SEM_PAGINA = `Este PDF não tem nenhuma página que possa ser lida (o arquivo está vazio ou danificado). ${DE_NOVO}`;
export const MSG_PDF_VAZIO = `O arquivo PDF está vazio. ${DE_NOVO}`;
export const MSG_ARQUIVO_ILEGIVEL = 'Não foi possível ler este arquivo. Confira se é o DANFSe (o PDF da NFS-e) ou o XML da nota e envie outra vez; '
  + 'se o problema continuar, envie o XML ou digite o valor da nota manualmente.';

/** pdf.js exception names (pdfjs-dist 6.x, src/shared/util.js) and messages, first match wins. */
const TRADUCOES = [
  [(nome, msg) => nome === 'PasswordException' || /\bpassword\b|encrypt/i.test(msg), MSG_PDF_PROTEGIDO],
  [(nome, msg) => /invalid page request/i.test(msg), MSG_PDF_SEM_PAGINA],
  [(nome, msg) => /file is empty|zero bytes/i.test(msg), MSG_PDF_VAZIO],
  [(nome, msg) => ['InvalidPDFException', 'FormatError', 'MissingPDFException', 'UnexpectedResponseException', 'ResponseException'].includes(nome)
    || /invalid pdf|pdf header|xref|unexpected end|bad (fcheck|fdict|encoding)|unknown compression|invalid (stream|object|root|header|block)|missing .*(entry|object)/i.test(msg), MSG_PDF_DANIFICADO],
];

/** Plain-Portuguese message for a technical error (name + message as thrown, also across the PDF worker). */
export function traduzirErroTecnico(nome, mensagem) {
  const msg = String(mensagem ?? '');
  for (const [casa, texto] of TRADUCOES) if (casa(String(nome ?? ''), msg)) return texto;
  return MSG_ARQUIVO_ILEGIVEL;
}

/** { erro, detalheTecnico? } of the 422 answer: user messages pass as they are, technical ones are translated. */
export function mensagemDoErro(e) {
  if (e instanceof ErroNota) return { erro: e.message };
  const detalhe = String(e?.message ?? e ?? '').slice(0, 300);
  return { erro: traduzirErroTecnico(e?.name, detalhe), ...(detalhe ? { detalheTecnico: detalhe } : {}) };
}
