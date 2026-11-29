// Pure rules of the Simples Nacional screen: exclusions, what needs action before calculating,
// the RBT12 the screen can suggest, the input signature that marks a result as outdated, the
// month summaries for the Meses screen, and the step-by-step explanation of each DAS line.
// Money is exact decimal text (lib/decimal.ts); Number is only used to compare for display.
import { janelaRbt12, mesesEntre, somarMeses, vencimentoDas } from '../../lib/datas';
import { arredondar, compararDecimais, ehDecimal, lerDecimal, somarDecimais } from '../../lib/decimal';
import { brl, contemTermos, mesCurto, mesLongo, pctBR, plural } from '../../lib/formato';
import type { ResumoMes } from '../../lib/historico';
import { ehMotivoOutroCnpj, motivosExclusaoSimples, raizDaEmpresa, raizDoc, soDigitos } from '../../lib/regras/notas';
import { acimaDoSublimite, ATIVIDADE_FATOR_R, enxugarNotaSimples, TRIBUTOS } from '../../lib/regras/simples';
import type { AtividadeSimples, DadosMesEmpresa, LinhaDas, MesSimples, SimplesInfo, Tributo } from '../../lib/tipos';
import { ehDeArquivo, ehDigitada, type EstadoSimples, type NotaGuardada, type ResultadoSalvo } from './estado';

export const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Values the server accepts as an amount (src/simples/calculo.js VALOR). */
export const VALOR = /^\d{1,13}(\.\d{1,2})?$/;
export const ANO_REFORMA = '2027-01';
export const ATIVIDADE_NAO_TRIBUTAVEL = 'nao-tributavel';

export const temMes = (n: NotaGuardada): boolean => COMPETENCIA.test(n.competencia ?? '');
export const temValor = (n: NotaGuardada): boolean => VALOR.test(String(n.valor ?? ''));
/** Issued as MEI: the server leaves it out (the MEI pays a fixed monthly amount). */
export const ehMei = (n: NotaGuardada): boolean => ehDeArquivo(n) && (n.opSimpNac === '2' || n.crt === '4');

// ── Naming ──────────────────────────────────────────────────────────────────

/** "NFS-e nº 42", "Valor digitado". */
export function nomeNota(n: NotaGuardada): string {
  return ehDigitada(n) ? 'Valor digitado' : `${n.tipo} nº ${n.numero ?? '?'}`;
}

/** Name with the issuer (two invoices can share a number): "NFS-e nº 42 de Exemplo Serviços". */
export function descreverNota(n: NotaGuardada): string {
  if (ehDigitada(n)) return `valor digitado de ${mesCurto(n.competencia)}${n.descricao ? ` (${n.descricao})` : ''}`;
  const emitente = n.prestador?.nome ?? n.prestador?.doc;
  return `${nomeNota(n)}${emitente ? ` de ${emitente}` : ''}`;
}

// ── Exclusions ──────────────────────────────────────────────────────────────

/**
 * Why each invoice stays out of the calculation (null = in), with the same rules as the regime
 * regular: reason given when the file was read → cancellation event → another CNPJ/CPF than the
 * company's (respects "Incluir mesmo assim") → replaced by another invoice sent. Typed values
 * never leave. The registered CNPJ of the company decides; without it, the most frequent issuer.
 */
export function motivosDasNotas(notas: NotaGuardada[], canceladas: string[], cnpjEmpresa: string | null | undefined): Map<string, string | null> {
  const lista = motivosExclusaoSimples(
    notas.map((n) =>
      ehDigitada(n)
        ? { tipo: 'manual' }
        : { tipo: n.tipo, chave: n.chave, prestador: n.prestador, substitui: n.substitui, ignorarLeitura: n.ignorar, incluirMesmoAssim: n.incluirMesmoAssim },
    ),
    canceladas,
    cnpjEmpresa,
  );
  // same order as the server (src/simples/calculo.js): the reasons above, then the MEI rule; the
  // person's own choice comes last: it never hides a reason the rules found
  return new Map(notas.map((n, i) => [n.id, lista[i] ?? (ehMei(n) ? MOTIVO_MEI : null) ?? (ehDeArquivo(n) && n.tiradaPorVoce ? MOTIVO_TIRADA : null)]));
}

/** Reason of an invoice the person took out of the calculation ("Tirar do cálculo"). */
export const MOTIVO_TIRADA = 'tirada do cálculo por você';
/** Reason of an invoice issued as MEI (opSimpNac 2 or CRT 4): the server leaves it out too. */
export const MOTIVO_MEI = 'emitida como MEI: o MEI paga valor fixo mensal, não o DAS por faturamento';

