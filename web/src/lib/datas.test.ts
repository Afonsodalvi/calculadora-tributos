// F10 (aplicacao-revisao.test.js): the default date is the LOCAL date, not the UTC one.
process.env.TZ = 'America/Sao_Paulo';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { diasSemExpedienteBancario, ehDiaUtil, hoje, janelaRbt12, mesAtual, mesesEntre, somarMeses, vencimentoDas } from './datas';

afterEach(() => {
  vi.useRealTimers();
});

describe('hoje (local date)', () => {
  it('31/12 at 22:30 in Brasília is still 31/12 (UTC is already 1/1)', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T22:30:00-03:00') });
    expect(new Date().toISOString().slice(0, 10)).toBe('2027-01-01');
    expect(hoje()).toBe('2026-12-31');
    expect(mesAtual()).toBe('2026-12');
  });
});

describe('months', () => {
  it('somarMeses crosses years', () => {
    expect(somarMeses('2027-01', -1)).toBe('2026-12');
    expect(somarMeses('2026-11', 2)).toBe('2027-01');
    expect(mesesEntre('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
  });
  it('RBT12 window changes in 2027 (m−13 to m−2)', () => {
    expect(janelaRbt12('2026-11')).toEqual({ inicio: '2025-11', fim: '2026-10' });
    expect(janelaRbt12('2027-03')).toEqual({ inicio: '2026-02', fim: '2027-01' });
  });
});

describe('vencimentoDas: day 20 of the next month, next business day when there is no banking', () => {
  it('a Saturday moves to Monday', () => {
    expect(vencimentoDas('2027-02')).toEqual({ data: '2027-03-22', ajustado: true, original: '2027-03-20' });
    expect(vencimentoDas('2023-12')).toEqual({ data: '2024-01-22', ajustado: true, original: '2024-01-20' });
  });
  it('20/11 (Consciência Negra, national since 2024) moves to the next business day', () => {
    expect(vencimentoDas('2026-10')).toEqual({ data: '2026-11-23', ajustado: true, original: '2026-11-20' });
  });
  it('a business day stays', () => {
    expect(vencimentoDas('2026-09')).toEqual({ data: '2026-10-20', ajustado: false, original: '2026-10-20' });
  });
  it('movable holidays (Easter 2027 = 28/03)', () => {
    const d = diasSemExpedienteBancario(2027);
    expect(d.has('2027-02-08')).toBe(true); // Carnaval Monday
    expect(d.has('2027-02-09')).toBe(true); // Carnaval Tuesday
    expect(d.has('2027-03-26')).toBe(true); // Good Friday
    expect(d.has('2027-05-27')).toBe(true); // Corpus Christi
    expect(ehDiaUtil('2027-03-26')).toBe(false);
    expect(ehDiaUtil('2027-03-25')).toBe(true);
  });
});
