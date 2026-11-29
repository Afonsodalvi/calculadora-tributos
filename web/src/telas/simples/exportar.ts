// Spreadsheets for the accountant (lib/csv: UTF-8 with BOM, ';', decimal comma): one line per
// invoice, and one line per month with the DAS by tribute, the due date and the reform figures.
import type { ColunaCsv } from '../../lib/csv';
import { mesNumerico } from '../../lib/formato';
import { TRIBUTOS } from '../../lib/regras/simples';
import type { AtividadeSimples, DadosMesEmpresa, MesSimples, Tributo } from '../../lib/tipos';
import { ehDeArquivo, ehDigitada, type NotaGuardada, type ResultadoSalvo } from './estado';
import { dasIncompleto, dasVazio, pendenciasDeAcao, type SituacaoMesResultado } from './regras';

export interface LinhaNotaCsv {
  nota: NotaGuardada;
  motivo: string | null;
  atividade: string;
  anexo: string;
  cbs: string | null;
  ibs: string | null;
}

/** Per invoice: the line of the DAS it went into (anexo) and its CBS/IBS from the official calculator. */
export function linhasNotasCsv(notas: NotaGuardada[], motivos: Map<string, string | null>, atividades: AtividadeSimples[], resultado: ResultadoSalvo | null): LinhaNotaCsv[] {
  const nomes = new Map(atividades.map((a) => [a.id, a.nome]));
  const anexo = new Map<string, string>();
  const cbsIbs = new Map<string, { cbs: string | null; ibs: string | null }>();
  for (const m of resultado?.meses ?? []) {
    for (const l of m.das?.linhas ?? []) for (const id of l.notas) anexo.set(id, l.anexo ? `${l.anexo} (${l.faixa}ª faixa)` : 'não tributável');
    for (const r of m.reforma?.oficial?.resultados ?? []) {
      if (r.status !== 200) continue;
      const t = r.resposta.total;
      cbsIbs.set(r.nota, { cbs: t?.vCBSSNtot != null ? String(t.vCBSSNtot) : null, ibs: t?.vIBSSNtot != null ? String(t.vIBSSNtot) : null });
    }
  }
  const ordem = [...notas].sort((a, b) => (a.competencia ?? '').localeCompare(b.competencia ?? '') || String(ehDeArquivo(a) ? (a.numero ?? '') : '').localeCompare(String(ehDeArquivo(b) ? (b.numero ?? '') : ''), 'pt-BR', { numeric: true }));
  return ordem.map((nota) => ({
    nota,
    motivo: motivos.get(nota.id) ?? null,
    atividade: nota.atividade ? (nomes.get(nota.atividade) ?? nota.atividade) : '',
    anexo: anexo.get(nota.id) ?? '',
    cbs: cbsIbs.get(nota.id)?.cbs ?? null,
    ibs: cbsIbs.get(nota.id)?.ibs ?? null,
  }));
}

const deArquivo = <T>(f: (n: Extract<NotaGuardada, { tipo: 'NFS-e' | 'NF-e' | 'NFC-e' }>) => T) => (l: LinhaNotaCsv): T | null => (ehDeArquivo(l.nota) ? f(l.nota) : null);

