// Request and response types of every server route the interface uses, derived from the server
// code (src/notas, src/simples, src/regime-regular/aplicacao.js, src/dados, src/app.js) and from
// docs/openapi.json. Money and rates are DECIMAL TEXT ("1234.50"): never add them as numbers
// (see lib/decimal.ts). The official calculators answer some values as JSON numbers; those fields
// are typed `Decimal` (number | string) and are only formatted, never summed as numbers.

/** Exact decimal as text ("950.00", "0.9") or, in official answers, a JSON number. */
export type Decimal = string | number;
/** "AAAA-MM" */
export type Competencia = string;
/** "AAAA-MM-DD" */
export type DataISO = string;

// ── Common error shapes ──────────────────────────────────────────────────────

/** App routes (/api/notas, /api/simples/*, /api/regime-regular/*, /api/dados/*): 4xx/5xx body. */
export interface ErroApp {
  erro: string;
  /** /api/notas: the file name as received */
  arquivo?: string;
  /** /api/dados 409: version stored by the other tab */
  versao?: number;
  atualizadoEm?: string;
}

/** Error detail of the official calculators (ProblemDetail.errors[]). */
export interface ErroOficial {
  code?: string;
  detail?: string;
  title?: string;
  type?: string;
  pointer?: string;
}

/** Official routes (/api/calculadora/**): RFC 7807 ProblemDetail. */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: ErroOficial[];
}

// ── /api/info, /api/saude ────────────────────────────────────────────────────

/** GET /api/info (src/app.js; public route). */
export interface Info {
  /** official database version: v = "V0073", d = "2026-11-09…", s = what changed */
  versaoBase: { v: string; d: string | null; s?: string | null } | null;
  modulos: { id: string; nome: string }[];
  /** true when the server requires a token (API_TOKEN) */
  autenticacao: boolean;
  /** version of this calculator (package.json) */
  versaoApp: string;
  /** Node.js version running the server */
  versaoNode: string;
  /** versions of the Receita Federal projects ported (NOTICE) */
  calculadorasOficiais: { regimeRegular: string; simplesNacional: string; geradorDanfse?: string };
  /** regimes a company can have (field `regime` of /api/dados/empresas) */
  regimes: { id: Regime; nome: string }[];
  /** 'local' = only this computer (loopback HOST); 'servidor' = published on a network */
  modo: 'local' | 'servidor';
  /** false when the calculator was published without a token: /api/dados/** answer 403 */
  dadosSalvos: boolean;
  /** folder of dados.db; only in plain local use without token (it carries the user name), else null */
  pastaDados: string | null;
  /** web/dist exists (the interface was built) */
  interfaceGerada: boolean;
}

export interface Saude {
  status: 'ok';
}

// ── /api/notas (one file per request) ───────────────────────────────────────

export type TipoNota = 'NFS-e' | 'NF-e' | 'NFC-e';

export interface Pessoa {
  /** CNPJ (14, may be alphanumeric) or CPF (11), digits only */
  doc?: string | null;
  nome?: string | null;
  municipio?: string | null;
  crt?: string | null;
}

export interface SugestaoAtividade {
  atividade: string;
  /** short reason ("código de serviço 01.07"); may be missing */
  curto?: string;
  motivo: string;
}

/** Values the invoice itself printed for IBS/CBS (regime regular check). */
export interface ValoresDeclarados {
  vBC?: string | null;
  vCBS?: string | null;
  vIBSUF?: string | null;
  vIBSMun?: string | null;
  pCBS?: string | null;
  pIBSUF?: string | null;
  pIBSMun?: string | null;
}

export interface ItemNotaNfe {
  numero: number;
  descricao?: string | null;
  ncm?: string | null;
  cfop?: string | null;
  cClassTrib?: string | null;
  /** revenue of the item (vProd + frete + seguro + outras − desconto); null when negative */
  valor: string | null;
  icmsSt: boolean;
  exportacao: boolean;
  vProd?: string | null;
  vFrete?: string | null;
  vSeg?: string | null;
  vOutro?: string | null;
  vDesc?: string | null;
  rtc?: Record<string, unknown> | null;
}

