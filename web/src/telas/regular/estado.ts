// Saved state and pure rules of the Regime regular screen (key 'regular' of useEstadoSalvo).
// What is kept: the operations prepared from the invoices (never the files), the person's choices
// (date, município, classifications, IS rates, "Incluir mesmo assim"), the cancellation keys, the
// 2027 rates and the last result with the fingerprint of what was sent (to mark it stale).
import { ehDecimal, somarLista } from '../../lib/decimal';
import { capital, contemTermos, mesLongo, plural } from '../../lib/formato';
import { lerHistorico, type Historico, type ResumoMes } from '../../lib/historico';
import { ehMotivoOutroCnpj, marcarExclusoes } from '../../lib/regras/notas';
import { aliquotasParaEnvio, desde2027, enxugarOperacao, temAliquotaIS } from '../../lib/regras/regular';
import type { CalcularRegularResposta, ItemOperacao, OperacaoRegular, ResultadoRegular } from '../../lib/tipos';

export interface AliquotasInformadas {
  cbs: string;
  ibsEstadual: string;
  ibsMunicipal: string;
}

export interface ResultadoSalvo {
  resposta: CalcularRegularResposta;
  /** ISO timestamp */
  calculadoEm: string;
  /** fingerprint of what was sent (assinaturaCalculo); another fingerprint now = stale result */
  assinatura: string;
  /** fingerprint per month (assinaturasPorMes): only the months whose invoices changed turn stale */
  assinaturasMes?: Record<string, string>;
}

export interface EstadoRegular {
  operacoes: OperacaoRegular[];
  /** access keys of the cancellation events received (they also cancel invoices that arrive later) */
  canceladas: string[];
  /** last number used by a typed operation (manual-N) */
  seq: number;
  aliquotas: AliquotasInformadas;
  resultado: ResultadoSalvo | null;
  /** month summaries read by the Meses screen (lib/historico.ts) */
  historico?: Historico;
}

export const ALIQUOTAS_VAZIAS: AliquotasInformadas = { cbs: '', ibsEstadual: '', ibsMunicipal: '' };

export const estadoInicial = (): EstadoRegular => ({ operacoes: [], canceladas: [], seq: 0, aliquotas: { ...ALIQUOTAS_VAZIAS }, resultado: null });

const ehObjeto = (v: unknown): v is Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v);

/** Saved data as the screen expects it (missing or malformed parts fall back to the empty state). */
export function normalizarEstado(d: unknown): EstadoRegular {
  if (!ehObjeto(d)) return estadoInicial();
  const operacoes = Array.isArray(d.operacoes) ? (d.operacoes.filter((o) => ehObjeto(o) && typeof o.notaId === 'string' && Array.isArray(o.itens)) as unknown as OperacaoRegular[]) : [];
  const a = ehObjeto(d.aliquotas) ? d.aliquotas : {};
  const texto = (v: unknown) => (typeof v === 'string' && ehDecimal(v) ? v : '');
  // a result is only used whole (a backup edited by hand must never break the screen)
  const r =
    ehObjeto(d.resultado) &&
    ehObjeto(d.resultado.resposta) &&
    Array.isArray(d.resultado.resposta.resultados) &&
    Array.isArray(d.resultado.resposta.resumo) &&
    d.resultado.resposta.resumo.every((m) => ehObjeto(m) && typeof m.mes === 'string') &&
    typeof d.resultado.calculadoEm === 'string' &&
    typeof d.resultado.assinatura === 'string'
      ? (d.resultado as unknown as ResultadoSalvo)
      : null;
  const historico = lerHistorico(d);
  return {
    operacoes,
    canceladas: Array.isArray(d.canceladas) ? d.canceladas.filter((c): c is string => typeof c === 'string') : [],
    seq: typeof d.seq === 'number' && Number.isFinite(d.seq) ? d.seq : 0,
    aliquotas: { cbs: texto(a.cbs), ibsEstadual: texto(a.ibsEstadual), ibsMunicipal: texto(a.ibsMunicipal) },
    resultado: r,
    ...(historico ? { historico } : {}),
  };
}

