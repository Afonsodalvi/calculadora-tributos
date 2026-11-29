import { describe, expect, it } from 'vitest';
import { gerarCsv } from '../../lib/csv';
import { montarHistorico, type Historico, type ResumoMes } from '../../lib/historico';
import {
  anoInicial,
  anosDisponiveis,
  COLUNAS_CSV,
  linhasCsv,
  linhasDoAno,
  mesesDoAno,
  mesesParaResolver,
  motivoParaResolver,
  reformaEhDas,
  regimesVisiveis,
  ROTULO_SITUACAO,
  subtrair,
  totaisDoAno,
} from './regras';

const mes = (m: Partial<ResumoMes> & { competencia: string }): ResumoMes => ({ situacao: 'calculado', notas: 1, receita: '1000.00', total: '60.00', ...m });
const hist = (meses: ResumoMes[]): Historico => ({ atualizadoEm: '2026-11-20T12:00:00.000Z', meses });

describe('decimals', () => {
  it('subtracts exactly, with signs', () => {
    expect(subtrair('410.09', '400.10')).toBe('9.99');
    expect(subtrair('0.10', '0.30')).toBe('-0.20');
    expect(subtrair('-1.5', '+2')).toBe('-3.5');
  });
});

describe('mesesDoAno', () => {
  it('shows every month of a past year', () => {
    expect(mesesDoAno(2025, [], '2026-11')).toHaveLength(12);
  });
  it('stops at the current month, unless a later month has data', () => {
    expect(mesesDoAno(2026, [], '2026-03')).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(mesesDoAno(2026, ['2026-05'], '2026-03').at(-1)).toBe('2026-05');
  });
  it('a future year only up to its last month with data', () => {
    expect(mesesDoAno(2027, ['2027-02'], '2026-11')).toEqual(['2027-01', '2027-02']);
  });
});

describe('linhasDoAno (Simples)', () => {
  const h = hist([
    mes({ competencia: '2025-12', total: '50.00' }),
    mes({ competencia: '2026-01', total: '60.00', receita: '1000.00', notas: 3, vencimento: '2026-02-20', reforma: { cbs: '10.00', ibs: '1.00', total: '66.50' }, calculadoEm: '2026-02-01T10:00:00.000Z' }),
    mes({ competencia: '2026-02', situacao: 'pendente', total: null, pendencia: 'Informe o RBT12.' }),
    mes({ competencia: '2026-03', situacao: 'desatualizado', total: '70.00', pendencia: 'Os dados mudaram depois do cálculo: calcule de novo.' }),
    mes({ competencia: '2026-04', total: '65.00' }),
  ]);
  const linhas = linhasDoAno(h, 2026, 'simples', '2026-05');

  it('one row per month, "sem notas" where nothing was saved', () => {
    expect(linhas.map((l) => [l.competencia, l.situacao])).toEqual([
      ['2026-01', 'calculado'],
      ['2026-02', 'pendente'],
      ['2026-03', 'desatualizado'],
      ['2026-04', 'calculado'],
      ['2026-05', 'sem-notas'],
    ]);
  });

  it('difference with the previous month, across the year boundary', () => {
    expect(linhas[0]?.totalAnterior).toBe('50.00');
    expect(linhas[0]?.diferencaMesAnterior).toBe('10.00');
    expect(linhas[1]?.diferencaMesAnterior).toBeNull(); // pending: no total
    expect(linhas[2]?.diferencaMesAnterior).toBeNull(); // previous month pending
    expect(linhas[3]?.diferencaMesAnterior).toBe('-5.00');
  });

  it('reform simulation and its difference in R$', () => {
    expect(linhas[0]?.reforma).toEqual({ cbs: '10.00', ibs: '1.00', total: '66.50' });
    expect(linhas[0]?.diferencaReforma).toBe('6.50');
    expect(linhas[0]?.reformaEmVigor).toBe(false);
  });

  it('due date: the saved one, else day 20 moved to a business day', () => {
    expect(linhas[0]?.vencimento).toBe('2026-02-20');
    expect(linhas[0]?.vencimentoAdiado).toBe(false);
    // March 2026: 20/04/2026 is a Monday; April 2026: 20/05/2026 Wednesday
    expect(linhas[3]?.vencimento).toBe('2026-05-20');
    expect(linhas[1]?.vencimento).toBeNull();
  });

  it('keeps the reason of pending and out-of-date months', () => {
    expect(linhas[1]?.pendencia).toBe('Informe o RBT12.');
    expect(mesesParaResolver(linhas).map((l) => l.competencia)).toEqual(['2026-02', '2026-03']);
    expect(motivoParaResolver(linhas[2]!)).toMatch(/calcule de novo/);
  });

  it('year totals add only months with a value, exactly', () => {
    const t = totaisDoAno(linhas);
    expect(t).toMatchObject({ meses: 5, semNotas: 1, calculados: 2, desatualizados: 1, pendentes: 1, total: '195.00', receita: '4000.00', reforma: '66.50', diferencaReforma: '6.50' });
  });

  it('a due date on a non-business day is flagged', () => {
    // competência 2027-02: 20/03/2027 is a Saturday
    const l = linhasDoAno(hist([mes({ competencia: '2027-02' })]), 2027, 'simples', '2027-02');
    expect(l[1]?.vencimento).toBe('2027-03-22');
    expect(l[1]?.vencimentoAdiado).toBe(true);
  });
});

