// Client rules over the invoices read (both regimes), ported from public/js/regular.js and
// public/js/simples.js with the same behaviour:
//  - the same invoice in several files counts once (id, access key, or issuer + number when one of
//    the two files has no key);
//  - a cancellation event cancels the invoice with the same key, also one that arrives later;
//  - invoices of another company (CNPJ root) and replaced invoices stay out, with the reason;
//    "Incluir mesmo assim" (incluirMesmoAssim) keeps an invoice of another CNPJ in.
// New: when the empresa has a registered CNPJ/CPF, it decides which issuer is "the company";
// without it, the most frequent CNPJ root among the invoices does (old rule).
import type { EventoCancelamento, IdentidadeNota, NotaLida, OperacaoRegular } from '../tipos';

export const MOTIVO_CANCELADA = 'cancelada (evento de cancelamento enviado)';
export const MOTIVO_SUBSTITUIDA = 'substituída por outra nota enviada';
export const motivoOutroCnpj = (doc: string): string => `emitida por outro CNPJ/CPF (${doc}), não é receita da empresa`;
export const ehMotivoOutroCnpj = (motivo: string | null | undefined): boolean => Boolean(motivo?.startsWith('emitida por outro CNPJ/CPF'));

/**
 * Digits, and letters too: the alphanumeric CNPJ (issued from July 2026) is part of CNPJs and
 * access keys. Upper case, punctuation out; empty → null.
 */
export const soDigitos = (v: unknown): string | null => (v == null ? null : String(v).toUpperCase().replace(/[^0-9A-Z]/g, '') || null);

/** A company is its CNPJ root (8 chars): head office and branches are one taxpayer. CPF stays whole. */
export const raizDoc = (d: string | null | undefined): string | null | undefined => (d?.length === 14 ? d.slice(0, 8) : d);

/** Keys of one invoice: id, access key, and issuer + type + number + series + issue date. */
export function identidade(n: Partial<NotaLida>): IdentidadeNota {
  const chave = soDigitos(n.chave);
  const doc = soDigitos(n.prestador?.doc);
  const emissao = doc && n.numero ? [doc, n.tipo ?? '', String(n.numero), n.serie ?? '', n.dataEmissao ?? n.competencia ?? ''].join('|') : null;
  return { id: n.id ?? chave ?? null, chave, emissao };
}

interface Vistas {
  ids: Set<string>;
  chaves: Set<string>;
  emissoes: Set<string>;
  emissoesSemChave: Set<string>;
}

function guardar(v: Vistas, idn: IdentidadeNota): void {
  if (idn.id) v.ids.add(idn.id);
  if (idn.chave) v.chaves.add(idn.chave);
  if (idn.emissao) {
    v.emissoes.add(idn.emissao);
    if (!idn.chave) v.emissoesSemChave.add(idn.emissao);
  }
}

/** Issuer + number only identifies the invoice when one of the two files has no access key. */
const repetida = (v: Vistas, idn: IdentidadeNota): boolean =>
  Boolean((idn.id && v.ids.has(idn.id)) || (idn.chave && v.chaves.has(idn.chave)) || (idn.emissao && (idn.chave ? v.emissoesSemChave : v.emissoes).has(idn.emissao)));

/**
 * Splits a batch into new invoices and repeats (inside the batch or of an identity already known,
 * including invoices still being prepared). Port of regular.js separarRepetidas.
 */
export function separarRepetidas<N extends Partial<NotaLida>>(notas: N[], conhecidas: Iterable<IdentidadeNota>): { novas: { nota: N; idn: IdentidadeNota }[]; repetidas: number } {
  const v: Vistas = { ids: new Set(), chaves: new Set(), emissoes: new Set(), emissoesSemChave: new Set() };
  for (const idn of conhecidas) guardar(v, idn);
  const novas: { nota: N; idn: IdentidadeNota }[] = [];
  let repetidas = 0;
  for (const n of notas) {
    const idn = identidade(n);
    if (repetida(v, idn)) {
      repetidas++;
      continue;
    }
    guardar(v, idn);
    novas.push({ nota: n, idn });
  }
  return { novas, repetidas };
}

