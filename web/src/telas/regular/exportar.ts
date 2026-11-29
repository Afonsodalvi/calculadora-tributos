// Spreadsheets for the accountant (E2): one line per item of every invoice (with the official
// values when calculated) and one line per month. lib/csv.ts writes them the way Excel in Portuguese
// opens them (BOM, ';', decimal comma).
import type { ColunaCsv } from '../../lib/csv';
import { mesNumerico } from '../../lib/formato';
import { ESTADOS_ITEM } from '../../lib/regras/regular';
import type { Decimal, ItemOperacao, ObjetoRoc, OperacaoRegular, ResultadoRegular, ResumoMesRegular } from '../../lib/tipos';
import { errosDoCalculo, textoErro } from './erros';

export interface LinhaItemCsv {
  op: OperacaoRegular;
  it: ItemOperacao;
  /** index of the item in op.itens */
  i: number;
  /** result of the operation in the last calculation (undefined when it was not sent) */
  x: ResultadoRegular | undefined;
  /** official object of this item */
  obj: ObjetoRoc | undefined;
  municipio: string | null;
}

/** One line per item, in the order of the review. */
export function linhasItens(ops: OperacaoRegular[], resultados: Map<string, ResultadoRegular>, nomes: Map<number, string>): LinhaItemCsv[] {
  return ops.flatMap((op) => {
    const x = op.ignorar ? undefined : resultados.get(op.notaId);
    return op.itens.map((it, i) => ({
      op,
      it,
      i,
      x,
      obj: x?.resposta?.objetos?.find((o) => o.nObj === it.numero) ?? x?.resposta?.objetos?.[i],
      municipio: op.municipio ? (nomes.get(op.municipio) ?? null) : null,
    }));
  });
}

const aliquota = (g: { gRed?: { pAliqEfet?: Decimal } } | undefined, nominal: Decimal | undefined): Decimal | undefined => g?.gRed?.pAliqEfet ?? nominal;

function resultadoDoItem(l: LinhaItemCsv): string {
  if (l.op.ignorar) return '';
  if (!l.x) return 'Não calculado ainda';
  if (l.x.status !== 200) return 'Não calculado';
  const e = l.obj?.estadoItem;
  return e ? (ESTADOS_ITEM[e] ?? e) : 'Não calculado';
}

function errosDoItem(l: LinhaItemCsv): string {
  if (!l.x) return '';
  return errosDoCalculo(l.x)
    .filter((e) => e.item === l.i || e.item == null)
    .map(textoErro)
    .join(' | ');
}

