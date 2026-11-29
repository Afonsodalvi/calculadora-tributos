// Data for the tests of the Regime regular screen: invoices shaped like the public fixtures
// (test/fixtures/notas, read by POST /api/notas and prepared by POST /api/regime-regular/preparar
// on the real server), an invented company, and a stand-in for /calcular that answers with the
// shapes of the official calculator (CALCULADO / CALCULO_SIMULADO / INCONSISTENCIA_ENTRADA, REG-xxx
// with JSON pointers). Never anything from test/fixtures/private.
import type { CalcularRegularResposta, Empresa, ItemOperacao, NotaLida, ObjetoRoc, OperacaoRegular, ResultadoRegular, ResumoMesRegular } from '../../lib/tipos';

/** Invented company (classic test CNPJ with valid check digits): the fixtures' issuers are "another CNPJ". */
export const EMPRESA: Empresa = {
  id: 'e-regular',
  nome: 'Comércio Exemplo Ltda',
  cnpj: '11222333000181',
  regime: 'regular',
  criadaEm: '2026-11-01T10:00:00.000Z',
  atualizadaEm: '2026-11-01T10:00:00.000Z',
};

export const CHAVE_228 = '41137002211111111000111000000000022826054848833960';
export const CHAVE_123 = '35270211111111000191550010000001231000001234';
export const CHAVE_NFCE = '15231211111111000111650010006643501427015088';
export const CHAVE_42 = '35503082211111100019000000000000427012345678901';

const EMITENTE = { doc: '11111111000111', nome: 'EMPRESA EMITENTE EXEMPLO LTDA' };

function nota(p: Partial<NotaLida> & Pick<NotaLida, 'id' | 'tipo' | 'arquivo'>): NotaLida {
  return { competencia: null, avisos: [], avisosSimples: [], ignorar: null, valor: null, atividade: null, sugestao: null, chave: p.id, ...p };
}

/** What POST /api/notas returns for each public fixture (the fields the screen reads). */
export const NOTAS: Record<string, NotaLida> = {
  'nfse_valido_com_IBSCBS.xml': nota({ id: CHAVE_228, tipo: 'NFS-e', numero: '228', arquivo: 'nfse_valido_com_IBSCBS.xml', competencia: '2026-04', dataEmissao: '2026-05-18', prestador: EMITENTE, tomador: { doc: '22222222000122', nome: 'TOMADOR EXEMPLO LTDA' }, valor: '950.00' }),
  'nfce_valido.xml': nota({ id: CHAVE_NFCE, tipo: 'NFC-e', numero: '664350', arquivo: 'nfce_valido.xml', competencia: '2026-05', dataEmissao: '2026-05-05', prestador: EMITENTE, tomador: { nome: 'PESSOA FISICA EXEMPLO' }, valor: '13.48' }),
  'nfe-exemplo.xml': nota({ id: CHAVE_123, tipo: 'NF-e', numero: '123', arquivo: 'nfe-exemplo.xml', competencia: '2027-02', dataEmissao: '2027-02-15', prestador: { doc: '11111111000191', nome: 'LOJA EXEMPLO ME' }, tomador: { nome: 'CLIENTE EXEMPLO' }, valor: '255.00' }),
  'nfse-exemplo.xml': nota({ id: CHAVE_42, tipo: 'NFS-e', numero: '42', arquivo: 'nfse-exemplo.xml', competencia: '2027-02', dataEmissao: '2027-02-10', prestador: { doc: '11222333000181', nome: 'COMERCIO EXEMPLO LTDA' }, tomador: { nome: 'CLIENTE & CIA LTDA' }, valor: '2940.00' }),
};

