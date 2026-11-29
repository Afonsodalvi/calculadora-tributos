// Client of the local server. Every call goes through api():
//  - sends the access token (Authorization: Bearer) when the server was published with API_TOKEN;
//    on a 401 it asks the shell's token screen (registrarPedidoDeToken) and retries;
//  - reports whether the server answers (aoMudarConexao), so the shell can show the
//    "não foi possível falar com a calculadora" banner;
//  - never throws for an HTTP error: you get { ok, status, body, texto, headers }. Use apiJson()
//    when you want the body or a thrown ErroApi with a plain-Portuguese message; { binario: true }
//    also gives the Blob of a file answer (PDF, ZIP) in the same request.
// An ErroApi of an HTTP answer keeps its headers (Retry-After of a 429: erro.retryAfter).
// apiComPausa() waits and resends on 429 (Retry-After 1–30 s, up to 6 pauses), like the old UI.
import { MSG_SERVIDOR_FORA, MSG_TOKEN_RECUSADO, mensagemDeResposta } from './mensagens';

export interface OpcoesApi {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
  /** object/array → JSON; Blob, File, ArrayBuffer or typed array → raw bytes */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** read a non-text answer (PDF, ZIP, image) as bytes: RespostaApi.blob, texto ''. Text answers
   *  (JSON, XML, text) still fill texto and body. */
  binario?: boolean;
  /** the request survives the page closing (the browser limits the body to 64 KiB) */
  keepalive?: boolean;
}

export interface RespostaApi<T = unknown> {
  ok: boolean;
  status: number;
  /** parsed JSON, or null (empty or not JSON) */
  body: T | null;
  texto: string;
  headers: Headers;
  /** only with { binario: true }: the bytes of a non-text answer, else null */
  blob?: Blob | null;
  /** only with { binario: true }: file name from Content-Disposition, when sent */
  nomeArquivo?: string | null;
}

export type TipoErroApi = 'rede' | 'http' | 'token' | 'abortado';

/** Error with a message ready for the screen. */
export class ErroApi extends Error {
  readonly tipo: TipoErroApi;
  readonly status: number;
  readonly corpo: unknown;
  /** headers of the HTTP answer, when there was one */
  readonly headers: Headers | null;
  constructor(tipo: TipoErroApi, mensagem: string, status = 0, corpo: unknown = null, headers: Headers | null = null) {
    super(mensagem);
    this.name = 'ErroApi';
    this.tipo = tipo;
    this.status = status;
    this.corpo = corpo;
    this.headers = headers;
  }
  /** Retry-After of a 429 (seconds as text), or null */
  get retryAfter(): string | null {
    return this.headers?.get('retry-after') ?? null;
  }
}

/** Content type read as text (JSON, XML, text, YAML, JavaScript; empty counts as text). */
export const ehTipoTextual = (tipo: string | null | undefined): boolean => !tipo || /json|^text\/|xml|yaml|javascript/i.test(tipo);

/** File name of a Content-Disposition header (filename*=UTF-8'' or filename=), decoded; or null. */
function nomeDoAnexo(headers: Headers): string | null {
  const disp = headers.get('content-disposition') ?? '';
  const nome = /filename\*=UTF-8''([^;]+)/i.exec(disp)?.[1] ?? /filename="?([^";]+)"?/i.exec(disp)?.[1] ?? null;
  try {
    return nome ? decodeURIComponent(nome) : null;
  } catch {
    return nome; // keep as sent
  }
}

export const ehAbortado = (e: unknown): boolean => (e instanceof ErroApi && e.tipo === 'abortado') || (e instanceof DOMException && e.name === 'AbortError');

// ── Token (only when the server requires one) ───────────────────────────────

export const CHAVE_TOKEN = 'calculadora-api-token';

export function lerToken(): string | null {
  try {
    return sessionStorage.getItem(CHAVE_TOKEN);
  } catch {
    return null;
  }
}
export function guardarToken(token: string): void {
  try {
    sessionStorage.setItem(CHAVE_TOKEN, token);
  } catch {
    /* private mode: the token lives only in this page */
  }
  tokenEmMemoria = token;
}
export function esquecerToken(): void {
  try {
    sessionStorage.removeItem(CHAVE_TOKEN);
  } catch {
    /* ignore */
  }
  tokenEmMemoria = null;
}
let tokenEmMemoria: string | null = null;
const tokenAtual = (): string | null => lerToken() ?? tokenEmMemoria;