// ── Operations ───────────────────────────────────────────────────────────────

/** "NF-e nº 123", "Operação digitada nº 2". */
export function tituloOperacao(op: Pick<OperacaoRegular, 'tipo' | 'numero' | 'notaId'>): string {
  if (op.tipo === 'Digitado') {
    const n = /^manual-(\d+)$/.exec(op.notaId)?.[1];
    return n ? `Operação digitada nº ${n}` : 'Operação digitada';
  }
  return `${op.tipo} nº ${op.numero ?? '?'}`;
}

export const dataValida = (d: string | null | undefined): d is string => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');

/**
 * Operations with `ignorar` recomputed (registered CNPJ, cancellations, replacements, "Incluir
 * mesmo assim"), as copies: the saved ones are never mutated. Typed operations are never excluded.
 */
export function marcarOperacoes(operacoes: OperacaoRegular[], canceladas: string[], cnpjEmpresa: string | null | undefined): OperacaoRegular[] {
  const copia = operacoes.map((o) => ({ ...o }));
  marcarExclusoes(copia, new Set(canceladas), cnpjEmpresa);
  return copia;
}

/** Invoices of another CNPJ that stay in only because of "Incluir mesmo assim" (show "Tirar do cálculo"). */
export function incluidasDeOutroCnpj(operacoes: OperacaoRegular[], canceladas: string[], cnpjEmpresa: string | null | undefined): Set<string> {
  const marcadas = new Set(operacoes.filter((o) => o.incluirMesmoAssim).map((o) => o.notaId));
  if (!marcadas.size) return new Set();
  const semEscolha = marcarOperacoes(
    operacoes.map((o) => (o.incluirMesmoAssim ? { ...o, incluirMesmoAssim: false } : o)),
    canceladas,
    cnpjEmpresa,
  );
  return new Set(semEscolha.filter((o) => marcadas.has(o.notaId) && ehMotivoOutroCnpj(o.ignorar)).map((o) => o.notaId));
}

/** Stable order of the review: by date of the taxable event (operations without date last). */
export function ordenarParaRevisao(ops: OperacaoRegular[]): OperacaoRegular[] {
  return [...ops].sort((a, b) => (a.data ?? '9999').localeCompare(b.data ?? '9999'));
}

/** Item has some way to get its base: typed base, the invoice values, or the IS group (base do IS + IS). */
export const itemTemBase = (it: ItemOperacao): boolean =>
  (it.baseCalculo != null && it.baseCalculo !== '') || Boolean(it.impostoSeletivo) || Boolean(it.gComponentesBC && Object.keys(it.gComponentesBC).length);

const negativo = (v: string): string => (v.startsWith('-') ? v.slice(1) : `-${v}`);

/**
 * Value of an item before calculating: the typed base, else the invoice values (product + freight +
 * insurance + other expenses − discount), else the IS base. Only to show a pending month's revenue.
 */
export function valorEstimado(it: ItemOperacao): string {
  if (it.baseCalculo != null && ehDecimal(it.baseCalculo)) return it.baseCalculo;
  const c = it.gComponentesBC ?? {};
  const partes = [c.vProd, c.vFrete, c.vSeg, c.vOutro, c.vDesc ? negativo(c.vDesc) : null].filter((v): v is string => v != null && ehDecimal(v));
  if (partes.length) return somarLista(partes);
  return it.impostoSeletivo?.baseCalculo && ehDecimal(it.impostoSeletivo.baseCalculo) ? it.impostoSeletivo.baseCalculo : '0.00';
}

/** Copy of `o` without the given fields (to drop an optional group of an item). */
export function sem<T extends object, K extends keyof T>(o: T, ...chaves: K[]): Omit<T, K> {
  const c: Partial<T> = { ...o };
  for (const k of chaves) delete c[k];
  return c as Omit<T, K>;
}

