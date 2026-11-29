// Pure rules of the Meses screen: the rows of a year built from the month summaries that the
// Simples and Regime regular screens keep in their saved states (lib/historico.ts), the
// differences (previous month, reform simulation), the year totals and the CSV rows.
// Money stays exact decimal text; a value that is not a valid decimal counts as missing.
import { somarMeses, vencimentoDas } from '../../lib/datas';
import { compararDecimais, ehDecimal, somarDecimais, somarLista } from '../../lib/decimal';
import { NOMES_REGIME } from '../../lib/empresas';
import type { Historico, ResumoMes, SituacaoMes } from '../../lib/historico';
import type { ColunaCsv } from '../../lib/csv';
import { dataHoraBR, mesNumerico } from '../../lib/formato';
import type { Regime } from '../../lib/tipos';

export type SituacaoLinha = 'sem-notas' | SituacaoMes;

/** First month under the reform rules for the Simples (before it, the reform is a simulation). */
export const INICIO_REFORMA = '2027-01';

export interface ReformaMes {
  cbs: string | null;
  ibs: string | null;
  total: string | null;
}

export interface LinhaMes {
  competencia: string;
  situacao: SituacaoLinha;
  /** plain reason when pending ("Falta o RBT12"), or a caveat of an out-of-date or calculated month */
  pendencia: string | null;
  notas: number;
  /** invoices of the month out of the calculation (situacao 'so-fora') */
  foraDoCalculo: number;
  receita: string | null;
  /** amount due (DAS, or CBS + IBS + IS); null while pending or without notes */
  total: string | null;
  /** DAS due date (Simples only) */
  vencimento: string | null;
  /** the due date moved from day 20 to the next business day */
  vencimentoAdiado: boolean;
  /** amount due in the previous month (same regime) */
  totalAnterior: string | null;
  diferencaMesAnterior: string | null;
  reforma: ReformaMes | null;
  /** Simples before 2027: DAS with the 2027 rules − DAS of the month */
  diferencaReforma: string | null;
  /** the month already follows the reform rules (2027 on) */
  reformaEmVigor: boolean;
  calculadoEm: string | null;
}

export interface TotaisAno {
  meses: number;
  semNotas: number;
  calculados: number;
  desatualizados: number;
  pendentes: number;
  /** months whose invoices are all out of the calculation */
  soFora: number;
  notas: number;
  /** invoices out of the calculation in those months */
  notasFora: number;
  receita: string;
  /** sum of the amounts due that exist (calculated and out-of-date months) */
  total: string;
  reforma: string | null;
  reformaCbs: string | null;
  reformaIbs: string | null;
  diferencaReforma: string | null;
}

// ── decimals ─────────────────────────────────────────────────────────────────

/** Valid decimal as text, else null (data read from storage is never trusted blindly). */
export function decimalOuNulo(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  if (v === '' || !ehDecimal(v)) return null;
  return String(v);
}

/** -x (exact). */
export function negar(v: string): string {
  const s = v.replace(/^\+/, '');
  return s.startsWith('-') ? s.slice(1) : `-${s}`;
}

/** a − b (exact). */
export const subtrair = (a: string, b: string): string => somarDecimais(a, negar(b));

/** -1, 0 or 1 against zero. */
export const sinal = (v: string): -1 | 0 | 1 => compararDecimais(v, '0');

// ── month summaries ──────────────────────────────────────────────────────────

const SITUACOES: readonly SituacaoMes[] = ['pendente', 'calculado', 'desatualizado', 'so-fora'];
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Summaries by competência (the last one wins when a competência repeats). */
export function porCompetencia(h: Historico | null | undefined): Map<string, ResumoMes> {
  const mapa = new Map<string, ResumoMes>();
  for (const m of h?.meses ?? []) mapa.set(m.competencia, m);
  return mapa;
}