export const COLUNAS_NOTAS: ColunaCsv<LinhaNotaCsv>[] = [
  { titulo: 'Competência', valor: (l) => (l.nota.competencia ? mesNumerico(l.nota.competencia) : '') },
  { titulo: 'Tipo', valor: (l) => (ehDigitada(l.nota) ? 'Digitado' : l.nota.tipo) },
  { titulo: 'Número', valor: deArquivo((n) => n.numero ?? '') },
  { titulo: 'Série', valor: deArquivo((n) => n.serie ?? '') },
  { titulo: 'Chave de acesso', tipo: 'codigo', valor: deArquivo((n) => n.chave ?? '') },
  { titulo: 'Data de emissão', tipo: 'data', valor: deArquivo((n) => n.dataEmissao ?? '') },
  { titulo: 'Emitente', valor: deArquivo((n) => n.prestador?.nome ?? '') },
  { titulo: 'CNPJ/CPF do emitente', tipo: 'codigo', valor: deArquivo((n) => n.prestador?.doc ?? '') },
  { titulo: 'Tomador', valor: deArquivo((n) => n.tomador?.nome ?? '') },
  { titulo: 'CNPJ/CPF do tomador', tipo: 'codigo', valor: deArquivo((n) => n.tomador?.doc ?? '') },
  { titulo: 'Valor (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.nota.valor },
  { titulo: 'Atividade no Simples', valor: (l) => l.atividade },
  { titulo: 'Anexo', valor: (l) => l.anexo },
  { titulo: 'No cálculo', valor: (l) => !l.motivo },
  { titulo: 'Motivo de ficar fora', valor: (l) => l.motivo ?? '' },
  { titulo: 'ISS retido', valor: (l) => (ehDigitada(l.nota) ? l.nota.issRetido : l.nota.tpRetISSQN === '2' || l.nota.tpRetISSQN === '3') },
  { titulo: 'CBS da nota (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.cbs },
  { titulo: 'IBS da nota (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.ibs },
  { titulo: 'Arquivo', valor: (l) => (ehDeArquivo(l.nota) ? l.nota.arquivo : 'digitado na tela') },
];

const SITUACAO: Record<SituacaoMesResultado, string> = {
  atual: 'calculado',
  guardado: 'calculado (as notas saíram da lista depois)',
  desatualizado: 'desatualizado (os dados mudaram depois do cálculo)',
  'sem-calculo': 'sem cálculo',
};
const ORDEM_TRIBUTOS: Tributo[] = ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CPP', 'ICMS', 'IPI', 'ISS', 'CBS', 'IBS'];

export interface LinhaResumoCsv {
  mes: MesSimples;
  situacao: SituacaoMesResultado;
  dados: DadosMesEmpresa | undefined;
}

export function linhasResumoCsv(resultado: ResultadoSalvo | null, situacoes: Map<string, SituacaoMesResultado>): LinhaResumoCsv[] {
  return (resultado?.meses ?? []).map((mes) => ({ mes, situacao: situacoes.get(mes.competencia) ?? 'desatualizado', dados: resultado?.entradas[mes.competencia] }));
}

const juntarLinhas = (m: MesSimples, f: (l: NonNullable<MesSimples['das']>['linhas'][number]) => string | null): string =>
  (m.das?.linhas ?? []).map(f).filter(Boolean).join(' | ');

export const COLUNAS_RESUMO: ColunaCsv<LinhaResumoCsv>[] = [
  { titulo: 'Competência', valor: (l) => mesNumerico(l.mes.competencia) },
  { titulo: 'Situação', valor: (l) => (l.mes.das && !dasVazio(l.mes) ? (dasIncompleto(l.mes) ? 'DAS incompleto' : SITUACAO[l.situacao]) : 'com pendências') },
  { titulo: 'Notas no cálculo', tipo: 'inteiro', valor: (l) => l.mes.notas.length },
  { titulo: 'Receita do mês (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.mes.das?.receita ?? l.mes.receitaTotal },
  { titulo: 'Não tributável (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.mes.das?.naoTributavel ?? null },
  { titulo: 'RBT12 (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.dados?.rbt12 || null },
  { titulo: 'Folha 12 meses (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.dados?.folha12 || null },
  { titulo: 'Fator "r" (%)', valor: (l) => juntarLinhas(l.mes, (x) => (x.fatorR ? x.fatorR.replace('.', ',') : null)) },
  { titulo: 'Anexo e faixa', valor: (l) => juntarLinhas(l.mes, (x) => (x.anexo ? `${x.atividadeNome}: Anexo ${x.anexo}, ${x.faixa}ª faixa` : `${x.atividadeNome}: não tributável`)) },
  { titulo: 'Alíquota efetiva (%)', valor: (l) => juntarLinhas(l.mes, (x) => (x.aliquotaEfetiva ? x.aliquotaEfetiva.replace('.', ',') : null)) },
  { titulo: 'Alíquota média do mês (%)', tipo: 'percentual', valor: (l) => l.mes.das?.aliquotaMedia ?? null },
  ...ORDEM_TRIBUTOS.map((t): ColunaCsv<LinhaResumoCsv> => ({ titulo: `${TRIBUTOS[t]} (R$)`, tipo: 'decimal', casas: 2, valor: (l) => (l.mes.das ? (l.mes.das.porTributo[t] ?? '0.00') : null) })),
  { titulo: 'DAS (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.mes.das?.total ?? null },
  { titulo: 'Vencimento', tipo: 'data', valor: (l) => l.mes.vencimento?.data ?? '' },
  { titulo: 'Motivo do vencimento', valor: (l) => l.mes.vencimento?.motivo ?? '' },
  { titulo: 'Simulação das regras de 2027', valor: (l) => (l.mes.reforma ? l.mes.reforma.simulacao : '') },
  { titulo: 'DAS com as regras de 2027 (R$)', tipo: 'decimal', casas: 2, valor: (l) => (l.mes.reforma ? (l.mes.reforma.das ?? l.mes.das)?.total : null) },
  { titulo: 'CBS dentro do DAS (R$)', tipo: 'decimal', casas: 2, valor: (l) => (l.mes.reforma ? ((l.mes.reforma.das ?? l.mes.das)?.porTributo.CBS ?? '0.00') : null) },
  { titulo: 'IBS dentro do DAS (R$)', tipo: 'decimal', casas: 2, valor: (l) => (l.mes.reforma ? ((l.mes.reforma.das ?? l.mes.das)?.porTributo.IBS ?? '0.00') : null) },
  { titulo: 'CBS das notas (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.mes.reforma?.oficial?.total.vCBSSN ?? null },
  { titulo: 'IBS das notas (R$)', tipo: 'decimal', casas: 2, valor: (l) => l.mes.reforma?.oficial?.total.vIBSSN ?? null },
  { titulo: 'Pendências', valor: (l) => pendenciasDeAcao(l.mes).join(' | ') },
];