/** Unique notaId for a new operation (the same id twice would mix two rows). */
export function idUnico(id: string, usados: Set<string>): string {
  if (!usados.has(id)) return id;
  for (let i = 2; ; i++) if (!usados.has(`${id}~${i}`)) return `${id}~${i}`;
}

// ── What must be fixed before calculating (I10) ─────────────────────────────

export type CampoPendencia = 'data' | 'municipio' | 'baseCalculo' | 'aliquotasIS' | 'aliquotas';

export interface Pendencia {
  id: string;
  /** null = not of one operation (the 2027 rates) */
  notaId: string | null;
  campo: CampoPendencia;
  /** index in op.itens */
  item: number | null;
  mensagem: string;
}

/**
 * Everything that blocks the calculation, in the order of the old checks (município, then the 2027
 * rates, then the IS rate of each item), plus the date and the base of each item.
 */
export function listarPendencias(ativas: OperacaoRegular[], aliquotas: AliquotasInformadas): Pendencia[] {
  const out: Pendencia[] = [];
  for (const op of ativas) {
    const t = tituloOperacao(op);
    if (!dataValida(op.data)) out.push({ id: `${op.notaId}:data`, notaId: op.notaId, campo: 'data', item: null, mensagem: `${t}: informe a data do fato gerador.` });
    if (!op.municipio) out.push({ id: `${op.notaId}:municipio`, notaId: op.notaId, campo: 'municipio', item: null, mensagem: `${t}: escolha o município onde o IBS é devido.` });
    op.itens.forEach((it, i) => {
      if (!itemTemBase(it)) out.push({ id: `${op.notaId}:base:${i}`, notaId: op.notaId, campo: 'baseCalculo', item: i, mensagem: `${t}, item ${it.numero}: informe a base de cálculo.` });
    });
  }
  if (ativas.some(desde2027) && !(aliquotas.cbs && aliquotas.ibsEstadual && aliquotas.ibsMunicipal)) {
    out.push({ id: 'aliquotas', notaId: null, campo: 'aliquotas', item: null, mensagem: 'Informe as alíquotas de CBS, IBS estadual e IBS municipal das notas de 2027 em diante.' });
  }
  for (const op of ativas) {
    if (!desde2027(op)) continue;
    op.itens.forEach((it, i) => {
      if (it.impostoSeletivo && !temAliquotaIS(it)) {
        out.push({ id: `${op.notaId}:is:${i}`, notaId: op.notaId, campo: 'aliquotasIS', item: i, mensagem: `${tituloOperacao(op)}, item ${it.numero}: informe a alíquota do Imposto Seletivo.` });
      }
    });
  }
  return out;
}

// ── Stale result (E5) ──────────────────────────────────────────────────────

