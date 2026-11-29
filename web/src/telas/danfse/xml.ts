// Reads an XML on the client, only to show and organize it: which NFS-e it is (number, access key,
// issue date, customer, amount), whether it is a cancellation event, or something the DANFSe
// generator cannot use (NF-e, other city-hall layouts). The server stays the judge: anything that
// looks like an NFS-e, even an XML the browser cannot parse, is sent and the server's message is
// what the person sees.

export type Situacao = 0 | 1 | 2;

export interface LeituraNfse {
  tipo: 'nfse';
  /** nNFSe, as written in the XML */
  numero: string | null;
  /** infNFSe Id without the "NFS" prefix (50 characters), or null */
  chave: string | null;
  /** DPS subst/chSubstda: key of the NFS-e this one replaces */
  substitui: string | null;
  emitente: string | null;
  tomador: string | null;
  /** AAAA-MM-DD of the issue (dhEmi), or of the processing (dhProc) */
  data: string | null;
  /** service amount (vServ) or net amount (vLiq), exact decimal text */
  valor: string | null;
  /** tpAmb 2: test environment */
  homologacao: boolean;
  /** the browser could not parse it (the server will say why, or will read it anyway) */
  ilegivel: boolean;
}

export interface LeituraEvento {
  tipo: 'evento';
  chave: string;
  /** 1 = substituída, 2 = cancelada */
  situacao: Exclude<Situacao, 0>;
  descricao: string;
}

export interface LeituraOutro {
  tipo: 'outro';
  /** why it cannot become a DANFSe (plain Portuguese) */
  motivo: string;
}

export type LeituraXml = LeituraNfse | LeituraEvento | LeituraOutro;

/** NFS-e (padrão nacional) cancellation events and the watermark each one leads to. */
export const EVENTOS_NFSE: Record<string, { situacao: Exclude<Situacao, 0>; descricao: string }> = {
  e101101: { situacao: 2, descricao: 'Cancelamento de NFS-e' },
  e105102: { situacao: 1, descricao: 'Cancelamento de NFS-e por substituição' },
  e105104: { situacao: 2, descricao: 'Cancelamento de NFS-e deferido em análise fiscal' },
  e305101: { situacao: 2, descricao: 'Cancelamento de NFS-e por ofício' },
};

const NFE_NS = 'http://www.portalfiscal.inf.br/nfe';
const RAIZES_NFE = new Set(['nfeProc', 'NFe', 'procEventoNFe', 'envEvento', 'retConsSitNFe', 'enviNFe', 'nfeResultMsg', 'resNFe', 'resEvento']);

const texto = (el: Element | null | undefined): string | null => {
  const t = el?.textContent?.trim();
  return t ? t : null;
};

/** First descendant (any depth) with this local name, ignoring namespaces. */
function achar(raiz: Element | Document | null | undefined, nome: string): Element | null {
  if (!raiz) return null;
  const lista = raiz.getElementsByTagNameNS('*', nome);
  return lista.length ? (lista[0] ?? null) : null;
}

/** Follows a path of local names, each step at any depth below the previous one. */
function caminho(raiz: Element | Document | null | undefined, ...nomes: string[]): Element | null {
  let no: Element | Document | null | undefined = raiz;
  for (const n of nomes) {
    no = achar(no, n);
    if (!no) return null;
  }
  return no as Element | null;
}

const dataDe = (v: string | null): string | null => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const valorDe = (v: string | null): string | null => (v && /^\d+(\.\d+)?$/.test(v) ? v : null);

const vazia = (ilegivel: boolean): LeituraNfse => ({
  tipo: 'nfse',
  numero: null,
  chave: null,
  substitui: null,
  emitente: null,
  tomador: null,
  data: null,
  valor: null,
  homologacao: false,
  ilegivel,
});

/** Best effort when the browser cannot parse the XML (bare "&", undeclared prefixes…): number and key by pattern. */
function porPadrao(xml: string): LeituraNfse {
  const l = vazia(true);
  l.numero = /<(?:[\w.-]+:)?nNFSe\s*>\s*([^<\s]{1,20})\s*</.exec(xml)?.[1] ?? null;
  const id = /<(?:[\w.-]+:)?infNFSe\b[^>]*?\sId\s*=\s*["']([^"']+)["']/.exec(xml)?.[1];
  l.chave = id ? id.replace(/^NFS/, '') : null;
  return l;
}

/** Root element local name by pattern (after the prolog, comments and processing instructions). */
const raizPorPadrao = (xml: string): string | null => /^(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)*<(?:[\w.-]+:)?([\w.-]+)/.exec(xml.replace(/^﻿/, ''))?.[1] ?? null;

