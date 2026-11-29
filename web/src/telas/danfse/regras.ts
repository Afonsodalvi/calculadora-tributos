// Pure rules of the "Gerar DANFSe" screen: options sent to POST /api/danfse, PDF and ZIP names,
// the server's messages (the official generator's, in English or Go jargon) in plain Portuguese,
// and the saved preferences.
import { nomeDeArquivo } from '../../lib/csv';
import { mensagemPorStatus } from '../../lib/mensagens';
import type { Situacao } from './xml';

export type Modo = 'corrigido' | 'fiel';

/** Saved per company (useEstadoSalvo key 'danfse'). */
export interface PreferenciasDanfse {
  modo: Modo;
  /** default for the notes added from now on */
  canhoto: boolean;
}

export const PREFERENCIAS_PADRAO: PreferenciasDanfse = { modo: 'corrigido', canhoto: true };

/** Saved data of any shape → valid preferences (old or hand-edited data never breaks the screen). */
export function normalizarPreferencias(v: unknown): PreferenciasDanfse {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof PreferenciasDanfse, unknown>>;
  return {
    modo: o.modo === 'fiel' ? 'fiel' : 'corrigido',
    canhoto: typeof o.canhoto === 'boolean' ? o.canhoto : PREFERENCIAS_PADRAO.canhoto,
  };
}

export const SITUACOES: { valor: Situacao; rotulo: string; sufixo: string }[] = [
  { valor: 0, rotulo: 'Normal', sufixo: '' },
  { valor: 1, rotulo: 'Substituída', sufixo: 'substituida' },
  { valor: 2, rotulo: 'Cancelada', sufixo: 'cancelada' },
];
export const rotuloSituacao = (s: Situacao): string => SITUACOES.find((x) => x.valor === s)?.rotulo ?? 'Normal';

/** The options a PDF was generated with (a PDF is valid only while they stay the same). */
export interface OpcoesPdf {
  stc: Situacao;
  canhoto: boolean;
  modo: Modo;
}
export const mesmasOpcoes = (a: OpcoesPdf, b: OpcoesPdf): boolean => a.stc === b.stc && a.canhoto === b.canhoto && a.modo === b.modo;

/** POST /api/danfse?stc=…&canhoto=…&modo=… (src/danfse/modulo.js). */
export const enderecoDanfse = (o: OpcoesPdf): string => `/api/danfse?stc=${o.stc}&canhoto=${o.canhoto ? 'true' : 'false'}&modo=${o.modo}`;

/** The server refuses bodies over 5 MiB (src/danfse/preparacao.js MAX_XML). */
export const LIMITE_XML = 5 * 1024 * 1024;

const semExtensao = (nome: string): string => nome.replace(/\.[^./\\]+$/, '');

/**
 * PDF name: "DANFSe-228.pdf" from the NFS-e number; the file name when the XML has no number;
 * "-cancelada" / "-substituida" when the PDF carries that watermark.
 */
export function nomePdf(numero: string | null, arquivo: string, stc: Situacao): string {
  const n = (numero ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 30);
  const base = n ? `DANFSe-${n}` : `DANFSe-${nomeDeArquivo(semExtensao(arquivo))}`;
  const sufixo = SITUACOES.find((x) => x.valor === stc)?.sufixo;
  return `${base}${sufixo ? `-${sufixo}` : ''}.pdf`;
}

/** Same names inside one ZIP get " (2)", " (3)"… before the extension. */
export function nomesUnicos(nomes: string[]): string[] {
  const usados = new Set<string>();
  return nomes.map((nome) => {
    let candidato = nome;
    for (let i = 2; usados.has(candidato.toLowerCase()); i++) candidato = nome.replace(/(\.[^.]+)?$/, ` (${i})$1`);
    usados.add(candidato.toLowerCase());
    return candidato;
  });
}

/** "DANFSe-2026-11-28.zip" (local date). */
export const nomeZip = (dataLocal: string): string => `DANFSe-${dataLocal}.zip`;

/** "81 KB", "1,2 MB". */
export function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

export interface ErroDanfse {
  /** what happened and what to do, in plain words */
  mensagem: string;
  /** the generator's own text, for whoever needs to dig ("Detalhe técnico") */
  detalhe: string | null;
}

const BAIXE_DE_NOVO = 'Baixe o XML de novo no portal da NFS-e e tente outra vez.';

