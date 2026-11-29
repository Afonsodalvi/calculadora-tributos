// Pure helpers of the API page: the three groups of routes, the PowerShell version of each curl line
// (built from the line lib/regras/apiDoc.ts montarChamada produces, so both always say the same), and
// the request "Executar aqui" sends.
import { aspas } from '../../lib/regras/apiDoc';
import type { OpenApiOperacao } from '../../lib/tipos';

// ── Groups ──────────────────────────────────────────────────────────────────

export type IdGrupo = 'aplicacao' | 'regime-regular' | 'simples';

export const GRUPOS: { id: IdGrupo; titulo: string; descricao: string }[] = [
  { id: 'aplicacao', titulo: 'Aplicação', descricao: 'Rotas próprias desta calculadora: leitura de notas fiscais e o fluxo da tela (notas, Simples, regime regular).' },
  {
    id: 'regime-regular',
    titulo: 'Regime regular (contrato oficial)',
    descricao: 'As mesmas requisições e respostas da calculadora oficial do regime regular (calculadora-rtc-regime-regular), com as tabelas oficiais.',
  },
  {
    id: 'simples',
    titulo: 'Simples Nacional (contrato oficial)',
    descricao: 'As mesmas requisições e respostas da calculadora oficial do Simples Nacional (calculadora-rtc-simples-nacional).',
  },
];

/** Group of a path of the OpenAPI document (paths are relative to /api). */
export function grupoDaRota(path: string): IdGrupo {
  if (path === '/versao' || (path.startsWith('/calculadora/') && /(^|\/)simples-nacional(\/|$)/.test(path))) return 'simples';
  if (path.startsWith('/calculadora/') || path.startsWith('/versao/')) return 'regime-regular';
  return 'aplicacao';
}

/** Tag name for the page ("Dados Abertos - VERSÃO BETA" → "Dados abertos"). */
export function nomeTag(tag: string): string {
  if (/^versao-offline-controller$/i.test(tag)) return 'Versão da aplicação offline';
  const beta = /\s*-\s*VERS[ÃA]O BETA\s*$/i;
  let t = tag.replace(/\s*\(rotas próprias desta calculadora\)\s*$/i, '').trim();
  if (beta.test(t)) {
    // official tags are in Title Case: sentence case like the rest of the page
    t = t.replace(beta, '').trim();
    t = (t.charAt(0) + t.slice(1).toLowerCase()).replace(/\bnfs-e\b/gi, 'NFS-e');
  }
  return t || 'Outras';
}

/** Routes "Executar aqui" does not send: they change or erase the saved data of this computer. */
export const alteraDadosSalvos = (metodo: string, path: string): boolean => metodo !== 'GET' && metodo !== 'HEAD' && /^\/dados(\/|$)/.test(path);

export interface RotaDoc {
  path: string;
  metodo: string;
  op: OpenApiOperacao;
  tag: string;
}

export interface GrupoRotas {
  id: IdGrupo;
  titulo: string;
  descricao: string;
  /** sub-groups by tag, in document order */
  tags: { tag: string; rotas: RotaDoc[] }[];
  total: number;
}

/** Routes in the three groups (empty groups are left out), tags in the order they first appear. */
export function agruparRotas(rotas: RotaDoc[]): GrupoRotas[] {
  return GRUPOS.map((g) => {
    const tags = new Map<string, RotaDoc[]>();
    for (const r of rotas) {
      if (grupoDaRota(r.path) !== g.id) continue;
      const nome = nomeTag(r.tag);
      tags.set(nome, [...(tags.get(nome) ?? []), r]);
    }
    const lista = [...tags].map(([tag, rs]) => ({ tag, rotas: rs }));
    return { ...g, tags: lista, total: lista.reduce((s, t) => s + t.rotas.length, 0) };
  }).filter((g) => g.total > 0);
}

// ── The curl line, read back ────────────────────────────────────────────────

/** Splits a shell line into words (single quotes, '\'' escapes, backslash outside quotes). */
export function palavrasShell(linha: string): string[] {
  const out: string[] = [];
  let atual = '';
  let tem = false;
  let aspasAbertas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i] as string;
    if (aspasAbertas) {
      if (c === "'") aspasAbertas = false;
      else atual += c;
      continue;
    }
    if (c === "'") {
      aspasAbertas = true;
      tem = true;
    } else if (c === '\\' && i + 1 < linha.length) {
      atual += linha[++i];
      tem = true;
    } else if (/\s/.test(c)) {
      if (tem) out.push(atual);
      atual = '';
      tem = false;
    } else {
      atual += c;
      tem = true;
    }
  }
  if (tem) out.push(atual);
  return out;
}

export interface PartesChamada {
  metodo: string;
  url: string;
  /** headers in order, Content-Type included */
  cabecalhos: [string, string][];
  /** inline JSON body (-d) */
  corpo: string | null;
  /** body sent from a file (--data-binary @arquivo) */
  arquivo: string | null;
}

/** The parts of a curl line produced by montarChamada. */
export function lerCurl(curl: string): PartesChamada {
  const p = palavrasShell(curl);
  const partes: PartesChamada = { metodo: 'GET', url: '', cabecalhos: [], corpo: null, arquivo: null };
  for (let i = 1; i < p.length; i++) {
    const w = p[i] as string;
    if (w === '-s') continue;
    if (w === '-X') partes.metodo = (p[++i] ?? 'GET').toUpperCase();
    else if (w === '-H') {
      const h = p[++i] ?? '';
      const dois = h.indexOf(':');
      if (dois > 0) partes.cabecalhos.push([h.slice(0, dois).trim(), h.slice(dois + 1).trim()]);
    } else if (w === '-d' || w === '--data' || w === '--data-raw') partes.corpo = p[++i] ?? '';
    else if (w === '--data-binary') {
      const v = p[++i] ?? '';
      if (v.startsWith('@')) partes.arquivo = v.slice(1);
      else partes.corpo = v;
    } else if (!w.startsWith('-') && !partes.url) partes.url = w;
  }
  return partes;
}

