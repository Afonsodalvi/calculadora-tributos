// Requests under the server's limits. /api/regime-regular/preparar and /calcular accept 500 notes
// or operations, 5,000 items and 2 MB of JSON; /api/simples/calcular 2,000 notes and 10,000 items
// (2 MB). Port of public/js/regular.js lotes / juntarCalculos.
import { somarDecimais } from '../decimal';
import type { CalcularRegularResposta, ResumoMesRegular, SimplesCalcularResposta } from '../tipos';

export const LOTE_BYTES = 1.5 * 1024 * 1024; // the routes accept 2 MB of JSON
export const LOTE_ITENS = 5000;
export const LOTE_NOTAS = 500;

const tamanhoJson = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).length;

/**
 * Chunks of `lista` under the JSON, note and item limits. `corpo(x)` is what goes in the request
 * for each element (default x.nota); an element with `itens` counts its items, else 1.
 */
export function lotes<T>(lista: T[], corpo: (x: T) => unknown = (x) => (x as { nota: unknown }).nota, limites = { notas: LOTE_NOTAS, bytes: LOTE_BYTES, itens: LOTE_ITENS }): T[][] {
  const out: T[][] = [];
  let atual: T[] = [];
  let bytes = 0;
  let itens = 0;
  for (const x of lista) {
    const c = corpo(x) as { itens?: unknown };
    const b = tamanhoJson(c);
    const i = Array.isArray(c?.itens) ? c.itens.length : 1;
    if (atual.length && (atual.length >= limites.notas || bytes + b > limites.bytes || itens + i > limites.itens)) {
      out.push(atual);
      atual = [];
      bytes = 0;
      itens = 0;
    }
    atual.push(x);
    bytes += b;
    itens += i;
  }
  if (atual.length) out.push(atual);
  return out;
}

const CAMPOS_VALOR = ['vBC', 'vCBS', 'vIBSUF', 'vIBSMun', 'vIBS', 'vIS', 'total'] as const;
const CAMPOS_CONTAGEM = ['notas', 'notasNaoCalculadas', 'itensNaoCalculados'] as const;

/** Joins the answers of /regime-regular/calcular sent in chunks: results in order, month summaries added up exactly. */
export function juntarCalculos(partes: CalcularRegularResposta[]): CalcularRegularResposta {
  const meses = new Map<string, ResumoMesRegular>();
  for (const p of partes) {
    for (const m of p.resumo) {
      const t = meses.get(m.mes);
      if (!t) {
        meses.set(m.mes, { ...m });
        continue;
      }
      for (const k of CAMPOS_VALOR) t[k] = somarDecimais(t[k], m[k]);
      for (const k of CAMPOS_CONTAGEM) t[k] += m[k];
    }
  }
  return {
    resultados: partes.flatMap((p) => p.resultados),
    resumo: [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
    naoCalculadasSemMes: partes.reduce((s, p) => s + (p.naoCalculadasSemMes ?? 0), 0),
  };
}

// ── Simples Nacional ────────────────────────────────────────────────────────

export const LIMITE_NOTAS_SIMPLES = 2000;
export const LIMITE_ITENS_SIMPLES = 10000;

/**
 * Requests for /api/simples/calcular. Each month (competência) is independent but must go whole
 * in one request (its DAS adds every note of the month), so whole months are packed together
 * under the limits. A month that alone passes a limit is returned in `mesesGrandes` (and still
 * sent alone: the server answers 400 with the reason). Notes without a month go with the first
 * request (the server lists them in `erros`).
 */
export function lotesSimples<N extends { competencia?: string | null; itens?: unknown[] }>(notas: N[], limites = { notas: LIMITE_NOTAS_SIMPLES, bytes: LOTE_BYTES, itens: LIMITE_ITENS_SIMPLES }): { lotes: N[][]; mesesGrandes: string[] } {
  const porMes = new Map<string, N[]>();
  for (const n of notas) {
    const k = n.competencia ?? '';
    const lista = porMes.get(k) ?? [];
    lista.push(n);
    porMes.set(k, lista);
  }
  const grupos = [...porMes.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const out: N[][] = [];
  const mesesGrandes: string[] = [];
  let atual: N[] = [];
  let bytes = 0;
  let itens = 0;
  for (const [mes, lista] of grupos) {
    const b = tamanhoJson(lista);
    const i = lista.reduce((s, n) => s + (Array.isArray(n.itens) ? n.itens.length : 0), 0);
    if (mes && (lista.length > limites.notas || b > limites.bytes || i > limites.itens)) mesesGrandes.push(mes);
    if (atual.length && (atual.length + lista.length > limites.notas || bytes + b > limites.bytes || itens + i > limites.itens)) {
      out.push(atual);
      atual = [];
      bytes = 0;
      itens = 0;
    }
    atual.push(...lista);
    bytes += b;
    itens += i;
  }
  if (atual.length) out.push(atual);
  return { lotes: out, mesesGrandes };
}

/** Joins the answers of /api/simples/calcular sent in chunks (months never repeat across chunks). */
export function juntarSimples(partes: SimplesCalcularResposta[]): SimplesCalcularResposta {
  return {
    meses: partes.flatMap((p) => p.meses).sort((a, b) => a.competencia.localeCompare(b.competencia)),
    erros: partes.flatMap((p) => p.erros ?? []),
  };
}
