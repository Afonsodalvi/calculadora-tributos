// Saved state of the Simples Nacional screen — useEstadoSalvo(empresa.id, 'simples', estadoInicial) —
// and the pure operations on it. Only normalized invoices are kept (never the file), trimmed to
// the fields this screen shows or the calculation reads, plus the person's choices. The last
// result is saved slimmed: the official requests and answers of each invoice stay in memory only.
import { lerHistorico, type Historico } from '../../lib/historico';
import { chavesCanceladas, identidade, separarRepetidas, soDigitos } from '../../lib/regras/notas';
import type {
  DadosMesEmpresa,
  EventoCancelamento,
  ItemNotaNfe,
  MesSimples,
  NotaDigitadaSimples,
  NotaLida,
  NotaSimples,
  RespostaSimplesOficial,
} from '../../lib/tipos';

/** An invoice (or a typed value) as this screen keeps it. */
export type NotaGuardada = NotaSimples & {
  /** the value was typed on this screen (the file had none) */
  valorDigitado?: boolean;
  /** the month was typed on this screen (the file had none) */
  competenciaDigitada?: boolean;
  /** the person took this invoice out of the calculation ("Tirar do cálculo") */
  tiradaPorVoce?: boolean;
};

export type NotaDeArquivo = Extract<NotaGuardada, { tipo: NotaLida['tipo'] }>;
export type NotaDigitada = Extract<NotaGuardada, { tipo: 'manual' }>;

export const ehDigitada = (n: NotaGuardada): n is NotaDigitada => n.tipo === 'manual';
export const ehDeArquivo = (n: NotaGuardada): n is NotaDeArquivo => n.tipo !== 'manual';

export interface ResultadoSalvo {
  /** ISO timestamp */
  calculadoEm: string;
  /** official database version used ("V0073 (09/11/2026)") */
  versaoBase: string | null;
  meses: MesSimples[];
  erros: { nota: string; erro: string }[];
  /** signature of the inputs of each month when it was calculated (see regras.ts assinaturaMes) */
  assinaturas: Record<string, string>;
  /** company data used for each month (the step-by-step explanation shows them) */
  entradas: Record<string, DadosMesEmpresa>;
  /** true when the official requests and answers were left out (saved copy) */
  enxuto?: boolean;
}

export interface EstadoSimples {
  versao: 1;
  notas: NotaGuardada[];
  /** access keys (soDigitos) of the cancellation events read, kept for invoices sent later */
  canceladas: string[];
  /** company data per competência */
  empresa: Record<string, DadosMesEmpresa>;
  /** also show months before 2027 with the 2027 rules (CBS and IBS) */
  simularReforma: boolean;
  /** sequence of the typed values ("manual-3") */
  seqDigitadas: number;
  resultado: ResultadoSalvo | null;
  /** month summaries read by the Meses screen (lib/historico.ts) */
  historico?: Historico;
}

export const estadoInicial = (): EstadoSimples => ({
  versao: 1,
  notas: [],
  canceladas: [],
  empresa: {},
  simularReforma: true,
  seqDigitadas: 0,
  resultado: null,
});

const ehObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A month of a saved result with every part the screen reads (a backup edited by hand may lack some). */
const mesValido = (m: unknown): m is MesSimples =>
  ehObjeto(m) &&
  typeof m.competencia === 'string' &&
  COMPETENCIA.test(m.competencia) &&
  Array.isArray(m.notas) &&
  typeof m.receitaTotal === 'string' &&
  Array.isArray(m.pendencias) &&
  m.pendencias.every((p) => typeof p === 'string') &&
  Array.isArray(m.foraDoCalculo) &&
  m.foraDoCalculo.every(ehObjeto) &&
  (m.das == null || (ehObjeto(m.das) && Array.isArray(m.das.linhas) && ehObjeto(m.das.porTributo))) &&
  (m.reforma == null || ehObjeto(m.reforma));

/** A saved result the screen can show whole. */
export const resultadoValido = (r: unknown): r is ResultadoSalvo =>
  ehObjeto(r) && typeof r.calculadoEm === 'string' && Array.isArray(r.meses) && r.meses.every(mesValido) && Array.isArray(r.erros) && ehObjeto(r.assinaturas) && ehObjeto(r.entradas);

const historicoValido = (h: unknown): boolean =>
  ehObjeto(h) && Array.isArray(h.meses) && h.meses.every((m) => ehObjeto(m) && typeof m.competencia === 'string' && COMPETENCIA.test(m.competencia));