function lerNfse(doc: Document): LeituraNfse {
  const l = vazia(false);
  const inf = achar(doc, 'infNFSe');
  const dps = achar(inf ?? doc, 'infDPS');
  const id = inf?.getAttribute('Id')?.trim();
  l.chave = id ? id.replace(/^NFS/, '') : null;
  l.numero = texto(caminho(inf, 'nNFSe'));
  l.emitente = texto(caminho(inf, 'emit', 'xNome'));
  l.tomador = texto(caminho(dps, 'toma', 'xNome'));
  l.data = dataDe(texto(caminho(dps, 'dhEmi'))) ?? dataDe(texto(caminho(inf, 'dhProc'))) ?? dataDe(inf?.getAttribute('dhProc') ?? null);
  l.valor = valorDe(texto(caminho(dps, 'vServPrest', 'vServ'))) ?? valorDe(texto(caminho(inf, 'valores', 'vLiq')));
  l.substitui = texto(caminho(dps, 'subst', 'chSubstda'));
  l.homologacao = texto(caminho(dps, 'tpAmb')) === '2';
  return l;
}

function lerEvento(ped: Element): LeituraEvento | LeituraOutro {
  const codigo = Object.keys(EVENTOS_NFSE).find((c) => achar(ped, c));
  const chave = texto(achar(ped, 'chNFSe'));
  if (!codigo) return { tipo: 'outro', motivo: 'Evento da NFS-e que não cancela nem substitui a nota: não muda o DANFSe.' };
  if (!chave || !/^[0-9A-Z]{50}$/.test(chave)) {
    return { tipo: 'outro', motivo: 'Evento de cancelamento sem a chave de acesso da nota (chNFSe). Confira se é o XML do evento baixado do portal da NFS-e.' };
  }
  const e = EVENTOS_NFSE[codigo];
  return e ? { tipo: 'evento', chave, situacao: e.situacao, descricao: e.descricao } : { tipo: 'outro', motivo: 'Evento da NFS-e que não muda o DANFSe.' };
}

const MOTIVO_NFE = 'É XML de NF-e ou NFC-e (mercadorias). O DANFSe só sai do XML de uma NFS-e (nota de serviço).';

/** A file the browser cannot parse: read by pattern (number, key), and the server decides. */
function semParser(t: string): LeituraXml {
  const raiz = raizPorPadrao(t);
  if (raiz && RAIZES_NFE.has(raiz)) return { tipo: 'outro', motivo: MOTIVO_NFE };
  if (raiz && raiz !== 'NFSe' && /<(?:[\w.-]+:)?infPedReg\b/.test(t)) return { tipo: 'outro', motivo: 'Evento da NFS-e que não pôde ser lido. Confira se é o XML do evento baixado do portal da NFS-e.' };
  return porPadrao(t);
}

/** An '&' that does not start an entity: the XML is malformed for sure. */
const ENTIDADE_SOLTA = /&(?!(?:[A-Za-z_][\w.-]*|#\d+|#x[0-9A-Fa-f]+);)/;
/** Without CDATA, comments and processing instructions (a raw '&' is valid XML there). */
const semTrechosLivres = (x: string): string => x.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '');

/** What an XML file is, for the DANFSe tool. */
export function lerXml(xml: string): LeituraXml {
  const t = xml.replace(/^﻿/, '');
  if (!t.trim()) return { tipo: 'outro', motivo: 'O arquivo está vazio.' };
  // DTD/entities: never expanded here; the server refuses them with its own message
  if (/<!DOCTYPE|<!ENTITY/i.test(t)) return porPadrao(t);
  // a raw '&': DOMParser would fail, and Chromium builds its <parsererror> with a style attribute,
  // which the page CSP (style-src 'self') reports as a violation in the console. Skip the parser.
  // (Other malformed files — crossed tags, a cut file — still go through it; older Chromium may log
  // that same CSP noise for them, with no effect on the reading.)
  if (ENTIDADE_SOLTA.test(semTrechosLivres(t))) return semParser(t);
  let doc: Document | null = null;
  try {
    doc = new DOMParser().parseFromString(t, 'application/xml');
  } catch {
    doc = null;
  }
  if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length > 0) return semParser(t);
  const raiz = doc.documentElement;
  const nome = raiz.localName;
  if (nome === 'NFSe') return lerNfse(doc);
  const ped = achar(doc, 'infPedReg');
  if (ped) return lerEvento(ped);
  if (raiz.namespaceURI === NFE_NS || RAIZES_NFE.has(nome)) return { tipo: 'outro', motivo: MOTIVO_NFE };
  return {
    tipo: 'outro',
    motivo: `Não é o XML de uma NFS-e do padrão nacional (o arquivo começa com <${nome}>). O DANFSe sai do XML baixado do Emissor Nacional ou do portal da NFS-e, que começa com <NFSe>.`,
  };
}
