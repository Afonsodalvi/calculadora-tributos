import { describe, expect, it } from 'vitest';
import { celulaCsv, gerarCsv, nomeDeArquivo } from './csv';

describe('CSV for Excel in Portuguese', () => {
  const linhas = [
    { nota: '228', cliente: 'Escola "Aurora"; filial', valor: '1234.50', data: '2027-02-15', excluida: false },
    { nota: '229', cliente: '=HYPERLINK("x")', valor: '-0.75', data: null, excluida: true },
  ];
  const csv = gerarCsv(
    [
      { titulo: 'Nota', valor: (l) => l.nota },
      { titulo: 'Cliente', valor: (l) => l.cliente },
      { titulo: 'Valor (R$)', valor: (l) => l.valor, tipo: 'decimal', casas: 2 },
      { titulo: 'Emissão', valor: (l) => l.data, tipo: 'data' },
      { titulo: 'Fora do cálculo', valor: (l) => l.excluida },
    ],
    linhas,
  );
  it('starts with the UTF-8 BOM, uses ";" and CRLF', () => {
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.split('\r\n')).toEqual([
      '﻿Nota;Cliente;Valor (R$);Emissão;Fora do cálculo',
      '228;"Escola ""Aurora""; filial";1234,50;15/02/2027;não',
      `229;"'=HYPERLINK(""x"")";-0,75;;sim`,
      '',
    ]);
  });
  it('quotes only when needed', () => {
    expect(celulaCsv('simples')).toBe('simples');
    expect(celulaCsv('a;b')).toBe('"a;b"');
    expect(celulaCsv('linha\nnova')).toBe('"linha\nnova"');
    expect(celulaCsv(' espaço')).toBe('" espaço"');
  });
  it('big decimals have no thousand separator', () => {
    const t = gerarCsv([{ titulo: 'v', valor: (x: string) => x, tipo: 'decimal', casas: 2 }], ['1234567.8']);
    expect(t.split('\r\n')[1]).toBe('1234567,80');
  });
  it('codes stay text in Excel (="…"), only when they are plain codes', () => {
    const t = gerarCsv(
      [{ titulo: 'Código', valor: (x: string | number | null) => x, tipo: 'codigo' }],
      ['000001', '35260211222333000181550010000001231000001234', '08119000', '12.ABC.345/01DE-35', 7, '', null, '=1+1', '0001;x', '-1+2', '00 1'],
    );
    expect(t.replace(/^﻿/, '').split('\r\n')).toEqual([
      'Código',
      '"=""000001"""',
      '"=""35260211222333000181550010000001231000001234"""',
      '"=""08119000"""',
      '"=""12.ABC.345/01DE-35"""',
      '"=""7"""',
      '',
      '',
      "'=1+1", // not a plain code: the usual guard against formulas
      '"0001;x"',
      "'-1+2",
      '00 1',
      '',
    ]);
  });
  it('file names', () => {
    expect(nomeDeArquivo('Padaria São João Ltda.')).toBe('padaria-sao-joao-ltda');
  });
});

describe('periodoDeArquivo', () => {
  it('first and last month of what the file holds, in any order; "sem-mes" without one', async () => {
    const { periodoDeArquivo } = await import('./csv');
    expect(periodoDeArquivo(['2026-05', '2025-09', '2026-04', '2026-05', null])).toBe('2025-09-a-2026-05');
    expect(periodoDeArquivo(['2027-02'])).toBe('2027-02');
    expect(periodoDeArquivo([undefined, ''])).toBe('sem-mes');
  });
});