/** Asks the person for a token; `invalido` = the last one was refused. null = gave up. */
export type PedidoDeToken = (invalido: boolean) => Promise<string | null>;
let pedidoDeToken: PedidoDeToken | null = null;
let pedidoEmCurso: Promise<string | null> | null = null;

/** The shell registers its token screen here (one at a time). Returns the unregister function. */
export function registrarPedidoDeToken(fn: PedidoDeToken): () => void {
  pedidoDeToken = fn;
  return () => {
    if (pedidoDeToken === fn) pedidoDeToken = null;
  };
}

function solicitarToken(invalido: boolean): Promise<string | null> {
  if (!pedidoDeToken) return Promise.resolve(null);
  // concurrent 401s share one question
  pedidoEmCurso ??= pedidoDeToken(invalido).finally(() => {
    pedidoEmCurso = null;
  });
  return pedidoEmCurso;
}

// ── Connection state ─────────────────────────────────────────────────────────

export type EstadoConexao = 'ok' | 'fora';
const ouvintes = new Set<(e: EstadoConexao) => void>();
let conexao: EstadoConexao = 'ok';

export function aoMudarConexao(fn: (e: EstadoConexao) => void): () => void {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}
export const estadoConexao = (): EstadoConexao => conexao;
function avisarConexao(e: EstadoConexao): void {
  if (e === conexao) return;
  conexao = e;
  for (const fn of ouvintes) fn(e);
}

// ── Calls ───────────────────────────────────────────────────────────────────

const ehBruto = (b: unknown): boolean =>
  (typeof Blob !== 'undefined' && b instanceof Blob) || b instanceof ArrayBuffer || ArrayBuffer.isView(b) || (typeof FormData !== 'undefined' && b instanceof FormData);

/** One call to the local server. Throws ErroApi only for network failure, abort or a refused token. */
export async function api<T = unknown>(caminho: string, opcoes: OpcoesApi = {}): Promise<RespostaApi<T>> {
  const { method = opcoes.body === undefined ? 'GET' : 'POST', body, headers = {}, signal, binario = false, keepalive = false } = opcoes;
  for (;;) {
    const token = tokenAtual();
    const h: Record<string, string> = { ...headers };
    if (token) h.authorization = `Bearer ${token}`;
    let corpo: BodyInit | undefined;
    if (body !== undefined) {
      if (ehBruto(body)) corpo = body as BodyInit;
      else {
        if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) h['content-type'] = 'application/json';
        corpo = JSON.stringify(body);
      }
    }
    let r: Response;
    try {
      r = await fetch(caminho, { method, headers: h, body: corpo, signal, cache: 'no-store', ...(keepalive ? { keepalive: true } : {}) });
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw new ErroApi('abortado', 'Envio cancelado.');
      avisarConexao('fora');
      throw new ErroApi('rede', MSG_SERVIDOR_FORA);
    }
    avisarConexao('ok');
    if (r.status === 401 && pedidoDeToken) {
      const novo = await solicitarToken(Boolean(token));
      if (!novo) throw new ErroApi('token', MSG_TOKEN_RECUSADO, 401);
      guardarToken(novo.trim());
      continue;
    }
    if (binario && method !== 'HEAD' && !ehTipoTextual(r.headers.get('content-type'))) {
      return { ok: r.ok, status: r.status, body: null, texto: '', headers: r.headers, blob: await r.blob(), nomeArquivo: nomeDoAnexo(r.headers) };
    }
    const texto = method === 'HEAD' ? '' : await r.text();
    let json: T | null = null;
    try {
      json = texto ? (JSON.parse(texto) as T) : null;
    } catch {
      json = null;
    }
    return { ok: r.ok, status: r.status, body: json, texto, headers: r.headers, ...(binario ? { blob: null, nomeArquivo: null } : {}) };
  }
}