/** What POST /api/regime-regular/preparar returns for each invoice (copied from the real server's answer). */
export const PREPARADAS: Record<string, OperacaoRegular> = {
  [CHAVE_228]: {
    notaId: CHAVE_228,
    tipo: 'NFS-e',
    numero: '228',
    tpDoc: 91,
    data: '2026-04-29',
    municipio: 4113700,
    origem: { data: 'competência da NFS-e', municipio: 'local de incidência do IBS/CBS informado na NFS-e' },
    avisos: [],
    itens: [{ numero: 1, descricao: 'dfssdhsd', nbs: '101011100', cst: '000', cClassTrib: '000001', baseCalculo: '950', quantidade: '1', unidade: 'UN', declarado: { vBC: '950.00', vCBS: '8.55', vIBSUF: '0.95', vIBSMun: '0.00' } }],
  },
  [CHAVE_NFCE]: {
    notaId: CHAVE_NFCE,
    tipo: 'NFC-e',
    numero: '664350',
    tpDoc: 65,
    data: '2026-05-05',
    municipio: 3106200,
    gCompraGov: { tpEnteGov: 1 },
    origem: { data: 'data de emissão', municipio: 'município do destinatário' },
    avisos: [],
    itens: [
      {
        numero: 1,
        descricao: 'POLPA BRASFRUT 100G ACEROLA',
        ncm: '08119000',
        cst: '000',
        cClassTrib: '000001',
        quantidade: '6.0000',
        unidade: 'UN1',
        gComponentesBC: { vProd: '14.88', vDesc: '1.40', vIS: '150' },
        declarado: { vBC: '800', vCBS: '130', vIBSUF: '16', vIBSMun: '25' },
        tributacaoRegular: { cst: '000', cClassTrib: '000000' },
        impostoSeletivo: { cst: '000', cClassTrib: '000000', baseCalculo: '3000', quantidade: '4.7500', unidade: 'KG', impostoInformado: '150' },
        aliquotasIS: { adValorem: '5', adRem: '2.50' },
      },
    ],
  },
  [CHAVE_123]: {
    notaId: CHAVE_123,
    tipo: 'NF-e',
    numero: '123',
    tpDoc: 55,
    data: '2027-02-15',
    municipio: null,
    origem: { data: 'data de emissão', municipio: 'município do fato gerador (cMunFG)' },
    avisos: ['Município do fato gerador não identificado: escolha-o antes de calcular.'],
    itens: [
      { numero: 1, descricao: 'Camiseta', ncm: '61091000', cst: '000', cClassTrib: '000001', quantidade: null, unidade: null, gComponentesBC: { vProd: '100.00', vDesc: '10.00' } },
      { numero: 2, descricao: 'Bermuda', ncm: '62034200', cst: '000', cClassTrib: '000001', quantidade: null, unidade: null, gComponentesBC: { vProd: '150.00', vFrete: '15.00' } },
    ],
  },
  [CHAVE_42]: {
    notaId: CHAVE_42,
    tipo: 'NFS-e',
    numero: '42',
    tpDoc: 91,
    data: '2027-02-10',
    municipio: 3550308,
    origem: { data: 'competência da NFS-e', municipio: 'município do tomador (regra geral do IBS: domicílio do adquirente — confira se o serviço é prestado presencialmente ou sobre imóvel)' },
    avisos: [],
    itens: [{ numero: 1, descricao: 'Desenvolvimento de sistema sob encomenda', nbs: '115011000', cst: '000', cClassTrib: '000001', baseCalculo: '2940', quantidade: '1', unidade: 'UN' }],
  },
};

/** Municípios used in the tests (official dados abertos shape). */
export const UFS = [
  { codigo: 35, sigla: 'SP', nome: 'São Paulo' },
  { codigo: 41, sigla: 'PR', nome: 'Paraná' },
  { codigo: 31, sigla: 'MG', nome: 'Minas Gerais' },
];
export const MUNICIPIOS: Record<string, { codigo: number; nome: string }[]> = {
  SP: [
    { codigo: 3509502, nome: 'Campinas' },
    { codigo: 3550308, nome: 'São Paulo' },
  ],
  PR: [
    { codigo: 4106902, nome: 'Curitiba' },
    { codigo: 4113700, nome: 'Londrina' },
  ],
  MG: [{ codigo: 3106200, nome: 'Belo Horizonte' }],
};
export const CLASSIFICACOES = [
  { codigo: '000001', descricao: 'Situações tributadas integralmente pelo IBS e CBS.', descricaoTratamentoTributario: 'Tributação integral', tiposDfeClassificacao: [] },
  { codigo: '200022', descricao: 'Operação originada fora da Zona Franca de Manaus.', descricaoTratamentoTributario: 'Redução de alíquota', tiposDfeClassificacao: [] },
];

// ── /api/regime-regular/calcular stand-in ───────────────────────────────────

const n2 = (v: number): string => (Math.round(v * 100) / 100).toFixed(2);
const num = (v: unknown): number => (v == null || v === '' ? 0 : Number(v));

function baseDoItem(it: Partial<ItemOperacao>): number {
  if (it.baseCalculo != null && it.baseCalculo !== '') return num(it.baseCalculo);
  const c = it.gComponentesBC ?? {};
  return num(c.vProd) + num(c.vFrete) + num(c.vSeg) + num(c.vOutro) - num(c.vDesc) - num(c.vIS);
}

/**
 * Answers like the real route: 2026 at the official test rates (CBS 0,9%, IBS UF 0,1%), 2027+ at the
 * rates sent (CALCULO_SIMULADO), REG-028 before 2026, REG-005 for a regular-taxation code that does
 * not exist (000000), REG-004 for an IS group before 2027 and REG-023 for a negative base.
 */