describe('reform rules', () => {
  it('a reform total that is only CBS + IBS is not compared with the DAS', () => {
    expect(reformaEhDas({ cbs: '10.00', ibs: '1.00', total: '11.00' }, '60.00')).toBe(false);
    expect(reformaEhDas({ cbs: '10.00', ibs: '1.00', total: '66.50' }, '60.00')).toBe(true);
    const [l] = linhasDoAno(hist([mes({ competencia: '2026-01', reforma: { cbs: '10.00', ibs: '1.00', total: '11.00' } })]), 2026, 'simples', '2026-01');
    expect(l?.reforma).toEqual({ cbs: '10.00', ibs: '1.00', total: null });
    expect(l?.diferencaReforma).toBeNull();
  });

  it('from 2027 the reform is in force: no difference', () => {
    const [l] = linhasDoAno(hist([mes({ competencia: '2027-01', reforma: { cbs: '10.00', ibs: '1.00', total: '60.00' } })]), 2027, 'simples', '2027-01');
    expect(l?.reformaEmVigor).toBe(true);
    expect(l?.diferencaReforma).toBeNull();
  });

  it('regime regular: no due date and no reform difference, the split is kept', () => {
    const [l] = linhasDoAno(hist([mes({ competencia: '2026-09', total: '186.40', reforma: { cbs: '167.76', ibs: '18.64', total: '186.40' } })]), 2026, 'regular', '2026-09').slice(-1);
    expect(l?.vencimento).toBeNull();
    expect(l?.diferencaReforma).toBeNull();
    expect(l?.reforma).toEqual({ cbs: '167.76', ibs: '18.64', total: '186.40' });
  });
});

describe('data read from storage is not trusted blindly', () => {
  it('invalid money counts as missing; a "calculated" month without total becomes pending', () => {
    const l = linhasDoAno(
      hist([
        mes({ competencia: '2026-01', receita: 'abc', total: '1,5' }),
        mes({ competencia: '2026-02', situacao: 'algo' as never, total: '12.00' }),
        mes({ competencia: '2026-02', total: '13.00' }), // repeated: the last wins
      ]),
      2026,
      'simples',
      '2026-02',
    );
    expect(l[0]).toMatchObject({ situacao: 'pendente', receita: null, total: null });
    expect(l[0]?.pendencia).toMatch(/calcule de novo/);
    expect(l[1]).toMatchObject({ situacao: 'calculado', total: '13.00' });
    expect(() => totaisDoAno(l)).not.toThrow();
  });
});

