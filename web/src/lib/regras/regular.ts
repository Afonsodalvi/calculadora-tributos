// Client rules of the regime regular screen, ported from public/js/regular.js (same behaviour).
import { brl } from '../formato';
import type { AliquotasNominais, ItemOperacao, NotaLida, ObjetoRoc, OperacaoRegular, ResultadoRegular, IdentidadeNota } from '../tipos';
import { soDigitos } from './notas';

/** tpDoc → name of the document. */
export const TIPOS_DOC: Record<number, string> = { 55: 'NF-e', 65: 'NFC-e', 91: 'NFS-e' };

/** Item states of the official answer, in plain words. */
export const ESTADOS_ITEM: Record<string, string> = {
  CALCULADO: 'Calculado',
  CALCULO_SIMULADO: 'Calculado com as alíquotas informadas',
  INCONSISTENCIA_ENTRADA: 'Dados da nota inconsistentes',
  NAO_IMPLEMENTADO: 'Situação ainda não tratada pela calculadora oficial',
  FALHA_TECNICA: 'Falha técnica',
};

/** Classification used when the invoice brings none (tributação integral). */
export const CLASSIFICACAO_PADRAO = '000001';

/** Operation dated 2027 or later (the official table has no rates: they must be informed). */
export const desde2027 = (o: { data?: string | null }): boolean => /^\d{4}-/.test(o.data ?? '') && (o.data ?? '') >= '2027';

/** The item has an Imposto Seletivo rate (ad valorem or ad rem). */
export const temAliquotaIS = (it: Pick<ItemOperacao, 'aliquotasIS'>): boolean => Boolean(it.aliquotasIS?.adValorem || it.aliquotasIS?.adRem);

/** Only what /calcular reads (display fields stay on the screen; the request stays small). */
export const CAMPOS_OP = ['notaId', 'numero', 'tipo', 'data', 'municipio', 'uf', 'tpDoc', 'gCompraGov'] as const;
export const CAMPOS_ITEM = ['numero', 'ncm', 'nbs', 'cst', 'cClassTrib', 'baseCalculo', 'quantidade', 'unidade', 'impostoSeletivo', 'tributacaoRegular', 'gComponentesBC', 'aliquotasIS'] as const;

export const escolher = <T extends object>(o: T, campos: readonly string[]): Partial<T> =>
  Object.fromEntries(campos.filter((k) => (o as Record<string, unknown>)[k] != null).map((k) => [k, (o as Record<string, unknown>)[k]])) as Partial<T>;

/** Operation slimmed to CAMPOS_OP / CAMPOS_ITEM, as sent to /api/regime-regular/calcular. */
export const enxugarOperacao = (op: OperacaoRegular): Partial<OperacaoRegular> => ({ ...escolher(op, CAMPOS_OP), itens: op.itens.map((it) => escolher(it, CAMPOS_ITEM) as ItemOperacao) });

/**
 * Operation from /preparar with what the screen keeps of its invoice (identity for repeats,
 * issuer for the "outro CNPJ" rule, keys for cancellations and replacements, reading warnings).
 */
export function completarOperacao(op: OperacaoRegular, n: NotaLida, idn: IdentidadeNota): OperacaoRegular {
  return {
    ...op,
    identidade: idn,
    emitente: n.prestador?.nome ?? null,
    emitenteDoc: soDigitos(n.prestador?.doc),
    destinatario: n.tomador?.nome ?? null,
    arquivo: n.arquivo ?? null,
    chave: idn.chave,
    substitui: soDigitos(n.substitui),
    ignorarNota: n.ignorar ?? null,
    avisos: [...(n.avisos ?? []), ...(op.avisos ?? [])],
  };
}

/** Operation typed by hand ("Prefiro digitar uma operação"). */
export function operacaoDigitada(d: {
  seq: number;
  data: string;
  tpDoc: number | null;
  municipio: number;
  servico: boolean;
  codigo: string | null;
  cClassTrib: string;
  valor: string;
  descricao: string | null;
}): OperacaoRegular {
  return {
    notaId: `manual-${d.seq}`,
    tipo: 'Digitado',
    numero: null,
    tpDoc: d.tpDoc,
    data: d.data,
    municipio: d.municipio,
    origem: { data: 'digitada', municipio: 'escolhido' },
    avisos: [],
    itens: [{ numero: 1, descricao: d.descricao, [d.servico ? 'nbs' : 'ncm']: d.codigo, cst: d.cClassTrib.slice(0, 3), cClassTrib: d.cClassTrib, baseCalculo: d.valor, quantidade: '1', unidade: 'UN' }],
  };
}

