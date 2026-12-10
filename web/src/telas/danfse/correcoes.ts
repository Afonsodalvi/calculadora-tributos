// The corrections of the "corrigido" mode, in plain words (technical table with sources:
// src/danfse/CORRECOES.md). The order follows that table.

export interface Correcao {
  titulo: string;
  texto: string;
}

export const CORRECOES: Correcao[] = [
  {
    titulo: 'Ambiente gerador',
    texto: 'Mostra quem gerou a nota: "Prefeitura" ou "Sistema Nacional da NFS-e". O gerador oficial escreve ali "Ambiente de Produção" ou "de Homologação", que é outra informação.',
  },
  {
    titulo: 'Municípios com apóstrofo',
    texto: "Cidades como Santa Bárbara d'Oeste, Dias d'Ávila e Sant'Ana do Livramento aparecem com nome e UF. No gerador oficial saem em branco.",
  },
  {
    titulo: 'Benefício municipal',
    texto: 'Mostra o percentual ou o valor da redução do ISS. O gerador oficial imprime marcadores sem o valor, como \'ppBM\'.',
  },
  {
    titulo: 'Endereço no exterior',
    texto: 'Para tomador, destinatário ou intermediário de fora do Brasil, mostra cidade, estado ou região e código postal. O gerador oficial mostra só "-".',
  },
  {
    titulo: 'Quebras de linha',
    texto: 'A descrição do serviço e as informações complementares respeitam as quebras de linha do XML. No gerador oficial as palavras ficam coladas.',
  },
  {
    titulo: 'Nome de município longo',
    texto: 'No cabeçalho, um nome muito longo é encurtado com "..." para não passar da borda da página.',
  },
  {
    titulo: 'Total de deduções do ISS',
    texto: 'Quando a dedução não foi digitada na nota, usa o valor que o Sistema Nacional calculou, como pede a norma.',
  },
  {
    titulo: 'Exclusões da base do IBS e da CBS',
    texto: 'Soma só os campos que a norma manda somar. O gerador oficial soma um valor a mais.',
  },
  {
    titulo: 'Regime de apuração no Simples Nacional',
    texto: 'A opção 3 (tributos federais e municipal pagos por fora do Simples) aparece com a descrição. No gerador oficial sai "-".',
  },
  {
    titulo: 'Campos atualizados da NFS-e (NT 009)',
    texto: 'Lê a finalidade, os códigos CST e cClassTrib, as deduções do ISS e as exclusões da base do IBS e da CBS nos XMLs do leiaute atualizado. Continua lendo os XMLs anteriores.',
  },
];