describe('years and regimes', () => {
  const a = hist([mes({ competencia: '2024-05' }), mes({ competencia: '2025-03' })]);
  it('lists the years with data plus the current one, newest first', () => {
    expect(anosDisponiveis([a, null], '2026-01')).toEqual([2026, 2025, 2024]);
  });
  it('opens the asked year, else the current one with data, else the latest past year with data', () => {
    expect(anoInicial('2024', [a], '2026-01')).toBe(2024);
    expect(anoInicial('1999', [a], '2026-01')).toBe(2025);
    expect(anoInicial(null, [a], '2026-01')).toBe(2025);
    expect(anoInicial(null, [hist([mes({ competencia: '2026-01' })])], '2026-01')).toBe(2026);
    expect(anoInicial(null, [null], '2026-01')).toBe(2026);
  });
  it("shows the company's regime and any other regime with saved months", () => {
    expect(regimesVisiveis('simples', { simples: null, regular: null })).toEqual(['simples']);
    expect(regimesVisiveis('simples', { simples: null, regular: a })).toEqual(['simples', 'regular']);
    expect(regimesVisiveis('regular', { simples: hist([]), regular: a })).toEqual(['regular']);
  });
  it('the other regime only in the years where it has months', () => {
    expect(regimesVisiveis('simples', { simples: null, regular: a }, 2025)).toEqual(['simples', 'regular']);
    expect(regimesVisiveis('simples', { simples: null, regular: a }, 2026)).toEqual(['simples']);
    // the company's own regime is always there (its empty state invites to calculate)
    expect(regimesVisiveis('regular', { simples: a, regular: null }, 2024)).toEqual(['regular', 'simples']);
  });
});

describe('CSV', () => {
  it('one row per month plus the year total, Excel pt-BR format', () => {
    const linhas = linhasDoAno(hist([mes({ competencia: '2026-01', total: '1234.5', receita: '20000', reforma: { cbs: '10', ibs: '1', total: '1300.00' } })]), 2026, 'simples', '2026-02');
    const csv = gerarCsv(COLUNAS_CSV, linhasCsv('simples', 2026, linhas));
    const [cab, jan, fev, total] = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(cab).toBe(
      'Regime;Mês;Situação;Motivo da pendência;Notas;Receita;Valor devido;Vencimento do DAS;Diferença com o mês anterior;Reforma: CBS;Reforma: IBS;Reforma: total;Diferença com a reforma;Calculado em',
    );
    expect(jan).toBe('Simples Nacional;01/2026;Calculado;;1;20000,00;1234,50;20/02/2026;;10,00;1,00;1300,00;65,50;');
    expect(fev).toBe('Simples Nacional;02/2026;Sem notas;;0;;;;;;;;;');
    expect(total).toBe('Simples Nacional;Total de 2026;1 de 2 meses com valor;;1;20000,00;1234,50;;;10,00;1,00;1300,00;65,50;');
  });
});

describe('a month whose invoices are all out of the calculation (third review wave)', () => {
  it('is "Só notas fora do cálculo", not "Sem notas", and counts its invoices apart', () => {
    const h = montarHistorico([
      { competencia: '2026-04', situacao: 'so-fora', notas: 0, foraDoCalculo: 3, receita: '0.00', total: null, pendencia: null },
      { competencia: '2026-05', situacao: 'calculado', notas: 2, receita: '1000.00', total: '60.00', pendencia: null },
    ]);
    const linhas = linhasDoAno(h, 2026, 'simples', '2026-06');
    expect(linhas.find((l) => l.competencia === '2026-04')).toMatchObject({ situacao: 'so-fora', total: null, pendencia: null, foraDoCalculo: 3 });
    expect(ROTULO_SITUACAO['so-fora']).toBe('Só notas fora do cálculo');
    const t = totaisDoAno(linhas);
    expect([t.soFora, t.notasFora, t.pendentes, t.notas]).toEqual([1, 3, 0, 2]);
    // the month after it has no difference against an amount that does not exist
    expect(linhas.find((l) => l.competencia === '2026-05')?.diferencaMesAnterior).toBeNull();
  });
});
