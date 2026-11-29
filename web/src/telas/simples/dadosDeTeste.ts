// Invented data for the tests of the Simples screen (no real company, CNPJ or invoice). The month
// answers keep the shape of POST /api/simples/calcular (src/simples/calculo.js); MES_2027_02 is a
// real answer of the local server for an invented NFS-e (R$ 12.000,00, ISS retido, RBT12 150.000).
import { vencimentoDas } from '../../lib/datas';
import { somarLista } from '../../lib/decimal';
import type { AtividadeSimples, DadosMesEmpresa, Empresa, MesSimples, NotaLida, SimplesCalcularResposta, SimplesInfo } from '../../lib/tipos';

export const EMPRESA: Empresa = {
  id: '5c1f9a2e-0d7b-4c33-9e61-2a7d4b8c1f00',
  nome: 'Oficina Exemplo Ltda',
  cnpj: '11222333000181',
  regime: 'simples',
  criadaEm: '2026-01-02T10:00:00.000Z',
  atualizadaEm: '2026-01-02T10:00:00.000Z',
};
export const CNPJ_OUTRA = '44555666000172';

export const ATIVIDADES: AtividadeSimples[] = [
  { id: 'servicos-iii', grupo: 'Serviços', nome: 'Serviços do Anexo III (com ISS)', exemplos: 'manutenção, instalação', cAtivSN: '07', das: { anexo: 'III' }, tipo: 'servico' },
  { id: 'servicos-fator-r', grupo: 'Serviços', nome: 'Serviços sujeitos ao Fator "r" (Anexo III ou V)', exemplos: 'consultoria, engenharia', cAtivSN: '09', das: { anexo: 'V', anexoFatorR: 'III' }, tipo: 'servico' },
  { id: 'comercio', grupo: 'Mercadorias', nome: 'Revenda de mercadorias (comércio) — Anexo I', exemplos: 'loja, mercado', cAtivSN: '01', das: { anexo: 'I' }, tipo: 'mercadoria' },
  { id: 'nao-tributavel', grupo: 'Outros', nome: 'Operação que não é receita tributável', exemplos: 'remessa, devolução', cAtivSN: '00', das: null, tipo: 'mercadoria' },
];

export const INFO: SimplesInfo = {
  atividades: ATIVIDADES,
  periodos: [
    { id: 'lc123-lc155-2018-2026', inicio: '2018-01', fim: '2026-12' },
    { id: 'lc214-2027-2028', inicio: '2027-01', fim: '2028-12' },
    { id: 'lc214-2033-em-diante', inicio: '2033-01', fim: null },
  ],
};

/** An NFS-e as POST /api/notas returns it (only the fields this screen reads). */
export function nfse(p: {
  numero: string;
  mes: string | null;
  valor?: string | null;
  doc?: string;
  nome?: string;
  tomador?: string;
  chave?: string;
  substitui?: string | null;
  retido?: boolean;
  atividade?: string | null;
  ignorar?: string | null;
}): NotaLida {
  const chave = p.chave ?? `3550308221${(p.doc ?? EMPRESA.cnpj) as string}${p.numero.padStart(13, '0')}2702123456789`.slice(0, 50).padEnd(50, '0');
  return {
    id: chave,
    arquivo: `nfse-${p.numero}.xml`,
    origem: 'XML NFS-e',
    tipo: 'NFS-e',
    numero: p.numero,
    serie: '1',
    chave,
    competencia: p.mes,
    dataEmissao: p.mes ? `${p.mes}-10` : null,
    prestador: { doc: p.doc ?? EMPRESA.cnpj, nome: p.nome ?? 'EXEMPLO SERVICOS LTDA' },
    tomador: { doc: '22333444000106', nome: p.tomador ?? 'CLIENTE EXEMPLO LTDA' },
    avisos: [],
    avisosSimples: [],
    ignorar: p.ignorar ?? null,
    substitui: p.substitui ?? null,
    valor: p.valor === undefined ? '1000.00' : p.valor,
    atividade: p.atividade === undefined ? 'servicos-iii' : p.atividade,
    sugestao: { atividade: 'servicos-iii', curto: 'código de serviço 01.01', motivo: 'O código de serviço 01.01 (análise e desenvolvimento de sistemas) é do Anexo III.' },
    cTribNac: '010101',
    descricao: 'Desenvolvimento de sistema sob encomenda',
    nbs: '115011000',
    tribISSQN: '1',
    tpRetISSQN: p.retido ? '2' : '1',
    opSimpNac: '3',
    regApTribSN: '1',
    regApIBSCBSSN: '1',
    cClassTrib: '000001',
  };
}