/** "Incluir mesmo assim" only makes sense for another company's invoice (the others are facts). */
export const podeIncluirMesmoAssim = (motivo: string | null | undefined): boolean => ehMotivoOutroCnpj(motivo);

/**
 * The one toggle of a row (typed values have none: "Remover" is enough):
 *  - another CNPJ/CPF → "Incluir mesmo assim"; kept anyway → "Tirar do cálculo" (back to the rule);
 *  - taken out by the person → "Incluir de novo"; in the calculation → "Tirar do cálculo";
 *  - out for a fact of the invoice (cancelled, replaced, purchase…) → none.
 */
export type EscolhaInclusao = 'incluir-mesmo-assim' | 'desfazer-inclusao' | 'incluir-de-novo' | 'tirar' | null;
export function escolhaDaNota(n: NotaGuardada, motivo: string | null | undefined, deOutroCnpj: boolean): EscolhaInclusao {
  if (ehDigitada(n)) return null;
  if (motivo === MOTIVO_TIRADA) return 'incluir-de-novo';
  if (motivo) return podeIncluirMesmoAssim(motivo) ? 'incluir-mesmo-assim' : null;
  return n.incluirMesmoAssim && deOutroCnpj ? 'desfazer-inclusao' : 'tirar';
}

/** The invoice after the toggle of its row. */
export function aplicarEscolha(n: NotaGuardada, escolha: Exclude<EscolhaInclusao, null>): NotaGuardada {
  if (escolha === 'incluir-mesmo-assim') return { ...n, incluirMesmoAssim: true, tiradaPorVoce: false };
  if (escolha === 'desfazer-inclusao') return { ...n, incluirMesmoAssim: false };
  if (escolha === 'incluir-de-novo') return { ...n, tiradaPorVoce: false };
  return { ...n, tiradaPorVoce: true };
}

/** Ids of the invoices issued by another company than this one (registered CNPJ, else the most frequent issuer). */
export function notasDeOutroCnpj(notas: NotaGuardada[], cnpjEmpresa: string | null | undefined): Set<string> {
  const deArquivo = notas.filter(ehDeArquivo);
  const raiz = raizDaEmpresa(deArquivo.map((n) => soDigitos(n.prestador?.doc)), cnpjEmpresa);
  const out = new Set<string>();
  if (!raiz) return out;
  for (const n of deArquivo) {
    const doc = soDigitos(n.prestador?.doc);
    if (doc && raizDoc(doc) !== raiz) out.add(n.id);
  }
  return out;
}

// ── Months ──────────────────────────────────────────────────────────────────

export const incluida = (n: NotaGuardada, motivos: Map<string, string | null>): boolean => !motivos.get(n.id);

/** Months with at least one invoice in the calculation, in order. */
export function mesesDoCalculo(notas: NotaGuardada[], motivos: Map<string, string | null>): string[] {
  return [...new Set(notas.filter((n) => temMes(n) && incluida(n, motivos)).map((n) => n.competencia as string))].sort();
}

/** Months whose invoices are all out of the calculation. */
export function mesesSoComExcluidas(notas: NotaGuardada[], motivos: Map<string, string | null>): string[] {
  const dentro = new Set(mesesDoCalculo(notas, motivos));
  return [...new Set(notas.filter((n) => temMes(n) && !dentro.has(n.competencia as string)).map((n) => n.competencia as string))].sort();
}

/** The month has an activity whose Anexo depends on the Fator "r" (the payroll is asked). */
export const precisaFolha = (notas: NotaGuardada[], motivos: Map<string, string | null>, mes: string): boolean =>
  notas.some((n) => n.competencia === mes && n.atividade === ATIVIDADE_FATOR_R && incluida(n, motivos));

/** The LC 123 tables cover this month (/api/simples/info `periodos`, "AAAA-MM" or "AAAA-MM-DD"). */
export function mesCoberto(mes: string, periodos: SimplesInfo['periodos'] | undefined): boolean {
  if (!periodos?.length) return true;
  return periodos.some((p) => mes >= p.inicio.slice(0, 7) && (p.fim == null || mes <= p.fim.slice(0, 7)));
}

/** "de jan/2018 em diante" / "de jan/2018 a dez/2032". */
export function textoCobertura(periodos: SimplesInfo['periodos'] | undefined): string {
  if (!periodos?.length) return '';
  const inicio = periodos.map((p) => p.inicio.slice(0, 7)).sort()[0] ?? '';
  const fins = periodos.map((p) => p.fim?.slice(0, 7) ?? null);
  const fim = fins.includes(null) ? null : (fins as string[]).sort().at(-1);
  return fim ? `de ${mesCurto(inicio)} a ${mesCurto(fim)}` : `de ${mesCurto(inicio)} em diante`;
}

// ── What needs action, what is information ──────────────────────────────────

