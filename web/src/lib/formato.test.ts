import { describe, expect, it } from 'vitest';
import { brl, capital, codigoServico, contemTermos, dataBR, dataLocalBR, mesCurto, mesLongo, mesNumerico, mesValido, nbsFmt, ncmFmt, pctBR, plural } from './formato';

const NBSP = ' ';

describe('formatting pt-BR (same output as public/js/comum.js)', () => {
  it('brl matches Intl pt-BR currency', () => {
    const intl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    for (const v of ['0', '1', '1234.5', '410.09', '-0.75', '1000000', '0.005', '12.345']) expect(brl(v)).toBe(intl.format(Number(v)));
    expect(brl('9007199254740993.01')).toBe(`R$${NBSP}9.007.199.254.740.993,01`);
    expect(brl('')).toBe('—');
    expect(brl(null)).toBe('—');
    expect(brl('abc')).toBe('—');
  });
  it('pctBR matches toLocaleString with min/max places', () => {
    const velho = (v: string, max = 4, min = 2) => `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max })}%`;
    for (const [v, max, min] of [['16.666666', 4, 2], ['33.3333', 4, 2], ['0.9', 2, 2], ['13.33', 6, 2], ['25', 2, 0], ['1', 4, 2]] as const) expect(pctBR(v, max, min)).toBe(velho(v, max, min));
    expect(pctBR(null)).toBe('—');
  });
  it('months, dates and codes', () => {
    expect(mesValido('2026-11')).toBe(true);
    expect(mesValido('2026-13')).toBe(false);
    expect(mesLongo('2027-02')).toBe('fevereiro de 2027');
    expect(capital(mesLongo('2027-02'))).toBe('Fevereiro de 2027');
    expect(mesCurto('2027-02')).toBe('fev/2027');
    expect(mesNumerico('2027-02')).toBe('02/2027');
    expect(dataBR('2027-02-15')).toBe('15/02/2027');
    expect(dataBR(null)).toBe('—');
    expect(codigoServico('010101')).toBe('01.01.01');
    expect(nbsFmt('101011100')).toBe('1.0101.11.00');
    expect(ncmFmt('10063021')).toBe('1006.30.21');
  });
  it('plural and search', () => {
    expect(plural(1, 'nota', 'notas')).toBe('1 nota');
    expect(plural(1234, 'nota', 'notas')).toBe('1.234 notas');
    expect(contemTermos('Educação infantil — 200028', 'educacao 2000')).toBe(true);
    expect(contemTermos('São Paulo/SP', 'sao rio')).toBe(false);
  });
});

describe('dataLocalBR', () => {
  it('a timestamp is shown on the local calendar, never the UTC day', () => {
    // 22:30 local time: in Brazil the UTC text is already the next day
    const noite = new Date(2026, 10, 28, 22, 30).toISOString();
    expect(dataLocalBR(noite)).toBe('28/11/2026');
    expect(dataLocalBR(new Date(2026, 0, 1, 0, 5).toISOString())).toBe('01/01/2026');
  });
  it('a plain date stays the same day; empty and invalid values', () => {
    expect(dataLocalBR('2026-11-28')).toBe('28/11/2026');
    expect(dataLocalBR(null)).toBe('—');
    expect(dataLocalBR('')).toBe('—');
    expect(dataLocalBR('ontem')).toBe('ontem');
  });
});