/** Normalized invoice returned by POST /api/notas (src/notas/notas.js normalizarNota). */
export interface NotaLida {
  /** access key, or a hash of the file when there is none */
  id: string;
  arquivo: string;
  origem?: string;
  tipo: TipoNota;
  numero?: string | null;
  serie?: string | null;
  chave?: string | null;
  competencia: Competencia | null;
  dataEmissao?: DataISO | null;
  dataCompetencia?: string | null;
  prestador?: Pessoa | null;
  tomador?: Pessoa | null;
  /** warnings for both regimes */
  avisos: string[];
  /** warnings for the Simples panel only */
  avisosSimples: string[];
  /** why it stays out of the calculation ("nota cancelada", …) or null */
  ignorar: string | null;
  /** access key of the invoice this one replaces */
  substitui?: string | null;
  tpDoc?: string | number | null;
  rtc?: Record<string, unknown> | null;
  ibscbs?: Record<string, unknown> | null;
  /** revenue (decimal text) or null when the invoice has no valid value */
  valor: string | null;
  /** suggested Simples activity id */
  atividade: string | null;
  sugestao: SugestaoAtividade | null;
  // NFS-e
  valorServico?: string | null;
  descontoIncondicionado?: string | null;
  descricao?: string | null;
  itemLc116?: string | null;
  cTribNac?: string | null;
  nbs?: string | null;
  tribISSQN?: string | null;
  tpRetISSQN?: string | null;
  tpBM?: string | null;
  issAliquota?: string | null;
  issValor?: string | null;
  opSimpNac?: string | null;
  regApTribSN?: string | null;
  regApIBSCBSSN?: string | null;
  cClassTrib?: string | null;
  servico?: Record<string, unknown> | null;
  valores?: Record<string, unknown> | null;
  iss?: Record<string, unknown> | null;
  // NF-e / NFC-e
  itens?: ItemNotaNfe[];
  exportacao?: boolean;
  crt?: string | null;
}

export interface EventoCancelamento {
  tipo: 'cancelamento';
  /** access key of the cancelled invoice */
  chave: string;
  descricao: string;
}

export type RespostaNotas = { nota: NotaLida; evento?: undefined } | { evento: EventoCancelamento; nota?: undefined };

// ── Simples Nacional (/api/simples/*) ────────────────────────────────────────

export type Tributo = 'IRPJ' | 'CSLL' | 'COFINS' | 'PIS' | 'CPP' | 'ICMS' | 'IPI' | 'ISS' | 'CBS' | 'IBS';

export interface AtividadeSimples {
  id: string;
  grupo: 'Serviços' | 'Mercadorias' | 'Outros' | string;
  nome: string;
  exemplos: string;
  /** official activity code sent to the calculator */
  cAtivSN: string;
  das: { anexo: string; anexoFatorR?: string; anexoAte2026?: string; semIss?: boolean; semIcms?: boolean; maisIcmsDoI?: boolean } | null;
  tipo: 'servico' | 'mercadoria';
  tpDoc?: string;
}

export interface SimplesInfo {
  atividades: AtividadeSimples[];
  /** periods covered by the LC 123 tables (YYYY-MM-DD) */
  periodos: { id: string; inicio: string; fim: string | null }[];
}

/** A value typed by hand on the Simples screen (no file). */
export interface NotaDigitadaSimples {
  id: string;
  tipo: 'manual';
  origem: 'Digitado';
  competencia: Competencia;
  valor: string;
  atividade: string;
  issRetido: boolean;
  descricao?: string;
}

/** What /api/simples/calcular reads from each note (see regras/simples.ts CAMPOS_NOTA_SIMPLES). */
export type NotaSimples = (NotaLida | NotaDigitadaSimples) & {
  /** user kept an invoice of another CNPJ in the calculation */
  incluirMesmoAssim?: boolean;
  issForaDoSimples?: boolean;
  issNaoIncide?: boolean;
  icmsSt?: boolean;
};

/** Company data of one month (competência). */
export interface DadosMesEmpresa {
  /** revenue of the 12 months before (decimal text) */
  rbt12: string;
  /** payroll of the same 12 months (only for Fator "r" activities) */
  folha12?: string;
  /** RBT12 > 3.6 million: has this year's revenue passed the sublimit? */
  sublimiteExcedido?: boolean;
}

export interface SimplesCalcularPedido {
  notas: Partial<NotaSimples>[];
  empresa: Record<Competencia, DadosMesEmpresa>;
  simularReforma: boolean;
}

export interface TributoLinha {
  percentual: string;
  valor: string;
}

