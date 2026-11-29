import { describe, expect, it } from 'vitest';
import { cnpjValido, cpfValido, formatarDocumento, normalizarDocumento, validarDocumento } from './documento';

describe('CNPJ/CPF of the empresa', () => {
  it('numeric and alphanumeric CNPJ check digits', () => {
    expect(cnpjValido('11222333000181')).toBe(true);
    expect(cnpjValido('11222333000182')).toBe(false);
    expect(cnpjValido('12ABC34501DE35')).toBe(true); // example published by the Receita (alphanumeric CNPJ)
    expect(cnpjValido('12ABC34501DE36')).toBe(false);
    expect(cnpjValido('00000000000000')).toBe(false);
  });
  it('CPF check digits', () => {
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('52998224726')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
  });
  it('validates what the person typed', () => {
    expect(validarDocumento('')).toEqual({ ok: true, valor: null });
    expect(validarDocumento('11.222.333/0001-81')).toEqual({ ok: true, valor: '11222333000181' });
    expect(validarDocumento('12.abc.345/01de-35')).toEqual({ ok: true, valor: '12ABC34501DE35' });
    expect(validarDocumento('529.982.247-25')).toEqual({ ok: true, valor: '52998224725' });
    expect(validarDocumento('11.222.333/0001-80')).toMatchObject({ ok: false, erro: expect.stringMatching(/CNPJ/) });
    expect(validarDocumento('123')).toMatchObject({ ok: false, erro: expect.stringMatching(/14 caracteres/) });
  });
  it('formats', () => {
    expect(normalizarDocumento(' 11.222.333/0001-81 ')).toBe('11222333000181');
    expect(formatarDocumento('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatarDocumento('52998224725')).toBe('529.982.247-25');
  });
});