/** Message for an error answer (plain Portuguese). */
export const mensagemDoErro = (r: RespostaApi): string => mensagemDeResposta(r.status, r.body);

/** api() that returns the JSON body, or throws ErroApi('http') with a plain message. */
export async function apiJson<T>(caminho: string, opcoes: OpcoesApi = {}): Promise<T> {
  const r = await api<T>(caminho, opcoes);
  if (!r.ok) throw new ErroApi('http', mensagemDoErro(r), r.status, r.body, r.headers);
  return r.body as T;
}

/** Binary answer (PDF, XML, backup): the Blob, or throws ErroApi('http'). */
export async function apiArquivo(caminho: string, opcoes: OpcoesApi = {}): Promise<{ blob: Blob; nome: string | null; tipo: string }> {
  const { method = opcoes.body === undefined ? 'GET' : 'POST', body, headers = {}, signal } = opcoes;
  for (;;) {
    const token = tokenAtual();
    const h: Record<string, string> = { ...headers };
    if (token) h.authorization = `Bearer ${token}`;
    let corpo: BodyInit | undefined;
    if (body !== undefined) {
      if (ehBruto(body)) corpo = body as BodyInit;
      else {
        h['content-type'] ??= 'application/json';
        corpo = JSON.stringify(body);
      }
    }
    let r: Response;
    try {
      r = await fetch(caminho, { method, headers: h, body: corpo, signal, cache: 'no-store' });
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw new ErroApi('abortado', 'Envio cancelado.');
      avisarConexao('fora');
      throw new ErroApi('rede', MSG_SERVIDOR_FORA);
    }
    avisarConexao('ok');
    if (r.status === 401 && pedidoDeToken) {
      const novo = await solicitarToken(Boolean(token));
      if (!novo) throw new ErroApi('token', MSG_TOKEN_RECUSADO, 401);
      guardarToken(novo.trim());
      continue;
    }
    if (!r.ok) {
      const texto = await r.text();
      let json: unknown = null;
      try {
        json = texto ? JSON.parse(texto) : null;
      } catch {
        json = null;
      }
      throw new ErroApi('http', mensagemDeResposta(r.status, json), r.status, json, r.headers);
    }
    return { blob: await r.blob(), nome: nomeDoAnexo(r.headers), tipo: r.headers.get('content-type') ?? '' };
  }
}

// ── 429: wait and resend ────────────────────────────────────────────────────

export const ESPERA_MAX_S = 30; // longest pause honoured from a 429 Retry-After
export const MAX_PAUSAS = 6; // per request

/** Waits `ms`; rejects with ErroApi('abortado') when the signal aborts. */
export function esperar(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ErroApi('abortado', 'Envio cancelado.'));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', parar);
      resolve();
    }, ms);
    function parar() {
      clearTimeout(t);
      reject(new ErroApi('abortado', 'Envio cancelado.'));
    }
    signal?.addEventListener('abort', parar, { once: true });
  });
}

/** Seconds to wait for a 429 answer: Retry-After clamped to 1–30 s (5 s when absent or invalid). */
export const segundosDePausa = (retryAfter: string | null | undefined): number =>
  Math.min(ESPERA_MAX_S, Math.max(1, Number.parseInt(retryAfter ?? '', 10) || 5));

/**
 * api() that waits and resends when the server answers 429 (per-minute limit, busy PDF queue),
 * honouring Retry-After (1–30 s) up to MAX_PAUSAS times. aoEsperar(segundosRestantes) is called
 * every second of the pause (countdown on screen). Port of public/js/comum.js apiComPausa.
 */
export async function apiComPausa<T = unknown>(caminho: string, opcoes: OpcoesApi = {}, aoEsperar: (segundos: number) => void = () => {}): Promise<RespostaApi<T>> {
  for (let pausa = 0; ; pausa++) {
    const r = await api<T>(caminho, opcoes);
    if (r.status !== 429 || pausa >= MAX_PAUSAS) return r;
    const s = segundosDePausa(r.headers.get('retry-after'));
    for (let t = s; t > 0; t--) {
      aoEsperar(t);
      await esperar(1000, opcoes.signal);
    }
  }
}
