import { describe, expect, it } from 'vitest';
import { arredondar, compararDecimais, ehDecimal, formatarDecimal, parseValor, somarDecimais, somarLista } from './decimal';

describe('parseValor (exact port of public/js/comum.js)', () => {
  it('reads pt-BR and dot-decimal text as exact decimal text', () => {
    expect(parseValor('10.000,50')).toBe('10000.50');
    expect(parseValor('10000.50')).toBe('10000.50');
    expect(parseValor('R$ 1.234,5')).toBe('1234.50');
    expect(parseValor('1234')).toBe('1234.00');
    expect(parseValor(' 0,1 ')).toBe('0.10');
    expect(parseValor('007')).toBe('7.00');
    expect(parseValor('12%')).toBe('12.00');
    expect(parseValor('1 234,56')).toBe('1234.56');
  });
  it('refuses negatives, letters, too many places and empty text', () => {
    for (const t of ['-1', 'abc', '1,234', '1.000', '1.2.3', '', '   ', null, undefined, '1e3', '1,2,3']) expect(parseValor(t)).toBeNull();
  });
  it('with 4 places keeps the places typed (no padding)', () => {
    expect(parseValor('8,8', 4)).toBe('8.8');
    expect(parseValor('0,0500', 4)).toBe('0.0500');
    expect(parseValor('10', 4)).toBe('10');
    expect(parseValor('1.000', 4)).toBe('1.000');
    expect(parseValor('1,23456', 4)).toBeNull();
  });
  it('never goes through float (huge values stay exact)', () => {
    expect(parseValor('9007199254740993,01')).toBe('9007199254740993.01');
  });
});

describe('somarDecimais (regressão SEC-3 of aplicacao-revisao.test.js)', () => {
  it('adds exactly, scale = the larger scale (BigDecimal.add)', () => {
    expect(somarDecimais('0.10', '0.20')).toBe('0.30');
    expect(somarDecimais('9007199254740993.01', '0.01')).toBe('9007199254740993.02');
    expect(somarDecimais('1.5', '-2.25')).toBe('-0.75');
    expect(somarDecimais('0', '0.00')).toBe('0.00');
    expect(somarDecimais('1E+2', '0.5')).toBe('100.5');
    expect(() => somarDecimais('abc', '1')).toThrow(/inválido/);
  });
  it('keeps the old rule for empty text (counts as zero)', () => {
    expect(somarDecimais('', '1')).toBe('1');
  });
  it('somarLista skips empty values', () => {
    expect(somarLista(['1.10', null, '', '2.205'])).toBe('3.305');
    expect(somarLista([])).toBe('0.00');
  });
});

describe('compararDecimais, arredondar, formatarDecimal', () => {
  it('compares exactly', () => {
    expect(compararDecimais('3600000', '3600000.01')).toBe(-1);
    expect(compararDecimais('10.0', '10')).toBe(0);
    expect(compararDecimais('-1', '-2')).toBe(1);
  });
  it('rounds half away from zero', () => {
    expect(arredondar('2.345', 2)).toBe('2.35');
    expect(arredondar('-2.345', 2)).toBe('-2.35');
    expect(arredondar('2.344', 2)).toBe('2.34');
    expect(arredondar('2.3', 2)).toBe('2.30');
    expect(arredondar(9.5, 0)).toBe('10');
  });
  it('formats pt-BR exactly', () => {
    expect(formatarDecimal('10000.5', 2)).toBe('10.000,50');
    expect(formatarDecimal('1234567.891', 2)).toBe('1.234.567,89');
    expect(formatarDecimal('-0.75', 2)).toBe('-0,75');
    expect(formatarDecimal('0.0001', 2)).toBe('0,00');
    expect(formatarDecimal('16.666666', 2, 4)).toBe('16,6667');
    expect(formatarDecimal('16.5', 2, 4)).toBe('16,50');
    expect(formatarDecimal('8.8', 0, 4)).toBe('8,8');
    expect(formatarDecimal('10', 0, 4)).toBe('10');
    expect(formatarDecimal('9007199254740993.01', 2)).toBe('9.007.199.254.740.993,01');
    expect(formatarDecimal(9.5, 2)).toBe('9,50');
  });
  it('ehDecimal', () => {
    expect(ehDecimal('1')).toBe(true);
    expect(ehDecimal('')).toBe(false);
    expect(ehDecimal('x')).toBe(false);
    expect(ehDecimal(null)).toBe(false);
  });
});