export interface Pendencia {
  chave: string;
  texto: string;
  /** id of the field or row control to focus */
  alvo: string;
  /** invoice id, when the target is a row of the table */
  nota?: string;
  competencia?: string;
}

export const idCampoNota = (id: string, campo: 'mes' | 'valor' | 'atividade' | 'remover' | 'incluir'): string => `nota-${id.replace(/[^A-Za-z0-9_-]/g, '_')}-${campo}`;
export const idRbt12 = (mes: string): string => `rbt12-${mes}`;
export const idFolha = (mes: string): string => `folha-${mes}`;
export const idSublimite = (mes: string): string => `sublimite-${mes}-sim`;

/** Per invoice: what is missing to calculate it (only invoices in the calculation need it). */
export function faltasDaNota(n: NotaGuardada, motivos: Map<string, string | null>): { mes: boolean; valor: boolean; atividade: boolean } {
  if (!incluida(n, motivos)) return { mes: false, valor: false, atividade: false };
  return { mes: !temMes(n), valor: !temValor(n), atividade: !n.atividade };
}
export const precisaDeAcao = (n: NotaGuardada, motivos: Map<string, string | null>): boolean => {
  const f = faltasDaNota(n, motivos);
  return f.mes || f.valor || f.atividade;
};

/**
 * Things to solve before calculating (`acoes`, each with the field to go to) apart from plain
 * information (`avisos`): invoices out of the calculation, months outside the tables.
 */
export function listarPendencias(
  e: EstadoSimples,
  motivos: Map<string, string | null>,
  periodos: SimplesInfo['periodos'] | undefined,
): { acoes: Pendencia[]; avisos: Pendencia[] } {
  const acoes: Pendencia[] = [];
  const avisos: Pendencia[] = [];
  for (const n of e.notas) {
    const f = faltasDaNota(n, motivos);
    const nome = descreverNota(n);
    if (f.mes) acoes.push({ chave: `${n.id}:mes`, texto: `Informe o mês de competência da ${nome}.`, alvo: idCampoNota(n.id, 'mes'), nota: n.id });
    if (f.valor) acoes.push({ chave: `${n.id}:valor`, texto: `Informe o valor da ${nome}.`, alvo: idCampoNota(n.id, 'valor'), nota: n.id });
    if (f.atividade) acoes.push({ chave: `${n.id}:atividade`, texto: `Escolha o tipo de atividade da ${nome}.`, alvo: idCampoNota(n.id, 'atividade'), nota: n.id });
  }
  for (const mes of mesesDoCalculo(e.notas, motivos)) {
    const d = e.empresa[mes];
    const nomeMes = mesLongo(mes);
    if (!d?.rbt12) acoes.push({ chave: `${mes}:rbt12`, texto: `Informe o faturamento dos 12 meses anteriores (RBT12) de ${nomeMes}.`, alvo: idRbt12(mes), competencia: mes });
    if (precisaFolha(e.notas, motivos, mes) && !d?.folha12) acoes.push({ chave: `${mes}:folha`, texto: `Informe a folha de salários dos 12 meses de ${nomeMes} (Fator "r").`, alvo: idFolha(mes), competencia: mes });
    if (d?.rbt12 && acimaDoSublimite(d.rbt12) && typeof d.sublimiteExcedido !== 'boolean') {
      acoes.push({ chave: `${mes}:sublimite`, texto: `Responda se a receita do ano já passou do sublimite de R$ 3,6 milhões (${nomeMes}).`, alvo: idSublimite(mes), competencia: mes });
    }
    if (!mesCoberto(mes, periodos)) {
      avisos.push({ chave: `${mes}:periodo`, texto: `As tabelas desta calculadora cobrem ${textoCobertura(periodos)}: ${nomeMes} não será calculado.`, alvo: idRbt12(mes), competencia: mes });
    }
  }
  const fora = e.notas.filter((n) => !incluida(n, motivos));
  if (fora.length) {
    const porMotivo = new Map<string, number>();
    for (const n of fora) {
      const m = resumoMotivo(motivos.get(n.id) ?? '');
      porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1);
    }
    const detalhe = [...porMotivo.entries()].map(([m, q]) => `${q} ${m}`).join(', ');
    avisos.push({ chave: 'fora', texto: `${plural(fora.length, 'nota fica fora do cálculo', 'notas ficam fora do cálculo')} (${detalhe}).`, alvo: 'filtro-fora' });
  }
  const vazios = mesesSoComExcluidas(e.notas, motivos);
  if (vazios.length) {
    const lista = vazios.length === 1 ? mesLongo(vazios[0]) : `${vazios.slice(0, -1).map(mesCurto).join(', ')} e ${mesCurto(vazios.at(-1))}`;
    avisos.push({
      chave: 'meses-vazios',
      texto: vazios.length === 1 ? `Todas as notas de ${lista} estão fora do cálculo: não há DAS a calcular nesse mês.` : `Todas as notas de ${lista} estão fora do cálculo: não há DAS a calcular nesses meses.`,
      alvo: 'filtro-fora',
      ...(vazios.length === 1 ? { competencia: vazios[0] } : {}),
    });
  }
  return { acoes, avisos };
}