/** Access keys of the cancellation events (normalized with soDigitos). */
export function chavesCanceladas(eventos: (EventoCancelamento | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const e of eventos) {
    const c = e?.tipo === 'cancelamento' ? soDigitos(e.chave) : null;
    if (c) out.push(c);
  }
  return out;
}

/** Root of the company: the registered CNPJ/CPF when there is one, else the most frequent issuer root. */
export function raizDaEmpresa(docsEmitentes: (string | null | undefined)[], cnpjEmpresa?: string | null): string | null {
  const registrado = soDigitos(cnpjEmpresa);
  if (registrado) return raizDoc(registrado) ?? null;
  const conta = new Map<string, number>();
  for (const d of docsEmitentes) {
    const r = raizDoc(d);
    if (r) conta.set(r, (conta.get(r) ?? 0) + 1);
  }
  return [...conta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Regime regular: marks `ignorar` on every loaded operation (typed ones untouched), recomputed
 * after each change, in this order: reason given when the file was read → cancelled by an event →
 * another CNPJ (respects incluirMesmoAssim) → replaced by another invoice sent.
 * Mutates the operations, like regular.js marcarExclusoes.
 */
export function marcarExclusoes(operacoes: Partial<OperacaoRegular>[], canceladas: Set<string> | string[], cnpjEmpresa?: string | null): void {
  const canc = canceladas instanceof Set ? canceladas : new Set(canceladas);
  const notas = operacoes.filter((o) => o.tipo !== 'Digitado');
  for (const o of notas) o.ignorar = o.ignorarNota ?? null; // reason given when the file was read
  for (const o of notas) if (!o.ignorar && o.chave && canc.has(o.chave)) o.ignorar = MOTIVO_CANCELADA;
  const empresa = raizDaEmpresa(notas.map((o) => o.emitenteDoc), cnpjEmpresa);
  for (const o of notas) {
    if (empresa && o.emitenteDoc && raizDoc(o.emitenteDoc) !== empresa && !o.ignorar && !o.incluirMesmoAssim) o.ignorar = motivoOutroCnpj(o.emitenteDoc);
  }
  const substituidas = new Set(notas.map((o) => o.substitui).filter(Boolean));
  for (const o of notas) if (o.chave && substituidas.has(o.chave) && !o.ignorar) o.ignorar = MOTIVO_SUBSTITUIDA;
}

/** What marcarExclusoes needs from a Simples invoice. */
interface NotaParaExclusao {
  tipo?: string;
  chave?: string | null;
  prestador?: { doc?: string | null } | null;
  substitui?: string | null;
  /** reason given when the file was read (POST /api/notas `ignorar`) */
  ignorarLeitura?: string | null;
  ignorar?: string | null;
  incluirMesmoAssim?: boolean;
}

/**
 * Simples Nacional: the same rules as the regime regular, so the table shows each exclusion
 * (with "Incluir mesmo assim") before calculating, instead of only the server deciding later.
 * Returns the reason per note (same order), null = in the calculation. Typed values never leave.
 * Keep the reason the file came with in `ignorarLeitura` (the reading's `ignorar`).
 */
export function motivosExclusaoSimples(notas: NotaParaExclusao[], canceladas: Set<string> | string[], cnpjEmpresa?: string | null): (string | null)[] {
  const ops = notas.map((n) => ({
    tipo: n.tipo === 'manual' ? ('Digitado' as const) : ('NFS-e' as const),
    chave: soDigitos(n.chave),
    emitenteDoc: soDigitos(n.prestador?.doc),
    substitui: soDigitos(n.substitui),
    ignorarNota: n.ignorarLeitura ?? null,
    incluirMesmoAssim: n.incluirMesmoAssim,
    ignorar: null as string | null | undefined,
  }));
  marcarExclusoes(ops, canceladas, cnpjEmpresa);
  return ops.map((o) => o.ignorar ?? null);
}