/** Review order: by date of the taxable event (also use it for the result table). */
export const ordenarPorData = <O extends { data?: string | null }>(ops: O[]): O[] => [...ops].sort((a, b) => String(a.data).localeCompare(String(b.data)));

/**
 * Checks before calculating, in the old order. Returns the first problem (message + where to take
 * the person) or null when everything is ready.
 */
export function verificarAntesDeCalcular(ativas: OperacaoRegular[], aliquotas: Partial<AliquotasNominais>): { mensagem: string; alvo: 'notas' | 'municipio' | 'aliquotas' | 'aliquota-is'; operacoes: string[] } | null {
  if (!ativas.length) return { mensagem: 'Nenhuma nota para calcular.', alvo: 'notas', operacoes: [] };
  const semMunicipio = ativas.filter((o) => !o.municipio);
  if (semMunicipio.length) return { mensagem: 'Escolha o município do IBS de todas as notas (coluna "Local do IBS").', alvo: 'municipio', operacoes: semMunicipio.map((o) => o.notaId) };
  if (ativas.some(desde2027) && !(aliquotas.cbs && aliquotas.ibsEstadual && aliquotas.ibsMunicipal)) {
    return { mensagem: 'A partir de 2027 informe as alíquotas de CBS, IBS estadual e IBS municipal (passo 2).', alvo: 'aliquotas', operacoes: ativas.filter(desde2027).map((o) => o.notaId) };
  }
  const semIS = ativas.filter((o) => desde2027(o) && o.itens.some((it) => it.impostoSeletivo && !temAliquotaIS(it)));
  if (semIS.length) return { mensagem: 'A partir de 2027 informe a alíquota do Imposto Seletivo de cada item com IS (coluna "Itens e classificação").', alvo: 'aliquota-is', operacoes: semIS.map((o) => o.notaId) };
  return null;
}

/** Nominal rates to send: only when CBS is filled (old rule: `aliquotas: a.cbs ? a : null`). */
export const aliquotasParaEnvio = (a: Partial<AliquotasNominais>): AliquotasNominais | null => (a.cbs ? (a as AliquotasNominais) : null);

/** Item problems of one result ("Item 2: Dados da nota inconsistentes — REG-005: …"). */
export function problemasDoResultado(x: ResultadoRegular): string[] {
  return (x.resposta?.objetos ?? [])
    .filter((o: ObjetoRoc) => o.erros?.length || !['CALCULADO', 'CALCULO_SIMULADO'].includes(o.estadoItem ?? ''))
    .map((o) => `Item ${o.nObj}: ${ESTADOS_ITEM[o.estadoItem ?? ''] ?? o.estadoItem}${o.erros?.length ? ` — ${o.erros.map((e) => `${e.code}: ${e.detail}`).join(' ')}` : ''}`);
}

/** Errors of a result that was not calculated (status != 200). */
export function errosDoResultado(x: ResultadoRegular): { antesDe2026: boolean; erros: string } {
  const erros = (x.resposta?.errors ?? []).map((e) => `${e.code}: ${e.detail}`).join(' ') || x.resposta?.detail || `HTTP ${x.status}`;
  return { antesDe2026: Boolean(x.data && x.data < '2026-01-01'), erros };
}
export const MSG_ANTES_DE_2026 = 'A CBS e o IBS só existem a partir de 2026; esta nota é anterior e não tem esses tributos.';

/**
 * Compares the official result with the values the invoice already printed (when present):
 * null = nothing to compare; [] = matches; else the differences ("CBS na nota R$ 9,50, oficial R$ 9,60").
 */
export function conferenciaComNota(op: Pick<OperacaoRegular, 'itens'> | undefined, x: ResultadoRegular): string[] | null {
  const objs = x.resposta?.objetos ?? [];
  const difs: string[] = [];
  let conferidos = 0;
  for (const it of op?.itens ?? []) {
    const d = it.declarado;
    const o = objs.find((ob) => ob.nObj === it.numero)?.tribCalc?.IBSCBS?.gIBSCBS;
    if (!d || !o) continue;
    const pares: [string, unknown, unknown][] = [
      ['CBS', d.vCBS, o.gCBS?.vCBS],
      ['IBS estadual', d.vIBSUF, o.gIBSUF?.vIBSUF],
      ['IBS municipal', d.vIBSMun, o.gIBSMun?.vIBSMun],
    ];
    for (const [nome, decl, calc] of pares) {
      if (decl == null || calc == null) continue;
      conferidos++;
      if (Number(decl) !== Number(calc)) difs.push(`${nome} na nota ${brl(decl as string)}, oficial ${brl(calc as string)}`);
    }
  }
  return conferidos ? difs : null;
}