/** Already in the current shape (kept as is, so unchanged parts keep their identity); a malformed part goes through normalizarEstado. */
export const ehEstadoAtual = (d: unknown): d is EstadoSimples =>
  ehObjeto(d) &&
  d.versao === 1 &&
  Array.isArray(d.notas) &&
  Array.isArray(d.canceladas) &&
  ehObjeto(d.empresa) &&
  typeof d.simularReforma === 'boolean' &&
  typeof d.seqDigitadas === 'number' &&
  'resultado' in d &&
  (d.resultado === null || resultadoValido(d.resultado)) &&
  (d.historico === undefined || historicoValido(d.historico));

/** Saved data of any earlier shape → the current one (missing parts take their defaults). */
export function normalizarEstado(d: unknown): EstadoSimples {
  const base = estadoInicial();
  if (!ehObjeto(d)) return base;
  const notas = Array.isArray(d.notas) ? (d.notas.filter((n) => ehObjeto(n) && typeof n.id === 'string' && typeof n.tipo === 'string') as NotaGuardada[]) : [];
  const empresa: Record<string, DadosMesEmpresa> = {};
  if (ehObjeto(d.empresa)) {
    for (const [mes, v] of Object.entries(d.empresa)) {
      if (!ehObjeto(v)) continue;
      empresa[mes] = {
        rbt12: typeof v.rbt12 === 'string' ? v.rbt12 : '',
        folha12: typeof v.folha12 === 'string' ? v.folha12 : '',
        ...(typeof v.sublimiteExcedido === 'boolean' ? { sublimiteExcedido: v.sublimiteExcedido } : {}),
      };
    }
  }
  const r = d.resultado;
  // older results lack erros/assinaturas/entradas: defaults; anything malformed is dropped (never a crash)
  const r0 = ehObjeto(r) ? { erros: [], assinaturas: {}, entradas: {}, versaoBase: null, ...r } : null;
  const resultado = resultadoValido(r0) ? r0 : null;
  const historico = lerHistorico(d);
  return {
    ...base,
    notas,
    canceladas: Array.isArray(d.canceladas) ? d.canceladas.filter((c): c is string => typeof c === 'string') : [],
    empresa,
    simularReforma: typeof d.simularReforma === 'boolean' ? d.simularReforma : true,
    seqDigitadas: typeof d.seqDigitadas === 'number' ? d.seqDigitadas : 0,
    resultado,
    ...(historico ? { historico } : {}),
  };
}

// ── Invoices ────────────────────────────────────────────────────────────────

/** Fields of POST /api/notas kept: what the table shows and what /api/simples/calcular reads. */
const CAMPOS_NOTA = [
  'id', 'arquivo', 'origem', 'tipo', 'numero', 'serie', 'chave', 'competencia', 'dataEmissao', 'avisos', 'avisosSimples',
  'ignorar', 'substitui', 'valor', 'atividade', 'sugestao', 'valorServico', 'descontoIncondicionado', 'descricao', 'itemLc116',
  'cTribNac', 'nbs', 'tribISSQN', 'tpRetISSQN', 'tpBM', 'issAliquota', 'issValor', 'opSimpNac', 'regApTribSN', 'regApIBSCBSSN',
  'cClassTrib', 'exportacao', 'crt',
] as const;
const CAMPOS_ITEM = ['numero', 'descricao', 'ncm', 'cfop', 'cClassTrib', 'valor', 'icmsSt', 'exportacao'] as const;

const pessoa = (p: NotaLida['prestador']) => (p ? { ...(p.doc ? { doc: p.doc } : {}), ...(p.nome ? { nome: p.nome } : {}) } : null);

/** The invoice read, without the raw groups only the regime regular uses (rtc, ibscbs, servico…). */
export function guardarNota(n: NotaLida): NotaGuardada {
  const out: Record<string, unknown> = {};
  for (const k of CAMPOS_NOTA) if (n[k] !== undefined) out[k] = n[k];
  out.prestador = pessoa(n.prestador);
  out.tomador = pessoa(n.tomador);
  out.avisos = Array.isArray(n.avisos) ? n.avisos : [];
  out.avisosSimples = Array.isArray(n.avisosSimples) ? n.avisosSimples : [];
  if (Array.isArray(n.itens)) {
    out.itens = n.itens.map((it) => {
      const i: Record<string, unknown> = {};
      for (const k of CAMPOS_ITEM) if (it[k] !== undefined) i[k] = it[k];
      return i as unknown as ItemNotaNfe;
    });
  }
  return out as unknown as NotaGuardada;
}

