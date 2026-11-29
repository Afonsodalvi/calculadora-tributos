import { describe, expect, it } from 'vitest';
import { gerarCsv } from '../../lib/csv';
import { ATIVIDADES, CNPJ_OUTRA, EMPRESA, MES_2027_02, nfse } from './dadosDeTeste';
import { guardarNota, type NotaGuardada, type ResultadoSalvo } from './estado';
import { COLUNAS_NOTAS, COLUNAS_RESUMO, linhasNotasCsv, linhasResumoCsv } from './exportar';
import { motivosDasNotas } from './regras';

const nossa = { ...guardarNota(nfse({ numero: '114', mes: '2027-02', valor: '12000.00', retido: true })), id: 'nota-114' } as NotaGuardada;
const outra = guardarNota(nfse({ numero: '900', mes: '2027-02', valor: '700.00', doc: CNPJ_OUTRA, nome: 'OUTRA EMPRESA; DE TESTE' }));
const resultado: ResultadoSalvo = {
  calculadoEm: '2026-11-28T12:00:00.000Z',
  versaoBase: 'V0074 (26/11/2026)',
  meses: [MES_2027_02],
  erros: [],
  assinaturas: {},
  entradas: { '2027-02': { rbt12: '150000.00', folha12: '' } },
};
const linhas = (csv: string) => csv.replace(/^﻿/, '').trimEnd().split('\r\n');

describe('spreadsheets for the accountant (UTF-8 with BOM, ";", decimal comma)', () => {
  it('one line per invoice, with the reason to stay out, the Anexo and the CBS/IBS of the invoice', () => {
    const notas = [outra, nossa];
    const csv = gerarCsv(COLUNAS_NOTAS, linhasNotasCsv(notas, motivosDasNotas(notas, [], EMPRESA.cnpj), ATIVIDADES, resultado));
    expect(csv.startsWith('﻿')).toBe(true);
    const [cabecalho, l1, l2] = linhas(csv);
    expect(cabecalho).toBe(
      'Competência;Tipo;Número;Série;Chave de acesso;Data de emissão;Emitente;CNPJ/CPF do emitente;Tomador;CNPJ/CPF do tomador;Valor (R$);Atividade no Simples;Anexo;No cálculo;Motivo de ficar fora;ISS retido;CBS da nota (R$);IBS da nota (R$);Arquivo',
    );
    // ordered by number: 114 first
    expect(l1).toContain('02/2027;NFS-e;114;1;');
    // codes (access key, CNPJ/CPF) as ="…" so Excel keeps every digit
    expect(l1).toContain(';10/02/2027;EXEMPLO SERVICOS LTDA;"=""11222333000181""";CLIENTE EXEMPLO LTDA;"=""22333444000106""";12000,00;Serviços do Anexo III (com ISS);III (1ª faixa);sim;;sim;111,60;1,20;nfse-114.xml');
    expect(l2).toContain('"OUTRA EMPRESA; DE TESTE"');
    expect(l2).toContain(';700,00;Serviços do Anexo III (com ISS);;não;emitida por outro CNPJ/CPF (44555666000172), não é receita da empresa;não;;;');
  });

  it('one line per month: revenue, RBT12, Anexo and faixa, rates, DAS by tribute, due date and the reform figures', () => {
    const csv = gerarCsv(COLUNAS_RESUMO, linhasResumoCsv(resultado, new Map([['2027-02', 'atual']])));
    const [cabecalho, l1] = linhas(csv);
    const col = (nome: string) => (l1 ?? '').split(';')[(cabecalho ?? '').split(';').indexOf(nome)];
    expect(col('Competência')).toBe('02/2027');
    expect(col('Situação')).toBe('calculado');
    expect(col('Receita do mês (R$)')).toBe('12000,00');
    expect(col('RBT12 (R$)')).toBe('150000,00');
    expect(col('Anexo e faixa')).toBe('Serviços do Anexo III (com ISS): Anexo III, 1ª faixa');
    expect(col('Alíquota efetiva (%)')).toBe('6,000000');
    expect(col('Alíquota média do mês (%)')).toBe('3,99');
    expect(col('IRPJ (R$)')).toBe('28,80');
    expect(col('ISS (R$)')).toBe('0,00');
    expect(col('DAS (R$)')).toBe('478,80');
    expect(col('Vencimento')).toBe('22/03/2027');
    expect(col('Motivo do vencimento')).toMatch(/^Os dias 20\/03\/2027 \(sábado\)/);
    expect(col('CBS dentro do DAS (R$)')).toBe('111,10');
    expect(col('IBS das notas (R$)')).toBe('1,20');
  });
});