export interface LinhaDas {
  atividade: string;
  atividadeNome: string;
  notas: string[];
  receita: string;
  anexo: string | null;
  faixa: number | null;
  aliquotaNominal: string | null;
  parcelaDeduzir: string | null;
  aliquotaEfetiva: string | null;
  aliquotaAplicada: string | null;
  /** Fator "r" in % (2 places) when it decided the Anexo */
  fatorR: string | null;
  tetoIssAplicado: boolean;
  flags: Record<string, boolean>;
  tributos: Partial<Record<Tributo, TributoLinha>>;
  excluidos?: { tributo: Tributo; motivo: string }[];
  total: string;
  avisos?: string[];
  periodo?: string;
}

export interface DasMes {
  linhas: LinhaDas[];
  total: string;
  receita: string;
  naoTributavel: string;
  porTributo: Partial<Record<Tributo, string>>;
  /** effective average rate in % (2 places), null without taxable revenue */
  aliquotaMedia: string | null;
  /** some notes of the month entered no line (no activity, Fator "r" without payroll…): the total covers only the others */
  incompleto?: boolean;
  /** ids of the notes that entered no line */
  notasNaoCalculadas?: string[];
}

/** One object (item) of the official Simples answer (ObjetoSimplesDomain, partial). */
export interface ObjetoSimples {
  nObj?: number;
  estadoItem?: string;
  motivoEstado?: { codigo?: string; descricao?: string } | null;
  erros?: ErroOficial[];
  tribCalc?: { pCBSSN?: Decimal; pIBSSN?: Decimal; vCBSSN?: Decimal; vIBSSN?: Decimal; [k: string]: unknown } | null;
  [k: string]: unknown;
}

export interface RespostaSimplesOficial {
  objetos?: ObjetoSimples[];
  total?: { vRBSNtot?: Decimal; vCBSSNtot?: Decimal; vIBSSNtot?: Decimal; totalTributos?: Decimal; [k: string]: unknown };
  /** status != 200: ProblemDetail errors */
  errors?: ErroOficial[];
  detail?: string;
  [k: string]: unknown;
}

export interface ResultadoNotaSimples {
  /** note id */
  nota: string;
  requisicao: unknown;
  status: number;
  resposta: RespostaSimplesOficial;
}

export interface ReformaMes {
  /** true when the month is before 2027 and the 2027 rules are simulated */
  simulacao: boolean;
  competenciaCalculo: Competencia;
  das?: DasMes;
  oficial?: {
    linhaAliquotas: unknown;
    resultados: ResultadoNotaSimples[];
    total: { vCBSSN: string; vIBSSN: string; totalTributos: string; vRBSN: string };
  };
  erro?: string;
}

/** Due date of the DAS as the server computes it (src/simples/vencimento.js). */
export interface VencimentoDas {
  data: DataISO;
  /** true when the 20th has no bank business and the date moved */
  ajustado: boolean;
  /** why it is not the 20th (holiday or weekend, with the legal basis); null when not moved */
  motivo: string | null;
}

export interface MesSimples {
  competencia: Competencia;
  /** DAS due date: day 20 of the next month, or the next day with bank business */
  vencimento?: VencimentoDas;
  /** ids of the notes in the calculation */
  notas: string[];
  receitaTotal: string;
  /** messages to show (exclusions and what is missing) */
  pendencias: string[];
  foraDoCalculo: { nota: string; motivo: string }[];
  das?: DasMes;
  reforma?: ReformaMes;
}

export interface SimplesCalcularResposta {
  meses: MesSimples[];
  erros: { nota: string; erro: string }[];
}

// ── Regime regular (/api/regime-regular/*) ───────────────────────────────────

export interface ImpostoSeletivoItem {
  cst?: string | null;
  cClassTrib?: string | null;
  baseCalculo?: string | null;
  quantidade?: string | null;
  unidade?: string | null;
  impostoInformado?: string | null;
}

export interface AliquotasIS {
  adValorem?: string;
  adRem?: string;
}

export interface ItemOperacao {
  numero: number;
  descricao?: string | null;
  ncm?: string | null;
  nbs?: string | null;
  cst: string;
  cClassTrib: string;
  baseCalculo?: string | null;
  quantidade?: string | null;
  unidade?: string | null;
  gComponentesBC?: Record<string, string>;
  /** values printed on the invoice (for the "confere com a nota" check) */
  declarado?: ValoresDeclarados | null;
  tributacaoRegular?: { cst?: string; cClassTrib?: string; [k: string]: unknown };
  impostoSeletivo?: ImpostoSeletivoItem;
  /** IS rates of the item (from the invoice or typed), used from 2027 */
  aliquotasIS?: AliquotasIS;
}