/** Real answer of the local server (official request/answer trimmed) for an invented NFS-e. */
export const MES_2027_02: MesSimples = {
  competencia: '2027-02',
  vencimento: {
    data: '2027-03-22',
    ajustado: true,
    motivo: 'Os dias 20/03/2027 (sábado) e 21/03/2027 (domingo) não têm expediente bancário. O vencimento passa para o dia útil seguinte, 22/03/2027 (Resolução CGSN nº 140/2018, art. 40, § 3º).',
  },
  notas: ['nota-114'],
  receitaTotal: '12000.00',
  pendencias: [],
  foraDoCalculo: [],
  das: {
    linhas: [
      {
        atividade: 'servicos-iii',
        atividadeNome: 'Serviços do Anexo III (com ISS)',
        notas: ['nota-114'],
        receita: '12000.00',
        anexo: 'III',
        faixa: 1,
        aliquotaNominal: '6.00',
        parcelaDeduzir: '0.00',
        aliquotaEfetiva: '6.000000',
        aliquotaAplicada: '3.990000',
        fatorR: null,
        tetoIssAplicado: false,
        flags: { issRetido: true, issForaDoSimples: false, issNaoIncide: false, issIsento: false, exportacao: false, icmsSt: false },
        tributos: {
          IRPJ: { percentual: '0.240000', valor: '28.80' },
          CSLL: { percentual: '0.210000', valor: '25.20' },
          CBS: { percentual: '0.925800', valor: '111.10' },
          CPP: { percentual: '2.604000', valor: '312.48' },
          IBS: { percentual: '0.010200', valor: '1.22' },
        },
        excluidos: [{ tributo: 'ISS', motivo: 'ISS retido pelo tomador do serviço' }],
        total: '478.80',
        avisos: [],
        periodo: 'lc214-2027-2028',
      },
    ],
    total: '478.80',
    receita: '12000.00',
    naoTributavel: '0.00',
    porTributo: { IRPJ: '28.80', CSLL: '25.20', CBS: '111.10', CPP: '312.48', IBS: '1.22' },
    aliquotaMedia: '3.99',
  },
  reforma: {
    simulacao: false,
    competenciaCalculo: '2027-02',
    oficial: {
      linhaAliquotas: { anexoIII: { faixa: 1 } },
      resultados: [
        {
          nota: 'nota-114',
          requisicao: { id: 'nota-nota-114', tpDoc: '91' },
          status: 200,
          resposta: {
            objetos: [{ nObj: 1, estadoItem: 'CALCULADO', tribCalc: { pCBSSN: '0.93', vCBSSN: '111.60', pIBSSN: '0.01', vIBSSN: '1.20' } }],
            total: { vRBSNtot: '12000.00', vCBSSNtot: '111.60', vIBSSNtot: '1.20', totalTributos: '112.80' },
          },
        },
      ],
      total: { vCBSSN: '111.60', vIBSSN: '1.20', totalTributos: '112.80', vRBSN: '12000.00' },
    },
  },
};

const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * A small stand-in for POST /api/simples/calcular: same answer shape and the same pending and
 * exclusion messages; the DAS is 6% of the month's revenue (3,99% with ISS retained), split
 * between IRPJ and CPP, so the screen tests do not depend on the official tables.
 */
