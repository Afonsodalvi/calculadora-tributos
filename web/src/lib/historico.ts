// Month summaries shared between screens. The Simples and Regime regular screens keep, inside their
// own saved state (keys 'simples' and 'regular'), a top-level `historico` with one ResumoMes per
// competência they know about. The Meses screen only READS those two states (it never writes them),
// so it can show the year without recalculating anything.
//
//   setDados((d) => ({ ...d, historico: montarHistorico(meses) }));   // in the calculation screen
//   const h = lerHistorico(estadoSalvo.dados);                         // in the Meses screen
//
// Money is exact decimal text ("1234.56"), as everywhere in the UI.

/** 'so-fora': the month has invoices, all of them out of the calculation (another CNPJ, cancelled, MEI…). */
export type SituacaoMes = 'pendente' | 'calculado' | 'desatualizado' | 'so-fora';

export interface ResumoMes {
  competencia: string; // 'AAAA-MM'
  situacao: SituacaoMes;
  notas: number; // notes counted in the month (included in the calculation)
  /** invoices of the month left out of the calculation (situacao 'so-fora') */
  foraDoCalculo?: number;
  receita: string; // sum of the included notes
  /** Amount due in the month: the DAS (Simples) or CBS + IBS + IS (regime regular). null while pending. */
  total: string | null;
  /** Plain-language reason when situacao is 'pendente' ("Falta o RBT12"). */
  pendencia?: string | null;
  /** CBS/IBS of the reform for the month (Simples: the official simulation; regular: the split of total). */
  reforma?: { cbs: string; ibs: string; total: string } | null;
  /** DAS due date 'AAAA-MM-DD' (Simples only). */
  vencimento?: string | null;
  /** ISO timestamp of the calculation that produced `total`. */
  calculadoEm?: string | null;
}

export interface Historico {
  atualizadoEm: string; // ISO timestamp
  meses: ResumoMes[]; // sorted by competência
}

const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;

export function montarHistorico(meses: ResumoMes[], agora: Date = new Date()): Historico {
  return { atualizadoEm: agora.toISOString(), meses: [...meses].sort((a, b) => a.competencia.localeCompare(b.competencia)) };
}

/** Reads `historico` from a saved state of 'simples' or 'regular'; null when missing or malformed. */
export function lerHistorico(estado: unknown): Historico | null {
  const h = (estado as { historico?: unknown } | null)?.historico as Partial<Historico> | undefined;
  if (!h || !Array.isArray(h.meses)) return null;
  const meses = h.meses.filter((m): m is ResumoMes =>
    !!m && typeof m === 'object' && typeof (m as ResumoMes).competencia === 'string' && COMPETENCIA.test((m as ResumoMes).competencia));
  return { atualizadoEm: typeof h.atualizadoEm === 'string' ? h.atualizadoEm : '', meses };
}
