// Client rules of the Simples Nacional screen, ported from public/js/simples.js (same behaviour),
// plus the request slimming (only the fields /api/simples/calcular reads).
import { lerDecimal } from '../decimal';
import type { DadosMesEmpresa, EventoCancelamento, NotaSimples, Tributo } from '../tipos';
import { MOTIVO_CANCELADA } from './notas';

/** Names of the tributes inside the DAS, as shown to people. */
export const TRIBUTOS: Record<Tributo, string> = {
  IRPJ: 'IRPJ',
  CSLL: 'CSLL',
  COFINS: 'Cofins',
  PIS: 'PIS/Pasep',
  CPP: 'INSS patronal (CPP)',
  ICMS: 'ICMS',
  IPI: 'IPI',
  ISS: 'ISS',
  CBS: 'CBS',
  IBS: 'IBS',
};

/** State the Simples upload callback works on (old in-memory shape). */
export interface EstadoLeituraSimples<N extends { id: string; chave?: string | null; ignorar?: string | null }> {
  notas: N[];
  /** access keys of the cancellation events read so far (kept for invoices sent later) */
  canceladas: Set<string>;
}

/**
 * Uploader callback (pure, mutates `estado` like the old one): adds the new invoices (repeat =
 * same id), remembers the cancellation events and marks every loaded invoice with a cancelled
 * key, also invoices sent after their event. Port of simples.js receberLeitura.
 */
export function receberLeitura<N extends { id: string; chave?: string | null; ignorar?: string | null }>(
  estado: EstadoLeituraSimples<N>,
  notas: N[],
  eventos: (EventoCancelamento | null | undefined)[] = [],
): { lidas: number; repetidas: number; canceladas: number } {
  let lidas = 0;
  let repetidas = 0;
  let canceladas = 0;
  for (const ev of eventos) if (ev?.tipo === 'cancelamento' && ev.chave) estado.canceladas.add(ev.chave);
  for (const n of notas) {
    if (estado.notas.some((x) => x.id === n.id)) {
      repetidas++;
      continue;
    }
    estado.notas.push(n);
    lidas++;
  }
  for (const n of estado.notas) {
    if (n.chave && estado.canceladas.has(n.chave) && n.ignorar !== MOTIVO_CANCELADA) {
      n.ignorar = MOTIVO_CANCELADA;
      canceladas++;
    }
  }
  return { lidas, repetidas, canceladas };
}

/**
 * Immutable version for React state (serializable: canceladas as a list). Returns a new state;
 * changed notes are copies.
 */
export function receberLeituraImutavel<N extends { id: string; chave?: string | null; ignorar?: string | null }>(
  estado: { notas: N[]; canceladas: string[] },
  notas: N[],
  eventos: (EventoCancelamento | null | undefined)[] = [],
): { estado: { notas: N[]; canceladas: string[] }; lidas: number; repetidas: number; canceladas: number } {
  const trabalho: EstadoLeituraSimples<N> = { notas: estado.notas.map((n) => ({ ...n })), canceladas: new Set(estado.canceladas) };
  const r = receberLeitura(trabalho, notas.map((n) => ({ ...n })), eventos);
  return { estado: { notas: trabalho.notas, canceladas: [...trabalho.canceladas] }, ...r };
}

/** Order of the invoice table: month, then number (numeric, pt-BR). */
export function ordenarNotasSimples<N extends { competencia?: string | null; numero?: string | null }>(notas: N[]): N[] {
  return [...notas].sort((a, b) => (a.competencia ?? '').localeCompare(b.competencia ?? '') || String(a.numero ?? '').localeCompare(String(b.numero ?? ''), 'pt-BR', { numeric: true }));
}

/** ISS situation of an NFS-e in one short phrase (null when the invoice says nothing). */
export function issTexto(n: { tribISSQN?: string | null; tpRetISSQN?: string | null; regApTribSN?: string | null }): string | null {
  if (n.tribISSQN === '2') return 'ISS: imunidade';
  if (n.tribISSQN === '3') return 'ISS: exportação';
  if (n.tribISSQN === '4') return 'ISS: não incidência';
  if (n.tpRetISSQN === '2' || n.tpRetISSQN === '3') return 'ISS retido';
  if (n.regApTribSN === '2' || n.regApTribSN === '3') return 'ISS fora do Simples';
  return n.tpRetISSQN === '1' ? 'ISS não retido' : null;
}

/** RBT12 above this asks whether the year's revenue passed the sublimit (ICMS/ISS/IBS out of the DAS). */
export const SUBLIMITE = '3600000';
/** Activity whose Anexo depends on the Fator "r" (payroll ÷ revenue). */
export const ATIVIDADE_FATOR_R = 'servicos-fator-r';