export function calculadoraFalsa(corpo: { operacoes: Partial<OperacaoRegular>[]; aliquotas: { cbs: string; ibsEstadual: string; ibsMunicipal: string } | null }): CalcularRegularResposta {
  const resultados: ResultadoRegular[] = [];
  const meses = new Map<string, ResumoMesRegular>();
  for (const op of corpo.operacoes) {
    const data = op.data ?? '';
    const itens = op.itens ?? [];
    const entrada = { id: op.notaId, versao: '1.0.0', dhFatoGerador: `${data}T12:00:00-03:00`, municipio: op.municipio, tpDoc: op.tpDoc ?? undefined, itens };
    const simulado = data >= '2027' ? '6' : null;
    const mes = data.slice(0, 7);
    const m = meses.get(mes) ?? { mes, notas: 0, vBC: '0', vCBS: '0', vIBSUF: '0', vIBSMun: '0', vIBS: '0', vIS: '0', total: '0', notasNaoCalculadas: 0, itensNaoCalculados: 0 };
    meses.set(mes, m);
    if (data < '2026') {
      resultados.push({
        notaId: op.notaId as string,
        numero: op.numero ?? null,
        tipo: op.tipo as string,
        data,
        entrada,
        status: 422,
        simulado: null,
        resposta: {
          detail: 'O cálculo contém 1 erro(s).',
          errors: [{ code: 'REG-028', pointer: '#/itens/-1/tpDoc', detail: `Tipo de documento fiscal (tpDoc) de código ${op.tpDoc} não encontrado ou fora de vigência na data ${data}` }],
        },
      });
      m.notasNaoCalculadas++;
      continue;
    }
    const [pc, pu, pm] = data >= '2027' ? [num(corpo.aliquotas?.cbs), num(corpo.aliquotas?.ibsEstadual), num(corpo.aliquotas?.ibsMunicipal)] : [0.9, 0.1, 0];
    const objetos: ObjetoRoc[] = itens.map((it, i) => {
      const erro = (code: string, campo: string, detail: string): ObjetoRoc => ({ nObj: it.numero as number, estadoItem: 'INCONSISTENCIA_ENTRADA', erros: [{ code, pointer: `#/itens/${i}${campo}`, detail }] });
      if (it.tributacaoRegular?.cClassTrib === '000000') return erro('REG-005', '/cClassTrib', `Classificação tributária não encontrada para código 000000 e data ${data} (CBS e IBS)`);
      if (it.impostoSeletivo && data < '2027') return erro('REG-004', '/cst', `Situação tributária (CST) não encontrada para código ${it.impostoSeletivo.cst} e data ${data} (Imposto Seletivo)`);
      const base = baseDoItem(it);
      if (base < 0) return erro('REG-023', '', 'A base de cálculo calculada a partir dos componentes é negativa');
      const [vc, vu, vm] = [base * pc, base * pu, base * pm].map((v) => n2(v / 100));
      return {
        nObj: it.numero as number,
        estadoItem: simulado ? 'CALCULO_SIMULADO' : 'CALCULADO',
        tribCalc: {
          IBSCBS: {
            CST: it.cst,
            cClassTrib: it.cClassTrib,
            gIBSCBS: { vBC: n2(base), gCBS: { pCBS: n2(pc), vCBS: vc }, gIBSUF: { pIBSUF: n2(pu), vIBSUF: vu }, gIBSMun: { pIBSMun: n2(pm), vIBSMun: vm } },
            memoriaCalculo: { cbs: `A base de cálculo utilizada é de R$ ${n2(base)}.` },
          },
        },
      };
    });
    const ok = objetos.filter((o) => o.tribCalc);
    const soma = (f: (o: ObjetoRoc) => unknown) => n2(ok.reduce((s, o) => s + num(f(o)), 0));
    const g = (o: ObjetoRoc) => o.tribCalc?.IBSCBS?.gIBSCBS;
    const tot = ok.length === objetos.length ? { vBC: soma((o) => g(o)?.vBC), vCBS: soma((o) => g(o)?.gCBS?.vCBS), vIBSUF: soma((o) => g(o)?.gIBSUF?.vIBSUF), vIBSMun: soma((o) => g(o)?.gIBSMun?.vIBSMun) } : null;
    resultados.push({
      notaId: op.notaId as string,
      numero: op.numero ?? null,
      tipo: op.tipo as string,
      data,
      entrada,
      status: 200,
      simulado,
      resposta: {
        objetos,
        ...(tot
          ? {
              total: {
                tribCalc: {
                  IBSCBSTot: { vBCIBSCBS: tot.vBC, gCBS: { vCBS: tot.vCBS }, gIBS: { vIBS: n2(num(tot.vIBSUF) + num(tot.vIBSMun)), gIBSUF: { vIBSUF: tot.vIBSUF }, gIBSMun: { vIBSMun: tot.vIBSMun } } },
                },
              },
            }
          : {}),
      },
    });
    if (!tot) {
      m.notasNaoCalculadas++;
      continue;
    }
    m.notas++;
    m.itensNaoCalculados += objetos.length - ok.length;
    m.vBC = n2(num(m.vBC) + num(tot.vBC));
    m.vCBS = n2(num(m.vCBS) + num(tot.vCBS));
    m.vIBSUF = n2(num(m.vIBSUF) + num(tot.vIBSUF));
    m.vIBSMun = n2(num(m.vIBSMun) + num(tot.vIBSMun));
    m.vIBS = n2(num(m.vIBSUF) + num(m.vIBSMun));
    m.total = n2(num(m.vCBS) + num(m.vIBS) + num(m.vIS));
  }
  return { resultados, resumo: [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)), naoCalculadasSemMes: 0 };
}

/** The XML the official generator returns (shortened). */
export const XML_IBSCBS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<infNFe xmlns="http://www.portalfiscal.inf.br/nfe"><det nItem="1"><imposto><IBSCBS><CST>000</CST></IBSCBS></imposto></det></infNFe>';