/** Known messages of the official generator (src/danfse) → plain Portuguese. First match wins. */
const TRADUCOES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^(xml não informado\.?|input xml is empty|eof)$/i, () => `O arquivo não tem conteúdo de nota (está vazio ou só tem comentários). ${BAIXE_DE_NOVO}`],
  [/^xml contains dtd or entity declaration/i, () => 'O XML traz uma declaração DOCTYPE ou ENTITY, que o gerador recusa por segurança. Use o XML original, baixado do portal da NFS-e.'],
  [/^expected element type <NFSe> but have <([^>]+)>/i, (m) => `Não é o XML de uma NFS-e do padrão nacional (o arquivo começa com <${m[1]}>). O DANFSe sai do XML baixado do Emissor Nacional ou do portal da NFS-e, que começa com <NFSe>.`],
  [/^xml: encoding "([^"]+)" declared/i, (m) => `O XML está na codificação ${m[1]}, e o gerador só lê UTF-8. Use o XML original do portal (ele vem em UTF-8) ou salve o arquivo como UTF-8.`],
  [/^xml: unsupported version "([^"]*)"/i, (m) => `O XML declara a versão ${m[1]} do formato XML; o gerador só lê a versão 1.0. ${BAIXE_DE_NOVO}`],
  [/^XML syntax error on line (\d+): unexpected EOF/i, (m) => `O XML termina no meio (linha ${m[1]}): o arquivo está incompleto. ${BAIXE_DE_NOVO}`],
  [/^XML syntax error on line (\d+): illegal character/i, (m) => `O XML tem um caractere inválido na linha ${m[1]}. ${BAIXE_DE_NOVO}`],
  [/^XML syntax error on line (\d+)/i, (m) => `O XML está com defeito na linha ${m[1]} (pode ter sido editado à mão ou estar danificado). ${BAIXE_DE_NOVO}`],
  [/^strconv\.Parse(?:Float|Int): parsing "([^"]*)": value out of range/i, (m) => `Um número do XML é grande demais para o gerador ("${m[1]}"). Confira se o XML é o original da nota.`],
  [/^strconv\.Parse(?:Float|Int): parsing "": invalid syntax/i, () => 'Um campo de valor do XML está vazio ou só tem espaços. Confira se o XML é o original da nota, sem edições.'],
  [/^strconv\.Parse(?:Float|Int): parsing "([^"]*)": invalid syntax/i, (m) => `Um valor do XML não está no formato esperado ("${m[1]}"). No XML da NFS-e os valores usam ponto para os centavos (1000.50) e os códigos são números inteiros. Confira se o XML não foi editado.`],
  [/^infNFSe Id is empty/i, () => 'O XML não traz a chave de acesso da NFS-e (o Id do grupo infNFSe). Use o XML completo da nota, baixado do portal da NFS-e.'],
  [/^(request entity too large|input exceeds maximum size|sanitized input exceeds)/i, () => 'O arquivo passa de 5 MB, o limite do gerador. Um XML de NFS-e tem poucos KB: confira se é o arquivo certo.'],
  [/^internal server error$/i, () => 'O gerador não conseguiu montar o PDF desta nota: algum valor do XML não pôde ser impresso. Confira se o XML é o original baixado do portal; se for, avise quem mantém a calculadora.'],
  [/^(parâmetro (stc|canhoto|modo) inválido|modo inválido)/i, () => 'A calculadora recusou as opções escolhidas. Recarregue a página e tente de novo.'],
];

/**
 * Message for a refused DANFSe: `mensagem` is the server's {sucesso:false, mensagem} text when it
 * sent one. Unknown texts become a generic sentence plus the original as `detalhe`.
 */
export function traduzirErroDanfse(mensagem: string | null | undefined, status: number): ErroDanfse {
  const m = (mensagem ?? '').trim();
  if (m) {
    for (const [padrao, fazer] of TRADUCOES) {
      const r = padrao.exec(m);
      if (r) return { mensagem: fazer(r), detalhe: m };
    }
    if (status === 400) return { mensagem: 'O gerador não conseguiu ler este XML. Confira se é o XML original da NFS-e, baixado do portal.', detalhe: m };
  }
  if (status === 413) return { mensagem: 'O arquivo passa de 5 MB, o limite do gerador. Um XML de NFS-e tem poucos KB: confira se é o arquivo certo.', detalhe: m || null };
  if (status === 500) return { mensagem: 'O gerador não conseguiu montar o PDF desta nota: algum valor do XML não pôde ser impresso. Confira se o XML é o original baixado do portal; se for, avise quem mantém a calculadora.', detalhe: m || null };
  return { mensagem: mensagemPorStatus(status), detalhe: m || null };
}

/** `mensagem` of an error body {sucesso:false, mensagem} (also accepts { erro } of the app routes). */
export function mensagemDoCorpo(corpo: unknown): string | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const c = corpo as { mensagem?: unknown; erro?: unknown };
  if (typeof c.mensagem === 'string') return c.mensagem;
  if (typeof c.erro === 'string') return c.erro;
  return null;
}