/** Situação and amount due of a summary, made consistent (a "calculated" month needs a total). */
function situacaoDe(r: ResumoMes): { situacao: SituacaoMes; total: string | null; pendencia: string | null } {
  const total = decimalOuNulo(r.total);
  const pendencia = typeof r.pendencia === 'string' && r.pendencia.trim() ? r.pendencia.trim() : null;
  const s = SITUACOES.includes(r.situacao) ? r.situacao : total ? 'calculado' : 'pendente';
  // every invoice out of the calculation: nothing to calculate, nothing pending
  if (s === 'so-fora') return { situacao: 'so-fora', total: null, pendencia: null };
  if (s === 'pendente') return { situacao: 'pendente', total: null, pendencia: pendencia ?? 'Falta completar os dados do mês.' };
  if (!total) return { situacao: 'pendente', total: null, pendencia: pendencia ?? 'O resultado salvo está incompleto: abra o mês e calcule de novo.' };
  // a calculated month may carry a caveat ("Total incompleto: 1 nota não calculada.")
  return { situacao: s, total, pendencia };
}

/**
 * The reform amount of a Simples month is the whole DAS with the 2027 rules (old screen: "DAS com
 * as regras de 2027", "CBS dentro do DAS", "IBS dentro do DAS"). When the saved total is only
 * CBS + IBS, it is not a DAS and comparing it with the DAS of the month would be wrong.
 */
export function reformaEhDas(reforma: ReformaMes, totalMes: string): boolean {
  if (!reforma.total) return false;
  if (reforma.cbs && reforma.ibs && compararDecimais(somarDecimais(reforma.cbs, reforma.ibs), reforma.total) === 0 && compararDecimais(totalMes, reforma.total) !== 0) return false;
  return true;
}

function reformaDe(r: ResumoMes): ReformaMes | null {
  const x = r.reforma;
  if (!x || typeof x !== 'object') return null;
  const reforma = { cbs: decimalOuNulo(x.cbs), ibs: decimalOuNulo(x.ibs), total: decimalOuNulo(x.total) };
  return reforma.cbs || reforma.ibs || reforma.total ? reforma : null;
}