export const COLUNAS_ITENS: ColunaCsv<LinhaItemCsv>[] = [
  { titulo: 'Data do fato gerador', tipo: 'data', valor: (l) => l.op.data },
  { titulo: 'Mês', valor: (l) => (l.op.data ? mesNumerico(l.op.data.slice(0, 7)) : '') },
  { titulo: 'Documento', valor: (l) => l.op.tipo },
  { titulo: 'Número', valor: (l) => l.op.numero },
  { titulo: 'Chave de acesso', tipo: 'codigo', valor: (l) => l.op.chave },
  { titulo: 'Emitente', valor: (l) => l.op.emitente },
  { titulo: 'CNPJ ou CPF do emitente', tipo: 'codigo', valor: (l) => l.op.emitenteDoc },
  { titulo: 'Destinatário', valor: (l) => l.op.destinatario },
  { titulo: 'Arquivo', valor: (l) => l.op.arquivo },
  { titulo: 'Município do IBS (código IBGE)', tipo: 'inteiro', valor: (l) => l.op.municipio },
  { titulo: 'Município do IBS', valor: (l) => l.municipio },
  { titulo: 'Situação', valor: (l) => (l.op.ignorar ? `Fora do cálculo: ${l.op.ignorar}` : 'No cálculo') },
  { titulo: 'Item', tipo: 'inteiro', valor: (l) => l.it.numero },
  { titulo: 'Descrição', valor: (l) => l.it.descricao },
  { titulo: 'NCM', tipo: 'codigo', valor: (l) => l.it.ncm },
  { titulo: 'NBS', tipo: 'codigo', valor: (l) => l.it.nbs },
  { titulo: 'CST', tipo: 'codigo', valor: (l) => l.it.cst },
  { titulo: 'cClassTrib', tipo: 'codigo', valor: (l) => l.it.cClassTrib },
  { titulo: 'CST da tributação regular', tipo: 'codigo', valor: (l) => l.it.tributacaoRegular?.cst },
  { titulo: 'cClassTrib da tributação regular', tipo: 'codigo', valor: (l) => l.it.tributacaoRegular?.cClassTrib },
  { titulo: 'Imposto Seletivo na nota', valor: (l) => Boolean(l.it.impostoSeletivo) },
  { titulo: 'Base de cálculo informada', tipo: 'decimal', casas: 2, valor: (l) => l.it.baseCalculo },
  { titulo: 'Base de cálculo (oficial)', tipo: 'decimal', casas: 2, valor: (l) => l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.vBC },
  { titulo: 'Alíquota da CBS (%)', tipo: 'percentual', valor: (l) => aliquota(l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gCBS, l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gCBS?.pCBS) },
  { titulo: 'CBS', tipo: 'decimal', casas: 2, valor: (l) => l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gCBS?.vCBS },
  { titulo: 'Alíquota do IBS estadual (%)', tipo: 'percentual', valor: (l) => aliquota(l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gIBSUF, l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gIBSUF?.pIBSUF) },
  { titulo: 'IBS estadual', tipo: 'decimal', casas: 2, valor: (l) => l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gIBSUF?.vIBSUF },
  { titulo: 'Alíquota do IBS municipal (%)', tipo: 'percentual', valor: (l) => aliquota(l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gIBSMun, l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gIBSMun?.pIBSMun) },
  { titulo: 'IBS municipal', tipo: 'decimal', casas: 2, valor: (l) => l.obj?.tribCalc?.IBSCBS?.gIBSCBS?.gIBSMun?.vIBSMun },
  { titulo: 'Imposto Seletivo', tipo: 'decimal', casas: 2, valor: (l) => l.obj?.tribCalc?.IS?.vIS },
  { titulo: 'Resultado do item', valor: resultadoDoItem },
  { titulo: 'Erros', valor: errosDoItem },
];

export interface LinhaResumoCsv extends ResumoMesRegular {
  situacao: string;
}

export const COLUNAS_RESUMO: ColunaCsv<LinhaResumoCsv>[] = [
  { titulo: 'Mês', valor: (m) => mesNumerico(m.mes) },
  { titulo: 'Notas calculadas', tipo: 'inteiro', valor: (m) => m.notas },
  { titulo: 'Notas não calculadas', tipo: 'inteiro', valor: (m) => m.notasNaoCalculadas },
  { titulo: 'Itens não calculados', tipo: 'inteiro', valor: (m) => m.itensNaoCalculados },
  { titulo: 'Base de cálculo', tipo: 'decimal', casas: 2, valor: (m) => m.vBC },
  { titulo: 'CBS', tipo: 'decimal', casas: 2, valor: (m) => m.vCBS },
  { titulo: 'IBS estadual', tipo: 'decimal', casas: 2, valor: (m) => m.vIBSUF },
  { titulo: 'IBS municipal', tipo: 'decimal', casas: 2, valor: (m) => m.vIBSMun },
  { titulo: 'IBS', tipo: 'decimal', casas: 2, valor: (m) => m.vIBS },
  { titulo: 'Imposto Seletivo', tipo: 'decimal', casas: 2, valor: (m) => m.vIS },
  { titulo: 'Total (CBS + IBS + IS)', tipo: 'decimal', casas: 2, valor: (m) => m.total },
  { titulo: 'Situação', valor: (m) => m.situacao },
];

/** One line per month; `velho(mes)` = the month's invoices changed after the calculation. */
export function linhasResumo(resumo: ResumoMesRegular[], velho: (mes: string) => boolean): LinhaResumoCsv[] {
  return resumo.map((m) => ({
    ...m,
    situacao: velho(m.mes)
      ? 'Desatualizado: as notas do mês mudaram depois do cálculo'
      : m.mes < '2026-01'
        ? 'Antes de 2026: sem CBS e IBS'
        : m.notasNaoCalculadas || m.itensNaoCalculados
          ? 'Total incompleto'
          : 'Calculado',
  }));
}