const vezes = (v: string, k: bigint): { n: bigint; escala: number } => {
  const x = lerDecimal(v);
  return { n: x.n * k, escala: x.escala };
};
const maiorOuIgual = (a: { n: bigint; escala: number }, b: { n: bigint; escala: number }): boolean => {
  const e = Math.max(a.escala, b.escala);
  return a.n * 10n ** BigInt(e - a.escala) >= b.n * 10n ** BigInt(e - b.escala);
};

/**
 * Fator "r" shown while typing (folha12 ÷ rbt12): with 28% or more the Fator "r" services go to
 * Anexo III, below to Anexo V. Without revenue: 28% with payroll, 1% without (Res. CGSN 140
 * art. 26 §§6-7). `percentual` is exact and truncated to 2 places, never rounded up to 28 (27,996%
 * shows as 27,99%), so the number and the Anexo always agree. null while one value is missing.
 */
export function fatorR(folha12: string | null | undefined, rbt12: string | null | undefined): { percentual: string; anexo: 'III' | 'V' } | null {
  if (folha12 == null || folha12 === '' || rbt12 == null || rbt12 === '') return null;
  const f = lerDecimal(folha12);
  const b = lerDecimal(rbt12);
  const folhaPositiva = f.n > 0n;
  const rbtZero = b.n === 0n;
  const anexoIII = rbtZero ? folhaPositiva : folhaPositiva && maiorOuIgual(vezes(folha12, 100n), vezes(rbt12, 28n));
  if (rbtZero || !folhaPositiva) return { percentual: rbtZero && folhaPositiva ? '28.00' : '1.00', anexo: anexoIII ? 'III' : 'V' };
  const e = Math.max(f.escala, b.escala);
  const fN = f.n * 10n ** BigInt(e - f.escala);
  const bN = b.n * 10n ** BigInt(e - b.escala);
  // both positive: BigInt division truncates (percent × 100)
  const q = (fN * 100n * 100n) / bN;
  return { percentual: `${q / 100n}.${String(q % 100n).padStart(2, '0')}`, anexo: anexoIII ? 'III' : 'V' };
}

/** RBT12 above R$ 3.6 million (the sublimit question applies). */
export function acimaDoSublimite(rbt12: string | null | undefined): boolean {
  if (!rbt12) return false;
  try {
    return !maiorOuIgual(vezes(SUBLIMITE, 1n), vezes(rbt12, 1n));
  } catch {
    return false;
  }
}

/** Fields of a note that /api/simples/calcular reads (src/simples/calculo.js, src/notas/notas.js). */
export const CAMPOS_NOTA_SIMPLES = [
  'id', 'tipo', 'numero', 'competencia', 'valor', 'atividade', 'ignorar', 'incluirMesmoAssim', 'opSimpNac', 'crt',
  'issRetido', 'issForaDoSimples', 'issNaoIncide', 'tribISSQN', 'tpRetISSQN', 'tpBM', 'regApTribSN', 'regApIBSCBSSN',
  'exportacao', 'icmsSt', 'dataEmissao', 'substitui', 'chave', 'cClassTrib', 'nbs',
] as const;
export const CAMPOS_ITEM_SIMPLES = ['numero', 'valor', 'icmsSt', 'exportacao', 'cClassTrib', 'ncm'] as const;

const escolher = <T extends object>(o: T, campos: readonly string[]): Partial<T> =>
  Object.fromEntries(campos.filter((k) => (o as Record<string, unknown>)[k] != null).map((k) => [k, (o as Record<string, unknown>)[k]])) as Partial<T>;

/**
 * Only what the calculation reads (keeps requests small: ~1.1k invoices used to pass 2 MB).
 * `motivo` = the screen's exclusion reason (regras/notas.ts motivosExclusaoSimples): it is sent as
 * `ignorar`, and a note the screen kept goes with incluirMesmoAssim = true, so the server's own
 * "outro CNPJ" rule (most frequent issuer of the request) cannot contradict the screen.
 */
export function enxugarNotaSimples(n: NotaSimples, motivo?: string | null): Record<string, unknown> {
  const base: Record<string, unknown> = escolher(n, CAMPOS_NOTA_SIMPLES);
  if ('prestador' in n && n.prestador?.doc) base.prestador = { doc: n.prestador.doc };
  if ('itens' in n && Array.isArray(n.itens)) base.itens = n.itens.map((it) => escolher(it, CAMPOS_ITEM_SIMPLES));
  if (motivo !== undefined) {
    base.ignorar = motivo;
    base.incluirMesmoAssim = motivo == null;
  }
  return base;
}

/** Empty company data of a month. */
export const dadosMesVazio = (): DadosMesEmpresa => ({ rbt12: '', folha12: '' });