/** Months of `ano` to show: the past ones, and later ones only when they have data. */
export function mesesDoAno(ano: number, comDados: Iterable<string>, mesAtual: string): string[] {
  const doAno = [...comDados].filter((c) => c.startsWith(`${ano}-`)).sort();
  const ultimoComDados = doAno[doAno.length - 1] ?? '';
  return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`).filter((c) => c <= mesAtual || c <= ultimoComDados);
}

function linhaVazia(competencia: string): LinhaMes {
  return {
    competencia,
    situacao: 'sem-notas',
    pendencia: null,
    notas: 0,
    foraDoCalculo: 0,
    receita: null,
    total: null,
    vencimento: null,
    vencimentoAdiado: false,
    totalAnterior: null,
    diferencaMesAnterior: null,
    reforma: null,
    diferencaReforma: null,
    reformaEmVigor: competencia >= INICIO_REFORMA,
    calculadoEm: null,
  };
}

/** One row per month of `ano` for one regime. */
export function linhasDoAno(h: Historico | null | undefined, ano: number, regime: Regime, mesAtual: string): LinhaMes[] {
  const mapa = porCompetencia(h);
  return mesesDoAno(ano, mapa.keys(), mesAtual).map((c) => {
    const r = mapa.get(c);
    if (!r) return linhaVazia(c);
    const { situacao, total, pendencia } = situacaoDe(r);
    const anterior = mapa.get(somarMeses(c, -1));
    const totalAnterior = anterior ? situacaoDe(anterior).total : null;
    const reformaEmVigor = c >= INICIO_REFORMA;
    let reforma = total ? reformaDe(r) : null;
    // Simples: a reform total that is only CBS + IBS is not shown as "DAS com as regras de 2027"
    if (regime === 'simples' && reforma?.total && total && !reformaEhDas(reforma, total)) {
      reforma = reforma.cbs || reforma.ibs ? { ...reforma, total: null } : null;
    }
    let vencimento: string | null = null;
    let vencimentoAdiado = false;
    if (regime === 'simples' && total) {
      const calculado = vencimentoDas(c);
      vencimento = typeof r.vencimento === 'string' && DATA.test(r.vencimento) ? r.vencimento : calculado.data;
      vencimentoAdiado = vencimento !== calculado.original;
    }
    return {
      competencia: c,
      situacao,
      pendencia,
      notas: Number.isSafeInteger(r.notas) && r.notas > 0 ? r.notas : 0,
      foraDoCalculo: situacao === 'so-fora' && Number.isSafeInteger(r.foraDoCalculo) && (r.foraDoCalculo ?? 0) > 0 ? (r.foraDoCalculo as number) : 0,
      receita: decimalOuNulo(r.receita),
      total,
      vencimento,
      vencimentoAdiado,
      totalAnterior,
      diferencaMesAnterior: total && totalAnterior ? subtrair(total, totalAnterior) : null,
      reforma,
      diferencaReforma: regime === 'simples' && !reformaEmVigor && total && reforma?.total && reformaEhDas(reforma, total) ? subtrair(reforma.total, total) : null,
      reformaEmVigor,
      calculadoEm: typeof r.calculadoEm === 'string' && r.calculadoEm ? r.calculadoEm : null,
    };
  });
}

export function totaisDoAno(linhas: LinhaMes[]): TotaisAno {
  const conta = (s: SituacaoLinha) => linhas.filter((l) => l.situacao === s).length;
  const presentes = (vs: (string | null | undefined)[]) => vs.filter((v): v is string => v != null);
  const somaOuNulo = (vs: (string | null | undefined)[]) => (presentes(vs).length ? somarLista(presentes(vs)) : null);
  const reformas = presentes(linhas.map((l) => l.reforma?.total));
  const diferencas = presentes(linhas.map((l) => l.diferencaReforma));
  return {
    meses: linhas.length,
    semNotas: conta('sem-notas'),
    calculados: conta('calculado'),
    desatualizados: conta('desatualizado'),
    pendentes: conta('pendente'),
    soFora: conta('so-fora'),
    notas: linhas.reduce((s, l) => s + l.notas, 0),
    notasFora: linhas.reduce((s, l) => s + l.foraDoCalculo, 0),
    receita: somarLista(linhas.map((l) => l.receita)),
    total: somarLista(linhas.map((l) => l.total)),
    reforma: reformas.length ? somarLista(reformas) : null,
    reformaCbs: somaOuNulo(linhas.map((l) => l.reforma?.cbs)),
    reformaIbs: somaOuNulo(linhas.map((l) => l.reforma?.ibs)),
    diferencaReforma: diferencas.length ? somarLista(diferencas) : null,
  };
}

/** Years with data in any of the histories, plus the current year, newest first. */
export function anosDisponiveis(historicos: (Historico | null | undefined)[], mesAtual: string): number[] {
  const anos = new Set<number>([Number(mesAtual.slice(0, 4))]);
  for (const h of historicos) for (const m of h?.meses ?? []) anos.add(Number(m.competencia.slice(0, 4)));
  return [...anos].sort((a, b) => b - a);
}

/**
 * Year shown first: the one asked in the address when it is available; else the current year when it
 * has data; else the most recent year with data (early January: last year); else the current year.
 */
export function anoInicial(pedido: string | null | undefined, historicos: (Historico | null | undefined)[], mesAtual: string): number {
  const atual = Number(mesAtual.slice(0, 4));
  const disponiveis = anosDisponiveis(historicos, mesAtual);
  const n = Number(pedido);
  if (pedido && Number.isInteger(n) && disponiveis.includes(n)) return n;
  const comDados = new Set<number>();
  for (const h of historicos) for (const m of h?.meses ?? []) comDados.add(Number(m.competencia.slice(0, 4)));
  if (comDados.has(atual)) return atual;
  const passados = [...comDados].filter((a) => a < atual).sort((a, b) => b - a);
  return passados[0] ?? atual;
}

/**
 * Regimes shown: the company's own first, then any other one that has saved months (in `ano`, when
 * given: a year without them would only show twelve empty rows of a regime the company does not use).
 */
export function regimesVisiveis(regimeEmpresa: Regime, historicos: Record<Regime, Historico | null>, ano?: number): Regime[] {
  const lista: Regime[] = [regimeEmpresa];
  for (const r of ['simples', 'regular'] as const) {
    if (r === regimeEmpresa) continue;
    const meses = historicos[r]?.meses ?? [];
    if (ano === undefined ? meses.length > 0 : meses.some((m) => m.competencia.startsWith(`${ano}-`))) lista.push(r);
  }
  return lista;
}

// ── texts ────────────────────────────────────────────────────────────────────

export const ROTULO_SITUACAO: Record<SituacaoLinha, string> = {
  'sem-notas': 'Sem notas',
  'so-fora': 'Só notas fora do cálculo',
  pendente: 'Pendente',
  calculado: 'Calculado',
  desatualizado: 'Desatualizado: recalcule',
};

/** Months that need the person: pending, out-of-date, and calculated ones with a caveat. */
export function mesesParaResolver(linhas: LinhaMes[]): LinhaMes[] {
  return linhas.filter((l) => l.situacao === 'pendente' || l.situacao === 'desatualizado' || (l.situacao === 'calculado' && l.pendencia));
}

/** What to do about a month of mesesParaResolver. */
export function motivoParaResolver(l: LinhaMes): string {
  if (l.pendencia) return l.pendencia;
  return l.situacao === 'desatualizado' ? 'Os dados mudaram depois do cálculo: abra o mês e calcule de novo.' : 'Falta completar os dados do mês.';
}

// ── CSV ──────────────────────────────────────────────────────────────────────

export interface LinhaCsv {
  regime: string;
  mes: string;
  situacao: string;
  pendencia: string | null;
  notas: number | null;
  receita: string | null;
  total: string | null;
  vencimento: string | null;
  diferencaMesAnterior: string | null;
  reformaCbs: string | null;
  reformaIbs: string | null;
  reformaTotal: string | null;
  diferencaReforma: string | null;
  calculadoEm: string | null;
}

export const COLUNAS_CSV: ColunaCsv<LinhaCsv>[] = [
  { titulo: 'Regime', valor: (l) => l.regime },
  { titulo: 'Mês', valor: (l) => l.mes },
  { titulo: 'Situação', valor: (l) => l.situacao },
  { titulo: 'Motivo da pendência', valor: (l) => l.pendencia },
  { titulo: 'Notas', valor: (l) => l.notas, tipo: 'inteiro' },
  { titulo: 'Receita', valor: (l) => l.receita, tipo: 'decimal', casas: 2 },
  { titulo: 'Valor devido', valor: (l) => l.total, tipo: 'decimal', casas: 2 },
  { titulo: 'Vencimento do DAS', valor: (l) => l.vencimento, tipo: 'data' },
  { titulo: 'Diferença com o mês anterior', valor: (l) => l.diferencaMesAnterior, tipo: 'decimal', casas: 2 },
  { titulo: 'Reforma: CBS', valor: (l) => l.reformaCbs, tipo: 'decimal', casas: 2 },
  { titulo: 'Reforma: IBS', valor: (l) => l.reformaIbs, tipo: 'decimal', casas: 2 },
  { titulo: 'Reforma: total', valor: (l) => l.reformaTotal, tipo: 'decimal', casas: 2 },
  { titulo: 'Diferença com a reforma', valor: (l) => l.diferencaReforma, tipo: 'decimal', casas: 2 },
  { titulo: 'Calculado em', valor: (l) => l.calculadoEm },
];

/** Spreadsheet rows of one regime's year: one per month plus the year total. */
export function linhasCsv(regime: Regime, ano: number, linhas: LinhaMes[]): LinhaCsv[] {
  const nome = NOMES_REGIME[regime];
  const meses = linhas.map<LinhaCsv>((l) => ({
    regime: nome,
    mes: mesNumerico(l.competencia),
    situacao: ROTULO_SITUACAO[l.situacao],
    pendencia: l.pendencia,
    notas: l.notas,
    receita: l.receita,
    total: l.total,
    vencimento: l.vencimento,
    diferencaMesAnterior: l.diferencaMesAnterior,
    reformaCbs: l.reforma?.cbs ?? null,
    reformaIbs: l.reforma?.ibs ?? null,
    reformaTotal: l.reforma?.total ?? null,
    diferencaReforma: l.diferencaReforma,
    calculadoEm: l.calculadoEm ? dataHoraBR(l.calculadoEm) : null,
  }));
  const t = totaisDoAno(linhas);
  meses.push({
    regime: nome,
    mes: `Total de ${ano}`,
    situacao: `${t.calculados + t.desatualizados} de ${t.meses} meses com valor`,
    pendencia: t.pendentes ? `${t.pendentes} ${t.pendentes === 1 ? 'mês pendente' : 'meses pendentes'}` : null,
    notas: t.notas,
    receita: t.receita,
    total: t.total,
    vencimento: null,
    diferencaMesAnterior: null,
    reformaCbs: t.reformaCbs,
    reformaIbs: t.reformaIbs,
    reformaTotal: t.reforma,
    diferencaReforma: t.diferencaReforma,
    calculadoEm: null,
  });
  return meses;
}
