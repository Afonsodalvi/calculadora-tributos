// Fiscal terms in plain words (two short sentences each), for <Termo id="…"> and the Ajuda screen.
// Keep each definition short: it opens in a small popover next to the word. Amounts are written
// with a non-breaking space ('R$\u00a03,6 milhões') so "R$" never ends a line on a phone.

export interface Verbete {
  /** word as written on screen */
  termo: string;
  /** what it is, in plain words */
  definicao: string;
  /** where to find it / why it matters (optional) */
  onde?: string;
}

export const GLOSSARIO = {
  rbt12: {
    termo: 'RBT12',
    definicao: 'Receita bruta dos 12 meses anteriores: tudo o que a empresa faturou nesse período. É ela que define a faixa e a alíquota do Simples.',
    onde: 'Está no extrato do PGDAS-D do mês ou com o seu contador. A partir de 2027 contam os 12 meses antes do mês anterior.',
  },
  'fator-r': {
    termo: 'Fator "r"',
    definicao: 'Folha de salários dos últimos 12 meses dividida pela receita do mesmo período. Com 28% ou mais, alguns serviços pagam pelo Anexo III, que é mais barato; abaixo disso, pelo Anexo V.',
    onde: 'A folha inclui salários, pró-labore, INSS patronal e FGTS.',
  },
  anexo: {
    termo: 'Anexo',
    definicao: 'Cada uma das cinco tabelas do Simples Nacional (I a V), por tipo de atividade: comércio, indústria e grupos de serviços.',
    onde: 'O tipo de atividade de cada nota decide o anexo.',
  },
  faixa: {
    termo: 'Faixa',
    definicao: 'Degrau da tabela do anexo pelo tamanho da receita dos últimos 12 meses (RBT12). Quanto maior a receita, maior a faixa e a alíquota.',
  },
  'aliquota-efetiva': {
    termo: 'Alíquota efetiva',
    definicao: 'O percentual que a empresa realmente paga sobre o faturamento do mês, depois de aplicar a parcela a deduzir da faixa.',
    onde: 'Conta: (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12.',
  },
  sublimite: {
    termo: 'Sublimite',
    definicao: 'Quando a receita do ano passa de R$\u00a03,6 milhões, o ICMS, o ISS e o IBS deixam de ser pagos dentro do DAS e passam a ser pagos à parte.',
  },
  competencia: {
    termo: 'Competência',
    definicao: 'O mês a que a receita ou o imposto se refere, mesmo que o dinheiro entre ou o imposto seja pago em outro mês.',
  },
  'fato-gerador': {
    termo: 'Fato gerador',
    definicao: 'O acontecimento que cria o imposto: a venda da mercadoria ou a prestação do serviço. A data dele define as regras e as alíquotas que valem.',
  },
  cst: {
    termo: 'CST',
    definicao: 'Código de situação tributária: três dígitos que dizem como a operação é tributada (integral, com redução, isenta…).',
    onde: 'São os três primeiros dígitos da classificação tributária (cClassTrib).',
  },
  cclasstrib: {
    termo: 'cClassTrib',
    definicao: 'Classificação tributária da CBS e do IBS: seis dígitos que dizem se o item tem tributação integral, redução, isenção ou regime específico.',
    onde: 'Vem no XML da nota. Sem ela, usamos 000001 (tributação integral).',
  },
  ncm: {
    termo: 'NCM',
    definicao: 'Código de oito dígitos que identifica a mercadoria (Nomenclatura Comum do Mercosul).',
    onde: 'Está em cada item da NF-e.',
  },
  nbs: {
    termo: 'NBS',
    definicao: 'Código de nove dígitos que identifica o serviço (Nomenclatura Brasileira de Serviços).',
    onde: 'Está na NFS-e.',
  },
  danfse: {
    termo: 'DANFSe',
    definicao: 'O PDF da nota fiscal de serviço eletrônica: a versão para imprimir e ler da NFS-e.',
    onde: 'O XML traz mais detalhes que o PDF; quando tiver os dois, prefira o XML.',
  },
  'chave-de-acesso': {
    termo: 'Chave de acesso',
    definicao: 'Número único da nota fiscal eletrônica (44 caracteres na NF-e, 50 na NFS-e). Com ela a calculadora reconhece a mesma nota em arquivos diferentes.',
  },
  'evento-de-cancelamento': {
    termo: 'Evento de cancelamento',
    definicao: 'O arquivo XML que registra que uma nota foi cancelada. Envie-o junto com as notas para que a nota cancelada fique fora do cálculo.',
    onde: 'O XML da NFS-e nacional não diz que a nota foi cancelada: para ela, o evento é necessário.',
  },
  homologacao: {
    termo: 'Homologação',
    definicao: 'Ambiente de teste dos sistemas de nota fiscal. Uma nota de homologação não tem valor fiscal.',
  },
  'base-de-calculo': {
    termo: 'Base de cálculo',
    definicao: 'O valor sobre o qual a alíquota é aplicada para chegar ao imposto.',
  },
  cbs: {
    termo: 'CBS',
    definicao: 'Contribuição sobre Bens e Serviços: tributo federal da Reforma Tributária que substitui o PIS e a Cofins.',
    onde: 'Em 2026 está em fase de teste (0,9%), compensada com PIS/Cofins.',
  },
  ibs: {
    termo: 'IBS',
    definicao: 'Imposto sobre Bens e Serviços: tributo de estados e municípios da Reforma Tributária que vai substituir o ICMS e o ISS.',
    onde: 'Em 2026 está em fase de teste (0,1%).',
  },
  is: {
    termo: 'IS',
    definicao: 'Imposto Seletivo: tributo federal sobre produtos prejudiciais à saúde ou ao meio ambiente, como cigarros, bebidas alcoólicas e veículos.',
  },
  das: {
    termo: 'DAS',
    definicao: 'Documento de Arrecadação do Simples Nacional: a guia única com que a empresa do Simples paga os tributos do mês.',
    onde: 'Vence no dia 20 do mês seguinte; se não for dia útil, no próximo dia útil.',
  },
  'pgdas-d': {
    termo: 'PGDAS-D',
    definicao: 'O programa da Receita Federal em que a empresa do Simples declara a receita do mês e emite o DAS oficial.',
    onde: 'Os valores desta calculadora são estimativas para conferir com ele.',
  },
} as const satisfies Record<string, Verbete>;

export type IdTermo = keyof typeof GLOSSARIO;

export const verbete = (id: IdTermo): Verbete => GLOSSARIO[id];

/** Every entry, in alphabetical order of the term (for the Ajuda screen). */
export const listaGlossario = (): (Verbete & { id: IdTermo })[] =>
  (Object.entries(GLOSSARIO) as [IdTermo, Verbete][]).map(([id, v]) => ({ id, ...v })).sort((a, b) => a.termo.localeCompare(b.termo, 'pt-BR', { sensitivity: 'base' }));