/** Keys that identify one invoice across files (regras/notas.ts identidade). */
export interface IdentidadeNota {
  id: string | null;
  chave: string | null;
  /** issuer doc | type | number | series | issue date */
  emissao: string | null;
}

/** Editable operation returned by /preparar (plus the fields the screen adds). */
export interface OperacaoRegular {
  notaId: string;
  tipo: TipoNota | 'Digitado';
  numero: string | null;
  tpDoc: number | null;
  data: DataISO | null;
  /** IBGE code of the município where IBS is due */
  municipio: number | null;
  uf?: string;
  gCompraGov?: { tpEnteGov: number };
  itens: ItemOperacao[];
  /** where data and município came from (shown to the user) */
  origem: { data?: string; municipio?: string };
  avisos: string[];
  // added by the screen (regras/notas.ts)
  identidade?: IdentidadeNota;
  emitente?: string | null;
  emitenteDoc?: string | null;
  destinatario?: string | null;
  arquivo?: string | null;
  chave?: string | null;
  substitui?: string | null;
  ignorarNota?: string | null;
  ignorar?: string | null;
  incluirMesmoAssim?: boolean;
}

export interface PrepararPedido {
  notas: NotaLida[];
}
export interface PrepararResposta {
  operacoes: OperacaoRegular[];
}

/** Nominal rates (%) for operations from 2027, when the official table has none. */
export interface AliquotasNominais {
  cbs: string;
  ibsEstadual: string;
  ibsMunicipal: string;
  impostoSeletivo?: AliquotasIS;
}

export interface CalcularRegularPedido {
  operacoes: Partial<OperacaoRegular>[];
  aliquotas: AliquotasNominais | null;
}

/** Official regime-geral answer (ROC, partial: what the screen reads). */
export interface GrupoIBSCBS {
  vBC?: Decimal;
  gCBS?: { pCBS?: Decimal; vCBS?: Decimal; gRed?: { pRedAliq?: Decimal; pAliqEfet?: Decimal } };
  gIBSUF?: { pIBSUF?: Decimal; vIBSUF?: Decimal; gRed?: { pRedAliq?: Decimal; pAliqEfet?: Decimal } };
  gIBSMun?: { pIBSMun?: Decimal; vIBSMun?: Decimal; gRed?: { pRedAliq?: Decimal; pAliqEfet?: Decimal } };
  [k: string]: unknown;
}