/** cyrb53: a fast 53-bit string hash (not cryptographic), base 36. */
export function hash53(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Fingerprint of exactly what /calcular receives (slim operations + the rates that apply). */
export function assinaturaCalculo(ativas: OperacaoRegular[], aliquotas: AliquotasInformadas): string {
  const corpo = { operacoes: ativas.map(enxugarOperacao), aliquotas: ativas.some(desde2027) ? aliquotasParaEnvio(aliquotas) : null };
  return `${ativas.length}-${hash53(JSON.stringify(corpo))}`;
}

/** The same fingerprint month by month ('AAAA-MM'; '' = operations without a valid date). */
export function assinaturasPorMes(ativas: OperacaoRegular[], aliquotas: AliquotasInformadas): Record<string, string> {
  const porMes = new Map<string, OperacaoRegular[]>();
  for (const op of ativas) {
    const m = dataValida(op.data) ? op.data.slice(0, 7) : '';
    porMes.set(m, [...(porMes.get(m) ?? []), op]);
  }
  return Object.fromEntries([...porMes].map(([m, ops]) => [m, assinaturaCalculo(ops, aliquotas)]));
}

/**
 * A month of the result is stale when the result is (`desatualizado`) and that month's invoices
 * changed; results saved without per-month fingerprints turn every month stale.
 */
export function mesDesatualizado(mes: string, resultado: ResultadoSalvo | null, desatualizado: boolean, atuais: Record<string, string> | undefined): boolean {
  if (!desatualizado) return false;
  const antes = resultado?.assinaturasMes;
  return !antes || !atuais || antes[mes] !== atuais[mes];
}

// ── Result helpers ───────────────────────────────────────────────────────────

const ESTADOS_OK = new Set(['CALCULADO', 'CALCULO_SIMULADO']);

/** Every item of the operation was calculated (status 200, no item left out). */
export function todosCalculados(x: ResultadoRegular): boolean {
  const objs = x.resposta?.objetos ?? [];
  return x.status === 200 && objs.length > 0 && objs.every((o) => ESTADOS_OK.has(o.estadoItem ?? '') && !o.erros?.length);
}

/** The operation needs attention after the calculation (not calculated, or an item left out). */
export const precisaAtencao = (x: ResultadoRegular): boolean => !todosCalculados(x);

/** Short announcement after calculating ("CBS, IBS e IS de abril de 2026: R$ 19,00."). */
export function textoAnuncio(r: CalcularRegularResposta, brl: (v: string) => string): string {
  // a month where no invoice was calculated has no amount (never "R$ 0,00")
  const meses = r.resumo.filter((m) => m.mes >= '2026-01' && m.notas > 0);
  const faltas = r.resumo.reduce((s, m) => s + m.notasNaoCalculadas, 0) + r.naoCalculadasSemMes;
  const partes: string[] = [];
  if (meses.length === 1 && meses[0]) partes.push(`CBS, IBS e Imposto Seletivo de ${mesLongo(meses[0].mes)}: ${brl(meses[0].total)}.`);
  else if (meses.length > 1) partes.push(`${plural(meses.length, 'mês calculado', 'meses calculados')}. Total: ${brl(somarLista(meses.map((m) => m.total)))}.`);
  else partes.push('Nenhum mês com CBS e IBS para mostrar.');
  if (faltas) partes.push(`${plural(faltas, 'nota não foi calculada', 'notas não foram calculadas')}: veja nota por nota.`);
  return partes.join(' ');
}

// ── Month summaries for the Meses screen (lib/historico.ts) ─────────────────

/**
 * One ResumoMes per month from January 2026 (CBS and IBS do not exist before):
 *  - with a result for the month: 'calculado' (or 'desatualizado' when the month's invoices changed
 *    since; with `atuais` (assinaturasPorMes now) and per-month fingerprints in the result, only the
 *    months that changed, else every month when `desatualizado`),
 *    total = CBS + IBS + IS, reforma = { cbs, ibs, total }, receita = base de cálculo somada; an
 *    incomplete total keeps the amount and says so in `pendencia`; a month where NO invoice was
 *    calculated has no amount: 'pendente', total null (never a false R$ 0,00);
 *  - months with included invoices and no result: 'pendente', total null, receita = the invoices'
 *    values (valorEstimado), `pendencia` says what is missing.
 * Months whose invoices were all removed or excluded disappear.
 */
export function resumirMeses(ativas: OperacaoRegular[], resultado: ResultadoSalvo | null, desatualizado: boolean, pendencias: Pendencia[], atuais?: Record<string, string>): ResumoMes[] {
  const porMes = new Map<string, OperacaoRegular[]>();
  for (const op of ativas) {
    if (!dataValida(op.data) || op.data < '2026-01-01') continue;
    const m = op.data.slice(0, 7);
    porMes.set(m, [...(porMes.get(m) ?? []), op]);
  }
  const doResultado = new Map((resultado?.resposta.resumo ?? []).map((m) => [m.mes, m]));
  const out: ResumoMes[] = [];
  for (const [mes, ops] of porMes) {
    const r = doResultado.get(mes);
    if (r && r.notas === 0) {
      const velho = mesDesatualizado(mes, resultado, desatualizado, atuais);
      out.push({
        competencia: mes,
        situacao: 'pendente',
        notas: r.notasNaoCalculadas,
        receita: somarLista(ops.flatMap((o) => o.itens.map(valorEstimado))),
        total: null,
        pendencia: velho ? 'As notas do mês mudaram depois do cálculo: calcule de novo.' : 'Nenhuma nota do mês foi calculada: corrija e calcule de novo.',
        reforma: null,
        calculadoEm: null,
      });
      continue;
    }
    if (r) {
      const velho = mesDesatualizado(mes, resultado, desatualizado, atuais);
      const faltas = [r.notasNaoCalculadas ? plural(r.notasNaoCalculadas, 'nota não calculada', 'notas não calculadas') : '', r.itensNaoCalculados ? plural(r.itensNaoCalculados, 'item não calculado', 'itens não calculados') : ''].filter(Boolean);
      out.push({
        competencia: mes,
        situacao: velho ? 'desatualizado' : 'calculado',
        notas: r.notas + r.notasNaoCalculadas,
        receita: r.vBC,
        total: r.total,
        pendencia: velho ? 'As notas do mês mudaram depois do cálculo: calcule de novo.' : faltas.length ? `Total incompleto: ${faltas.join(' e ')}.` : null,
        reforma: { cbs: r.vCBS, ibs: r.vIBS, total: r.total },
        calculadoEm: resultado?.calculadoEm ?? null,
      });
      continue;
    }
    const ids = new Set(ops.map((o) => o.notaId));
    const doMes = pendencias.filter((p) => p.notaId && ids.has(p.notaId));
    out.push({
      competencia: mes,
      situacao: 'pendente',
      notas: ops.length,
      receita: somarLista(ops.flatMap((o) => o.itens.map(valorEstimado))),
      total: null,
      pendencia: doMes.length ? `${capital(plural(doMes.length, 'coisa', 'coisas'))} para resolver antes de calcular.` : 'Calcule para ver o total do mês.',
      reforma: null,
      calculadoEm: null,
    });
  }
  return out.sort((a, b) => a.competencia.localeCompare(b.competencia));
}

/** Same months, ignoring the timestamp (to save the history only when something changed). */
export const mesmoHistorico = (a: Historico | undefined, meses: ResumoMes[]): boolean => JSON.stringify(a?.meses ?? null) === JSON.stringify(meses);

// ── Filters of the review (E3) ───────────────────────────────────────────────

export type Filtro = 'todas' | 'pendencias' | 'fora';

/** Text the search looks at: number, people, file, key, município, items. */
export function textoDeBusca(op: OperacaoRegular, nomeMunicipio?: string | null): string {
  return [
    tituloOperacao(op),
    op.numero,
    op.emitente,
    op.emitenteDoc,
    op.destinatario,
    op.arquivo,
    op.chave,
    op.data,
    nomeMunicipio,
    op.municipio,
    ...op.itens.flatMap((it) => [it.descricao, it.ncm, it.nbs, it.cClassTrib]),
  ]
    .filter((v) => v != null && v !== '')
    .join(' ');
}

export function filtrarOperacoes(ops: OperacaoRegular[], filtro: Filtro, busca: string, atencao: Set<string>, nomes: Map<number, string>): OperacaoRegular[] {
  return ops.filter((o) => {
    if (filtro === 'pendencias' && !atencao.has(o.notaId)) return false;
    if (filtro === 'fora' && !o.ignorar) return false;
    return !busca.trim() || contemTermos(textoDeBusca(o, o.municipio ? nomes.get(o.municipio) : null), busca);
  });
}