/** Short form of a reason, for counts ("2 canceladas, 1 de outro CNPJ"). */
export function resumoMotivo(motivo: string): string {
  if (motivo === MOTIVO_TIRADA) return 'tirada por você';
  if (/cancelad/i.test(motivo)) return 'cancelada';
  if (/substitu/i.test(motivo)) return 'substituída';
  if (ehMotivoOutroCnpj(motivo)) return 'de outro CNPJ/CPF';
  if (/entrada|compra/i.test(motivo)) return 'de entrada (compra)';
  if (/devolu/i.test(motivo)) return 'de devolução';
  if (/autorizada/i.test(motivo)) return 'não autorizada';
  if (/\bMEI\b/.test(motivo)) return 'emitida como MEI';
  return 'por outro motivo';
}

// ── Filters of the table ────────────────────────────────────────────────────

export type ModoFiltro = 'todas' | 'pendencias' | 'fora';
export interface Filtro {
  /** 'todos', 'sem-mes' or a competência */
  mes: string;
  modo: ModoFiltro;
  busca: string;
}
export const FILTRO_INICIAL: Filtro = { mes: 'todos', modo: 'todas', busca: '' };

export function textoBusca(n: NotaGuardada): string {
  if (ehDigitada(n)) return ['digitado', n.descricao ?? ''].join(' ');
  return [n.numero, n.serie, n.chave, n.tomador?.nome, n.tomador?.doc, n.prestador?.nome, n.prestador?.doc, n.arquivo, n.descricao].filter(Boolean).join(' ');
}

/**
 * Invoices shown under a filter. `manter` = ids already shown under this same filter: they stay
 * while the person works on them (a row must not vanish under the cursor when its last pending
 * field is filled or when "Incluir mesmo assim" is pressed in "só as fora do cálculo").
 */
export function filtrarNotas(notas: NotaGuardada[], motivos: Map<string, string | null>, f: Filtro, manter?: ReadonlySet<string>): NotaGuardada[] {
  return notas.filter((n) => {
    if (f.mes === 'sem-mes' ? temMes(n) && !manter?.has(n.id) : f.mes !== 'todos' && n.competencia !== f.mes) return false;
    if (!manter?.has(n.id)) {
      if (f.modo === 'pendencias' && !precisaDeAcao(n, motivos)) return false;
      if (f.modo === 'fora' && incluida(n, motivos)) return false;
    }
    return !f.busca.trim() || contemTermos(textoBusca(n), f.busca);
  });
}

// ── Revenue and the suggested RBT12 ─────────────────────────────────────────

/** Revenue of each month from the invoices in the calculation (non-taxable out; MEI invoices are already out of it). */
export function receitaPorMes(notas: NotaGuardada[], motivos: Map<string, string | null>): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of notas) {
    if (!temMes(n) || !temValor(n) || !incluida(n, motivos) || n.atividade === ATIVIDADE_NAO_TRIBUTAVEL) continue;
    const mes = n.competencia as string;
    out.set(mes, somarDecimais(out.get(mes) ?? '0.00', n.valor as string));
  }
  return out;
}

export interface Rbt12Sugerido {
  valor: string;
  /** "soma das notas de nov/2025 a out/2026" */
  origem: string;
  inicio: string;
  fim: string;
}

/**
 * RBT12 from this screen's own invoices when they (or the months already calculated, kept in the
 * history) cover every one of the 12 months of the window (LC 123 art. 18 §1; from 2027 the 12
 * months before the previous one). null when a month is missing.
 */
export function rbt12Sugerido(mes: string, receitas: Map<string, string>, historico?: { meses: ResumoMes[] } | null): Rbt12Sugerido | null {
  const { inicio, fim } = janelaRbt12(mes);
  // only months really calculated, with their whole taxable revenue: a pending or outdated month
  // (receita 0.00, or with non-taxable operations) or a DAS with notes left out never fills the window
  const doHistorico = new Map(
    (historico?.meses ?? []).filter((m) => m.situacao === 'calculado' && !m.pendencia && ehDecimal(m.receita)).map((m) => [m.competencia, m.receita]),
  );
  let total = '0.00';
  let usouHistorico = false;
  for (const m of mesesEntre(inicio, fim)) {
    const v = receitas.get(m) ?? doHistorico.get(m);
    if (v == null) return null;
    if (!receitas.has(m)) usouHistorico = true;
    total = somarDecimais(total, v);
  }
  const periodo = `de ${mesCurto(inicio)} a ${mesCurto(fim)}`;
  return { valor: arredondar(total, 2), origem: usouHistorico ? `soma das notas e dos meses já calculados ${periodo}` : `soma das notas ${periodo}`, inicio, fim };
}