export function responderCalculo(pedido: { notas: Record<string, unknown>[]; empresa: Record<string, DadosMesEmpresa>; simularReforma: boolean }): SimplesCalcularResposta {
  const erros: SimplesCalcularResposta['erros'] = [];
  const porMes = new Map<string, { lista: Record<string, unknown>[]; fora: { nota: string; motivo: string }[] }>();
  for (const n of pedido.notas) {
    const nome = n.tipo === 'manual' ? 'digitada' : `nº ${String(n.numero ?? n.id)}`;
    const mes = String(n.competencia ?? '');
    if (!COMPETENCIA.test(mes)) {
      erros.push({ nota: String(n.id), erro: `Nota ${nome} sem mês de competência válido: não entrou no cálculo.` });
      continue;
    }
    const m = porMes.get(mes) ?? { lista: [], fora: [] };
    porMes.set(mes, m);
    if (n.ignorar) m.fora.push({ nota: String(n.id), motivo: `Nota ${nome} fora do cálculo: ${String(n.ignorar)}` });
    else m.lista.push(n);
  }
  const meses: MesSimples[] = [];
  for (const [competencia, { lista, fora }] of [...porMes.entries()].sort()) {
    const v = vencimentoDas(competencia);
    const mes: MesSimples = {
      competencia,
      vencimento: { data: v.data, ajustado: v.ajustado, motivo: v.ajustado ? `O dia ${v.original.split('-').reverse().join('/')} não tem expediente bancário.` : null },
      notas: lista.map((n) => String(n.id)),
      receitaTotal: somarLista(lista.map((n) => n.valor as string)),
      pendencias: fora.map((f) => f.motivo),
      foraDoCalculo: fora,
    };
    const rbt12 = pedido.empresa[competencia]?.rbt12;
    if (!rbt12) {
      mes.pendencias.push('Informe o faturamento dos 12 meses anteriores (RBT12) para calcular a alíquota.');
      meses.push(mes);
      continue;
    }
    const receita = mes.receitaTotal;
    const centavos = (pct: number) => (Math.round(Number(receita) * pct) / 100).toFixed(2);
    const retido = lista.some((n) => n.tpRetISSQN === '2' || n.issRetido === true);
    const total = centavos(retido ? 3.99 : 6);
    const irpj = centavos(0.24);
    const cpp = (Math.round((Number(total) - Number(irpj)) * 100) / 100).toFixed(2);
    mes.das = {
      linhas: [
        {
          atividade: 'servicos-iii',
          atividadeNome: 'Serviços do Anexo III (com ISS)',
          notas: mes.notas,
          receita,
          anexo: 'III',
          faixa: 1,
          aliquotaNominal: '6.00',
          parcelaDeduzir: '0.00',
          aliquotaEfetiva: '6.000000',
          aliquotaAplicada: retido ? '3.990000' : '6.000000',
          fatorR: null,
          tetoIssAplicado: false,
          flags: { issRetido: retido },
          tributos: { IRPJ: { percentual: '0.240000', valor: irpj }, CPP: { percentual: retido ? '3.750000' : '5.760000', valor: cpp } },
          excluidos: retido ? [{ tributo: 'ISS', motivo: 'ISS retido pelo tomador do serviço' }] : [],
          total,
          avisos: [],
        },
      ],
      total,
      receita,
      naoTributavel: '0.00',
      porTributo: { IRPJ: irpj, CPP: cpp },
      aliquotaMedia: retido ? '3.99' : '6.00',
    };
    if (competencia >= '2027-01' || pedido.simularReforma) {
      mes.reforma = {
        simulacao: competencia < '2027-01',
        competenciaCalculo: competencia < '2027-01' ? `2027-${competencia.slice(5)}` : competencia,
        ...(competencia < '2027-01' ? { das: { ...mes.das, porTributo: { IRPJ: irpj, CBS: '1.00', IBS: '0.10', CPP: cpp } } } : {}),
        oficial: {
          linhaAliquotas: null,
          resultados: lista.map((n) => ({ nota: String(n.id), requisicao: {}, status: 200, resposta: { total: { vRBSNtot: String(n.valor), vCBSSNtot: '0.90', vIBSSNtot: '0.10' } } })),
          total: { vCBSSN: '0.90', vIBSSN: '0.10', totalTributos: '1.00', vRBSN: receita },
        },
      };
    }
    meses.push(mes);
  }
  return { meses, erros };
}