// ── Binary answers ──────────────────────────────────────────────────────────

const BINARIOS: Record<string, string> = { 'application/pdf': 'pdf', 'application/octet-stream': 'bin', 'application/zip': 'zip' };

/** File extension when the documented success answer is a file (PDF…), else null. */
export function extensaoDaResposta(op: OpenApiOperacao): string | null {
  const respostas = (op.responses ?? {}) as Record<string, { content?: Record<string, unknown> } | undefined>;
  for (const [status, r] of Object.entries(respostas)) {
    if (!/^2/.test(status)) continue;
    for (const tipo of Object.keys(r?.content ?? {})) {
      const ext = BINARIOS[tipo.split(';')[0]?.trim().toLowerCase() ?? ''];
      if (ext) return ext;
    }
  }
  return null;
}

/** Output file name for a binary answer ("/danfse" + "pdf" → "danfse.pdf"). */
export function nomeArquivoSaida(path: string, ext: string): string {
  const ultimo = path.split('/').filter((s) => s && !s.startsWith('{')).pop() ?? 'resposta';
  return `${ultimo.replace(/[^a-z0-9-]+/gi, '-') || 'resposta'}.${ext}`;
}

/** Whether a Content-Type is text the page can show (JSON, text, XML, YAML). */
export { ehTipoTextual as ehTextual } from '../../lib/api';

// ── PowerShell ──────────────────────────────────────────────────────────────

/** PowerShell single-quoted string. */
export const aspasPs = (s: string): string => `'${s.replace(/'/g, "''")}'`;

const METODO_PS: Record<string, string> = { GET: 'Get', POST: 'Post', PUT: 'Put', DELETE: 'Delete', HEAD: 'Head', PATCH: 'Patch' };

/**
 * Invoke-RestMethod line equivalent to the curl line. JSON goes with "; charset=utf-8" so Windows
 * PowerShell 5.1 sends accents as UTF-8; a file body uses -InFile; a binary answer is saved with
 * -OutFile; the token, when the server needs one, goes in -Headers.
 */
export function montarPowerShell(partes: PartesChamada, { token = false, saida = null }: { token?: boolean; saida?: string | null } = {}): string {
  const args = [`-Method ${METODO_PS[partes.metodo] ?? partes.metodo}`, `-Uri ${aspasPs(partes.url)}`];
  let tipo: string | null = null;
  const outros: [string, string][] = [];
  for (const [k, v] of partes.cabecalhos) {
    if (k.toLowerCase() === 'content-type') tipo = v;
    else if (k.toLowerCase() !== 'authorization') outros.push([k, v]);
  }
  if (token) outros.push(['Authorization', 'Bearer SEU_TOKEN']);
  if (outros.length) args.push(`-Headers @{ ${outros.map(([k, v]) => `${/^[A-Za-z]\w*$/.test(k) ? k : aspasPs(k)} = ${aspasPs(v)}`).join('; ')} }`);
  if (tipo) args.push(`-ContentType ${aspasPs(/json/i.test(tipo) && !/charset/i.test(tipo) ? `${tipo}; charset=utf-8` : tipo)}`);
  if (partes.corpo != null) args.push(`-Body ${aspasPs(partes.corpo)}`);
  if (partes.arquivo) args.push(`-InFile ${aspasPs(partes.arquivo)}`);
  if (saida) args.push(`-OutFile ${aspasPs(saida)}`);
  return `Invoke-RestMethod ${args.join(' ')}`;
}

/** The curl line with the output file for a binary answer (-o danfse.pdf). */
export const curlComSaida = (curl: string, saida: string | null): string => (saida ? `${curl} -o ${aspas(saida)}` : curl);

// ── "Executar aqui" ─────────────────────────────────────────────────────────

/** Checks the address typed after /api; returns an error message or null. */
export function validarEndereco(endereco: string): string | null {
  const e = endereco.trim();
  if (!e.startsWith('/') || e.startsWith('//')) return 'O endereço começa com / logo depois de /api (por exemplo /calculadora/dados-abertos/ufs).';
  if (/\s/.test(e)) return 'Tire os espaços do endereço.';
  if (/[<>{}]/.test(e)) return 'Troque o que está entre < > ou { } por um valor antes de executar.';
  if (/(^|\/)\.\.?(\/|$|\?)/.test(e.split('?')[0] ?? '')) return 'O endereço não pode ter /./ nem /../.';
  return null;
}

/** First lines of a long text, for showing big answers without freezing the page. */
export function recortar(texto: string, max = 200_000): { texto: string; cortado: boolean } {
  return texto.length > max ? { texto: texto.slice(0, max), cortado: true } : { texto, cortado: false };
}

/** JSON pretty-printed when it parses; the text as it is otherwise. */
export function formatarCorpo(texto: string): string {
  try {
    return JSON.stringify(JSON.parse(texto), null, 2);
  } catch {
    return texto;
  }
}

/** "1,2 KB", "3,4 MB". */
export function tamanhoBR(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/** Markdown `code` spans of a description: odd parts are code. */
export const partesComCodigo = (texto: string): { codigo: boolean; texto: string }[] => texto.split('`').map((t, i) => ({ codigo: i % 2 === 1, texto: t }));