// ── Inputs signature (outdated results) ─────────────────────────────────────

/** cyrb53: short, stable hash of a text (not for security; only to compare inputs). */
export function resumoTexto(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** What goes to the server for each month: the trimmed invoices with the screen's exclusion. */
export function corposPorMes(notas: NotaGuardada[], motivos: Map<string, string | null>): Map<string, Record<string, unknown>[]> {
  const meses = new Set(mesesDoCalculo(notas, motivos));
  const out = new Map<string, Record<string, unknown>[]>();
  for (const n of notas) {
    if (!temMes(n) || !meses.has(n.competencia as string)) continue;
    const lista = out.get(n.competencia as string) ?? [];
    lista.push(enxugarNotaSimples(n, motivos.get(n.id) ?? null));
    out.set(n.competencia as string, lista);
  }
  return out;
}

const dadosDoMes = (d: DadosMesEmpresa | undefined) => ({ rbt12: d?.rbt12 ?? '', folha12: d?.folha12 ?? '', sublimiteExcedido: d?.sublimiteExcedido ?? null });

// the invoices' part of a signature, per list (corposPorMes keeps a month's list while its invoices
// do not change), so typing the RBT12 does not serialize every invoice again
const resumoDosCorpos = new WeakMap<Record<string, unknown>[], string>();

/** Signature of everything that changes the result of a month. */
export function assinaturaMes(mes: string, corpos: Record<string, unknown>[], dados: DadosMesEmpresa | undefined, simularReforma: boolean): string {
  let notas = resumoDosCorpos.get(corpos);
  if (notas == null) {
    const ordenados = [...corpos].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    notas = resumoTexto(JSON.stringify(ordenados));
    resumoDosCorpos.set(corpos, notas);
  }
  return resumoTexto(JSON.stringify([notas, dadosDoMes(dados), mes < ANO_REFORMA ? simularReforma : true]));
}

export function assinaturasAtuais(e: EstadoSimples, corpos: Map<string, Record<string, unknown>[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [mes, lista] of corpos) out[mes] = assinaturaMes(mes, lista, e.empresa[mes], e.simularReforma);
  return out;
}

export type SituacaoMesResultado = 'atual' | 'guardado' | 'desatualizado' | 'sem-calculo';

/**
 * For every month known (with invoices now or in the last result): is its result current?
 * 'guardado' = calculated, and every invoice of the month left the list afterwards (the person
 * cleaned the list up): the result still stands as the record of that month. A month that still
 * has invoices, all of them out of the calculation now, is 'desatualizado'.
 */
export function situacaoDosMeses(resultado: ResultadoSalvo | null, atuais: Record<string, string>, mesesComNotas?: ReadonlySet<string>): Map<string, SituacaoMesResultado> {
  const out = new Map<string, SituacaoMesResultado>();
  const calculados = new Set(resultado?.meses.map((m) => m.competencia) ?? []);
  for (const mes of new Set([...Object.keys(atuais), ...calculados])) {
    if (!calculados.has(mes)) out.set(mes, 'sem-calculo');
    else if (atuais[mes] == null) out.set(mes, mesesComNotas?.has(mes) ? 'desatualizado' : 'guardado');
    else out.set(mes, resultado?.assinaturas[mes] === atuais[mes] ? 'atual' : 'desatualizado');
  }
  return new Map([...out.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

/**
 * The history saved for the Meses screen: the months this screen knows now, plus the months
 * calculated before whose invoices are no longer here (a month leaves the history only when it is
 * calculated again). Pending or outdated months that left are dropped.
 */
export function juntarHistorico(anterior: { meses: ResumoMes[] } | null | undefined, agora: ResumoMes[]): ResumoMes[] {
  const conhecidos = new Set(agora.map((m) => m.competencia));
  const guardados = (anterior?.meses ?? []).filter((m) => !conhecidos.has(m.competencia) && m.situacao === 'calculado');
  return [...agora, ...guardados].sort((a, b) => a.competencia.localeCompare(b.competencia));
}

// ── Server messages ─────────────────────────────────────────────────────────

/** The server's pending items that are not "this invoice is out" (those are information). */
export function pendenciasDeAcao(m: MesSimples): string[] {
  const fora = new Set(m.foraDoCalculo.map((f) => f.motivo));
  return m.pendencias.filter((p) => !fora.has(p));
}

/**
 * The month has a DAS that does not cover every note of the list (a note without activity, an
 * activity of the Fator "r" without payroll…): its total is partial. The second test also catches
 * results saved before the server marked it.
 */
export const dasIncompleto = (m: MesSimples): boolean => !!m.das && (m.das.incompleto === true || pendenciasDeAcao(m).length > 0);

/** A saved result whose DAS has no line at all but still pending items: no DAS was really computed. */
export const dasVazio = (m: MesSimples): boolean => !!m.das && !m.das.linhas.length && pendenciasDeAcao(m).length > 0;

/** The months that have a whole DAS (a partial or empty one is not "calculated"). */
export const dasCompleto = (m: MesSimples): boolean => !!m.das && !dasIncompleto(m);

/** "Total incompleto: Escolha o tipo de atividade da nota 7." */
export const textoDasIncompleto = (m: MesSimples): string => `Total incompleto: ${pendenciasDeAcao(m)[0] ?? 'alguma nota não entrou na conta.'}`;

/** Field a server message points to, for the "Ir para o campo" button. */
export function alvoDaMensagem(texto: string, mes: string): string | null {
  if (/RBT12|faturamento/i.test(texto)) return idRbt12(mes);
  if (/sublimite/i.test(texto)) return idSublimite(mes);
  if (/folha/i.test(texto)) return idFolha(mes);
  return null;
}

/** "Nota nº 42 fora do cálculo: …" → "NFS-e nº 42 de Exemplo: fora do cálculo: …" (the server only knows the number). */
export function mensagemComNota(motivo: string, nota: NotaGuardada | undefined): string {
  if (!nota) return motivo;
  const resto = motivo.replace(/^Nota (digitada|nº \S+)\s*/, '');
  const nome = descreverNota(nota);
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${resto}`;
}

// ── Month summaries for the Meses screen ────────────────────────────────────

export function resumosDosMeses(
  e: EstadoSimples,
  motivos: Map<string, string | null>,
  situacoes: Map<string, SituacaoMesResultado>,
  receitas: Map<string, string>,
): ResumoMes[] {
  const doResultado = new Map((e.resultado?.meses ?? []).map((m) => [m.competencia, m]));
  const pend = listarPendencias(e, motivos, undefined).acoes;
  const out: ResumoMes[] = [];
  for (const [mes, situacao] of situacoes) {
    const m = doResultado.get(mes);
    const notasAgora = e.notas.filter((n) => n.competencia === mes && incluida(n, motivos)).length;
    const vencimento = m?.vencimento?.data ?? vencimentoDas(mes).data;
    if ((situacao === 'atual' || situacao === 'guardado') && m) {
      // a DAS without any line (saved before the server stopped sending it) is no DAS at all
      const das = m.das && !dasVazio(m) ? m.das : undefined;
      // as the Meses screen reads it: the whole DAS with the 2027 rules and the CBS and IBS inside it
      const reformaDas = das && m.reforma && !m.reforma.erro ? (m.reforma.das ?? (mes >= ANO_REFORMA ? das : undefined)) : undefined;
      out.push({
        competencia: mes,
        situacao: das ? 'calculado' : 'pendente',
        notas: m.notas.length,
        // taxable revenue only (the basis of receitaPorMes), never the non-taxable operations
        receita: das?.receita ?? receitas.get(mes) ?? m.receitaTotal,
        total: das?.total ?? null,
        // a partial DAS is a calculated month with a caveat, as the regime regular's "Total incompleto"
        pendencia: das ? (dasIncompleto(m) ? textoDasIncompleto(m) : null) : (pendenciasDeAcao(m)[0] ?? 'Faltam dados para calcular este mês.'),
        reforma: reformaDas ? { cbs: reformaDas.porTributo.CBS ?? '0.00', ibs: reformaDas.porTributo.IBS ?? '0.00', total: reformaDas.total } : null,
        vencimento,
        calculadoEm: e.resultado?.calculadoEm ?? null,
      });
      continue;
    }
    if (situacao === 'desatualizado' && m) {
      out.push({
        competencia: mes,
        situacao: 'desatualizado',
        notas: notasAgora,
        receita: receitas.get(mes) ?? '0.00',
        total: m.das?.total ?? null,
        pendencia: notasAgora ? 'Os dados mudaram depois do cálculo: calcule de novo.' : 'Todas as notas deste mês saíram do cálculo depois de calculado: calcule de novo.',
        reforma: null,
        vencimento,
        calculadoEm: e.resultado?.calculadoEm ?? null,
      });
      continue;
    }
    out.push({
      competencia: mes,
      situacao: 'pendente',
      notas: notasAgora,
      receita: receitas.get(mes) ?? '0.00',
      total: null,
      pendencia: pend.find((p) => p.competencia === mes)?.texto ?? 'Ainda não calculado.',
      reforma: null,
      vencimento,
      calculadoEm: null,
    });
  }
  // months whose invoices are all out of the calculation: the Meses screen says so (not "Sem notas");
  // a month calculated before and now all out stays 'desatualizado' above
  const conhecidos = new Set(out.map((m) => m.competencia));
  for (const mes of mesesSoComExcluidas(e.notas, motivos)) {
    if (conhecidos.has(mes)) continue;
    out.push({
      competencia: mes,
      situacao: 'so-fora',
      notas: 0,
      foraDoCalculo: e.notas.filter((n) => n.competencia === mes).length,
      receita: '0.00',
      total: null,
      pendencia: null,
      reforma: null,
      vencimento: null,
      calculadoEm: null,
    });
  }
  return out.sort((a, b) => a.competencia.localeCompare(b.competencia));
}

// ── Exact arithmetic helpers for the explanation ────────────────────────────

const escrever = (n: bigint, escala: number): string => {
  const neg = n < 0n;
  const abs = (neg ? -n : n).toString().padStart(escala + 1, '0');
  return (neg ? '-' : '') + (escala ? `${abs.slice(0, -escala)}.${abs.slice(-escala)}` : abs);
};

export const negar = (v: string): string => (v.startsWith('-') ? v.slice(1) : `-${v}`);
export const subtrair = (a: string, b: string): string => somarDecimais(a, negar(b));

/** valor × percentual ÷ 100, exact, rounded half up to cents (as each tribute of the DAS). */
export function aplicarPercentual(valor: string, percentual: string): string {
  const a = lerDecimal(valor);
  const b = lerDecimal(percentual);
  return arredondar(escrever(a.n * b.n, a.escala + b.escala + 2), 2);
}

/** Difference a − b in R$ with words: "R$ 12,30 a mais", "R$ 0,36 a menos", "o mesmo valor". */
export function diferencaEmReais(a: string, b: string): { valor: string; texto: string } {
  const d = arredondar(subtrair(a, b), 2);
  const c = compararDecimais(d, '0');
  if (c === 0) return { valor: d, texto: 'o mesmo valor' };
  return { valor: d, texto: `${brl(c > 0 ? d : negar(d))} ${c > 0 ? 'a mais' : 'a menos'}` };
}

// ── Step-by-step explanation of one DAS line ────────────────────────────────

export interface PassoConta {
  tipo: 'texto' | 'conta' | 'aviso';
  texto: string;
}

const pct = (v: string | null | undefined, casas = 6): string => pctBR(v, casas, 2);
const nomeTributo = (t: string): string => TRIBUTOS[t as Tributo] ?? t;
const SUBLIMITE = '3600000';

/**
 * The account of one line (revenue of one activity and situation), with every subtraction made
 * visible: effective rate → minus the tributes that do not enter the DAS (ISS retained, ICMS-ST,
 * export…) → rate applied → amount (B18 of the product review).
 */
export function passosDaLinha(l: LinhaDas, dados: DadosMesEmpresa | undefined, atividade?: AtividadeSimples | null): PassoConta[] {
  const passos: PassoConta[] = [];
  if (!l.anexo) {
    passos.push({ tipo: 'texto', texto: 'Operação que não é receita tributável: não entra no DAS.' });
    for (const a of l.avisos ?? []) if (!/não entra no DAS/i.test(a)) passos.push({ tipo: 'aviso', texto: a });
    return passos;
  }
  const rbt12 = dados?.rbt12 && ehDecimal(dados.rbt12) ? dados.rbt12 : null;
  const rbtZero = rbt12 != null && compararDecimais(rbt12, '0') === 0;
  if (l.fatorR != null) {
    const conta = dados?.folha12 && rbt12 && !rbtZero ? `Fator "r" = folha ÷ RBT12 = ${brl(dados.folha12)} ÷ ${brl(rbt12)} = ${pct(l.fatorR, 2)}` : `Fator "r" = ${pct(l.fatorR, 2)}`;
    passos.push({ tipo: 'conta', texto: conta });
    // the server decided the Anexo with the exact r: the sentence follows the line's Anexo, never
    // the percentage shown (27,996% is shown as 27,99% and goes to the Anexo V)
    const anexoComR = atividade?.das?.anexoFatorR ?? 'III';
    passos.push({
      tipo: 'texto',
      texto: l.anexo === anexoComR ? '28% ou mais: a receita vai para o Anexo III (mais barato).' : 'Abaixo de 28%: a receita vai para o Anexo V.',
    });
  }
  passos.push({ tipo: 'texto', texto: `Anexo ${l.anexo}, ${l.faixa ?? '?'}ª faixa${rbt12 ? ` (RBT12 de ${brl(rbt12)})` : ''}: alíquota nominal de ${pct(l.aliquotaNominal, 2)} e parcela a deduzir de ${brl(l.parcelaDeduzir)}.` });
  if (rbt12) {
    const base = rbtZero ? 'R$ 1,00' : brl(rbt12);
    passos.push({ tipo: 'conta', texto: `Alíquota efetiva = (${base} × ${pct(l.aliquotaNominal, 2)} − ${brl(l.parcelaDeduzir)}) ÷ ${base} = ${pct(l.aliquotaEfetiva)}` });
    if (rbtZero) passos.push({ tipo: 'texto', texto: 'Sem faturamento nos 12 meses anteriores, a conta usa R$ 1,00 no lugar do RBT12.' });
  } else {
    passos.push({ tipo: 'conta', texto: `Alíquota efetiva = ${pct(l.aliquotaEfetiva)}` });
  }
  if (l.tetoIssAplicado) passos.push({ tipo: 'texto', texto: 'A parte do ISS passaria de 5%: fica limitada a 5% e o que passa vai para os outros tributos.' });

  const efetiva = l.aliquotaEfetiva ?? '0';
  const aplicada = l.aliquotaAplicada ?? efetiva;
  const excluidos = l.excluidos ?? [];
  const diferenca = subtrair(efetiva, aplicada);
  if (excluidos.length) {
    const comPercentual = excluidos.every((x) => ehDecimal((x as { percentual?: unknown }).percentual));
    const acima = rbt12 != null && compararDecimais(rbt12, SUBLIMITE) > 0;
    const exata = !atividade?.das?.maisIcmsDoI && !(acima && dados?.sublimiteExcedido === false) && compararDecimais(diferenca, '0') > 0;
    if (comPercentual) {
      for (const x of excluidos) passos.push({ tipo: 'conta', texto: `− ${pct(String((x as { percentual?: string }).percentual))} de ${nomeTributo(x.tributo)} (${x.motivo})` });
      passos.push({ tipo: 'conta', texto: `= alíquota aplicada no DAS: ${pct(aplicada)}` });
    } else if (exata) {
      const motivos = [...new Set(excluidos.map((x) => x.motivo))].join('; ');
      const tributos = excluidos.map((x) => nomeTributo(x.tributo)).join(', ');
      passos.push({ tipo: 'conta', texto: `${pct(efetiva)} − ${pct(diferenca)} (${tributos} fora do DAS: ${motivos}) = ${pct(aplicada)}` });
      passos.push({ tipo: 'texto', texto: `A alíquota aplicada no DAS é ${pct(aplicada)}.` });
    } else {
      for (const x of excluidos) passos.push({ tipo: 'texto', texto: `Sem ${nomeTributo(x.tributo)} no DAS: ${x.motivo}.` });
      passos.push({ tipo: 'conta', texto: `Alíquota aplicada no DAS = ${pct(aplicada)}` });
    }
  } else if (compararDecimais(diferenca, '0') !== 0) {
    passos.push({ tipo: 'conta', texto: `Alíquota aplicada no DAS = ${pct(aplicada)}` });
  }
  const iss = l.tributos.ISS?.percentual;
  if (iss) passos.push({ tipo: 'texto', texto: `Dessa alíquota, ${pct(iss, 4)} é ISS: é o percentual de ISS que aparece na sua nota fiscal.` });
  passos.push({ tipo: 'conta', texto: `Imposto = ${brl(l.receita)} × ${pct(aplicada)} = ${brl(l.total)}` });
  if (ehDecimal(l.receita) && ehDecimal(aplicada) && compararDecimais(aplicarPercentual(l.receita, aplicada), l.total) !== 0) {
    passos.push({ tipo: 'texto', texto: 'Cada tributo é arredondado para centavos e o DAS é a soma deles; por isso pode haver 1 centavo de diferença da conta direta.' });
  }
  for (const a of l.avisos ?? []) passos.push({ tipo: 'aviso', texto: a });
  return passos;
}

/** Months between two competências for a period label ("fev/2027 a abr/2027"). */
export function textoPeriodo(meses: string[]): string {
  if (!meses.length) return '';
  const ord = [...meses].sort();
  const a = ord[0] as string;
  const b = ord.at(-1) as string;
  return a === b ? mesLongo(a) : `${mesCurto(a)} a ${mesCurto(b)}`;
}

/** The 20th of the next month ("2027-03-20"): the date before a move to the next business day. */
export const vigesimoDia = (mes: string): string => `${somarMeses(mes, 1)}-20`;