/**
 * Upload callback: adds the new invoices (the same invoice in another file counts once: id,
 * access key, or issuer + number when one of the two has no key), remembers the cancellation
 * events (they also cancel invoices sent later) and counts the invoices this batch marks as
 * cancelled. The exclusion itself is decided by regras.ts motivosDasNotas.
 */
export function receberNotas(
  e: EstadoSimples,
  notas: NotaLida[],
  eventos: EventoCancelamento[] = [],
): { estado: EstadoSimples; lidas: number; repetidas: number; canceladas: number } {
  const antes = new Set(e.canceladas);
  const canceladas = [...new Set([...e.canceladas, ...chavesCanceladas(eventos)])];
  const conhecidas = e.notas.filter(ehDeArquivo).map((n) => identidade(n as Partial<NotaLida>));
  const { novas, repetidas } = separarRepetidas(notas, conhecidas);
  const ids = new Set(novas.map((x) => x.nota.id));
  const lista = [...e.notas, ...novas.map((x) => guardarNota(x.nota))];
  const todas = new Set(canceladas);
  let marcadas = 0;
  for (const n of lista) {
    if (!ehDeArquivo(n)) continue;
    const c = soDigitos(n.chave);
    if (c && todas.has(c) && (!antes.has(c) || ids.has(n.id))) marcadas++;
  }
  return { estado: { ...e, notas: lista, canceladas }, lidas: novas.length, repetidas, canceladas: marcadas };
}

/** A value typed by hand ("Prefiro digitar os valores"). */
export function adicionarDigitada(
  e: EstadoSimples,
  d: { competencia: string; valor: string; atividade: string; issRetido: boolean; descricao?: string },
): { estado: EstadoSimples; nota: NotaDigitadaSimples } {
  const seq = e.seqDigitadas + 1;
  const nota: NotaDigitadaSimples = { id: `manual-${seq}`, tipo: 'manual', origem: 'Digitado', ...d };
  return { estado: { ...e, notas: [...e.notas, nota], seqDigitadas: seq }, nota };
}

export function mudarNota(e: EstadoSimples, id: string, mudar: (n: NotaGuardada) => NotaGuardada): EstadoSimples {
  return { ...e, notas: e.notas.map((n) => (n.id === id ? mudar(n) : n)) };
}

export function removerNotas(e: EstadoSimples, ids: Iterable<string>): EstadoSimples {
  const fora = new Set(ids);
  return { ...e, notas: e.notas.filter((n) => !fora.has(n.id)) };
}

// ── Result ──────────────────────────────────────────────────────────────────

/** Only what the screen reads of an official answer (the full one can be several KB per invoice). */
function enxugarResposta(r: RespostaSimplesOficial | null | undefined): RespostaSimplesOficial {
  if (!r) return {};
  const out: RespostaSimplesOficial = {};
  if (r.total) out.total = { vRBSNtot: r.total.vRBSNtot, vCBSSNtot: r.total.vCBSSNtot, vIBSSNtot: r.total.vIBSSNtot, totalTributos: r.total.totalTributos };
  if (r.errors) out.errors = r.errors;
  if (r.detail) out.detail = r.detail;
  if (Array.isArray(r.objetos)) {
    out.objetos = r.objetos.map((o) => ({
      nObj: o.nObj,
      estadoItem: o.estadoItem,
      motivoEstado: o.motivoEstado ?? null,
      erros: o.erros,
      tribCalc: o.tribCalc ? { pCBSSN: o.tribCalc.pCBSSN, pIBSSN: o.tribCalc.pIBSSN, vCBSSN: o.tribCalc.vCBSSN, vIBSSN: o.tribCalc.vIBSSN } : null,
    }));
  }
  return out;
}

/** Copy of the result to save: without the requests and the rate line sent to the official calculator. */
export function enxugarResultado(r: ResultadoSalvo): ResultadoSalvo {
  return {
    ...r,
    enxuto: true,
    meses: r.meses.map((m) => {
      const of = m.reforma?.oficial;
      if (!m.reforma || !of) return m;
      return {
        ...m,
        reforma: {
          ...m.reforma,
          oficial: {
            linhaAliquotas: null,
            total: of.total,
            resultados: of.resultados.map((x) => ({ nota: x.nota, status: x.status, requisicao: null, resposta: enxugarResposta(x.resposta) })),
          },
        },
      };
    }),
  };
}