export interface ObjetoRoc {
  nObj: number;
  estadoItem?: 'CALCULADO' | 'CALCULO_SIMULADO' | 'INCONSISTENCIA_ENTRADA' | 'NAO_IMPLEMENTADO' | 'FALHA_TECNICA' | string;
  erros?: ErroOficial[];
  tribCalc?: {
    IBSCBS?: { CST?: string; cClassTrib?: string; gIBSCBS?: GrupoIBSCBS; memoriaCalculo?: Record<string, string>; [k: string]: unknown };
    IS?: { vIS?: Decimal; [k: string]: unknown };
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface RespostaRegimeGeral {
  objetos?: ObjetoRoc[];
  total?: {
    tribCalc?: {
      IBSCBSTot?: { vBCIBSCBS?: Decimal; gCBS?: { vCBS?: Decimal }; gIBS?: { vIBS?: Decimal; gIBSUF?: { vIBSUF?: Decimal }; gIBSMun?: { vIBSMun?: Decimal } } };
      ISTot?: { vIS?: Decimal };
    };
  };
  errors?: ErroOficial[];
  detail?: string;
  [k: string]: unknown;
}

export interface ResultadoRegular {
  notaId: string;
  numero: string | null;
  tipo: string;
  data: DataISO | null;
  /** request sent to POST /api/calculadora/observabilidade/regime-geral */
  entrada: { tpDoc?: number; [k: string]: unknown };
  status: number;
  resposta: RespostaRegimeGeral;
  /** header x-warning-dados-simulados (rates typed by the user) */
  simulado: string | null;
}

export interface ResumoMesRegular {
  mes: Competencia;
  notas: number;
  vBC: string;
  vCBS: string;
  vIBSUF: string;
  vIBSMun: string;
  vIBS: string;
  vIS: string;
  total: string;
  notasNaoCalculadas: number;
  itensNaoCalculados: number;
}

export interface CalcularRegularResposta {
  resultados: ResultadoRegular[];
  resumo: ResumoMesRegular[];
  naoCalculadasSemMes: number;
}

// ── Official "dados abertos" (reference tables) ──────────────────────────────

export interface Uf {
  codigo: number;
  sigla: string;
  nome: string;
}

export interface Municipio {
  codigo: number;
  nome: string;
}

export interface ClassificacaoTributaria {
  codigo: string;
  descricao: string;
  tipoAliquota?: string;
  nomenclatura?: string | null;
  descricaoTratamentoTributario?: string | null;
  possuiPercentualReducao?: boolean;
  percentualReducaoCbs?: number | null;
  percentualReducaoIbsUf?: number | null;
  percentualReducaoIbsMun?: number | null;
  indicaCreditoPresumidoFornecedor?: boolean;
  indicaCreditoPresumidoAdquirente?: boolean;
  tiposDfeClassificacao?: { tipo: number; sigla: string; descricao: string }[];
  [k: string]: unknown;
}

export interface AliquotaReferencia {
  aliquotaReferencia: number;
  aliquotaPropria?: number | null;
  formaAplicacao?: string | null;
}

export interface NcmDadosAbertos {
  tributadoPeloImpostoSeletivo: boolean;
  capitulo?: string;
  posicao?: string;
  subposicao?: string;
  item?: string;
  subitem?: string;
  unidade?: string;
  [k: string]: unknown;
}

export interface NbsDadosAbertos {
  tributadoPeloImpostoSeletivo: boolean;
  capitulo?: string;
  posicao?: string;
  subposicao1?: string;
  subposicao2?: string;
  item?: string;
  [k: string]: unknown;
}

// ── Local data store (/api/dados/**) ────────────────────────────────────────

export type Regime = 'simples' | 'regular';

export interface Empresa {
  id: string;
  nome: string;
  /** CNPJ (14 chars [0-9A-Z]) or CPF (11 digits), without punctuation */
  cnpj: string | null;
  regime: Regime;
  criadaEm: string;
  atualizadaEm: string;
}

export interface DadosLista {
  /** absolute folder where dados.db lives */
  pasta: string;
  arquivo: string;
  empresas: Empresa[];
}

export interface EmpresaPedido {
  nome: string;
  cnpj?: string | null;
  regime: Regime;
}

/** Keys used today: 'simples', 'regular', 'meses', 'preferencias' (^[a-z0-9-]{1,40}$). */
export type ChaveEstado = string;

/** GET …/estado/:chave. Nothing saved yet: { versao: 0, dados: null, atualizadoEm: null }. */
export interface EstadoSalvo<T> {
  versao: number;
  dados: T | null;
  atualizadoEm: string | null;
}

export interface SalvarEstadoPedido<T> {
  dados: T;
  versao?: number;
}

export interface SalvarEstadoResposta {
  versao: number;
  atualizadoEm: string;
}

export interface Backup {
  formato: 'calculadora-tributos-backup';
  versao: 1;
  exportadoEm: string;
  empresas: (Empresa & { estados: Record<ChaveEstado, unknown> })[];
}

export interface ImportarBackupResposta {
  importadas: number;
}

// ── OpenAPI document (/api/openapi.json), only what the API page reads ───────

export interface OpenApiParametro {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie' | string;
  required?: boolean;
  description?: string;
  example?: unknown;
  examples?: Record<string, { value?: unknown }>;
  schema?: { example?: unknown; enum?: unknown[]; type?: string; [k: string]: unknown };
}

export interface OpenApiSchema {
  $ref?: string;
  type?: string | string[];
  example?: unknown;
  examples?: unknown[];
  properties?: Record<string, OpenApiSchema>;
  items?: OpenApiSchema;
  [k: string]: unknown;
}

export interface OpenApiOperacao {
  tags?: string[];
  summary?: string;
  description?: string;
  parameters?: OpenApiParametro[];
  requestBody?: { required?: boolean; content?: Record<string, { schema?: OpenApiSchema; example?: unknown; examples?: Record<string, { value?: unknown }> }> };
  responses?: Record<string, unknown>;
}

export interface OpenApiDoc {
  openapi?: string;
  info?: { title?: string; version?: string; description?: string };
  servers?: { url: string; description?: string }[];
  paths: Record<string, Record<string, OpenApiOperacao>>;
  components?: { schemas?: Record<string, OpenApiSchema> };
}
