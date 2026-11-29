// @vitest-environment node
// Ports "Regressão (SEC-3)" of aplicacao-revisao.test.js (client part: batching and exact sums)
import { describe, expect, it } from 'vitest';
import type { CalcularRegularResposta, ResumoMesRegular, SimplesCalcularResposta } from '../tipos';
import { juntarCalculos, juntarSimples, lotes, lotesSimples } from './lotes';

const item = { numero: 1, nbs: '122011200', cst: '200', cClassTrib: '200028', baseCalculo: '1200.00' };
const op = (i: number, n: number) => ({ notaId: `l${i}`, tipo: 'Digitado', tpDoc: 91, data: i % 2 ? '2027-04-10' : '2027-03-10', municipio: 4314902, itens: Array.from({ length: n }, (_, k) => ({ ...item, numero: k + 1 })) });

const resumo = (mes: string, v: Partial<ResumoMesRegular>): ResumoMesRegular => ({ mes, notas: 1, vBC: '0', vCBS: '0', vIBSUF: '0', vIBSMun: '0', vIBS: '0', vIS: '0', total: '0', notasNaoCalculadas: 0, itensNaoCalculados: 0, ...v });

describe('lotes (requests under the server limits)', () => {
  it('6,300 items split in 5 + 2 operations (one request of all was refused with 400)', () => {
    const operacoes = Array.from({ length: 7 }, (_, i) => op(i, 900));
    expect(lotes(operacoes, (x) => x).map((p) => p.length)).toEqual([5, 2]);
  });
  it('500 notes per request and 1.5 MB of JSON', () => {
    expect(lotes(Array.from({ length: 1001 }, (_, i) => ({ nota: { id: i } }))).map((p) => p.length)).toEqual([500, 500, 1]);
    const grande = { nota: { texto: 'x'.repeat(600 * 1024) } };
    expect(lotes([grande, grande, grande]).map((p) => p.length)).toEqual([2, 1]);
  });
});

describe('juntarCalculos (month summaries added up exactly)', () => {
  it('adds values with BigInt and counts, keeps results in order', () => {
    const a: CalcularRegularResposta = { resultados: [{ notaId: 'a' } as never], resumo: [resumo('2027-04', { vBC: '0.10', total: '9007199254740993.01', notasNaoCalculadas: 1 }), resumo('2027-03', { vCBS: '1.5' })], naoCalculadasSemMes: 1 };
    const b: CalcularRegularResposta = { resultados: [{ notaId: 'b' } as never], resumo: [resumo('2027-04', { vBC: '0.20', total: '0.01', itensNaoCalculados: 2 })], naoCalculadasSemMes: 0 };
    const j = juntarCalculos([a, b]);
    expect(j.resultados.map((r) => r.notaId)).toEqual(['a', 'b']);
    expect(j.resumo.map((m) => m.mes)).toEqual(['2027-03', '2027-04']);
    expect(j.resumo[1]).toMatchObject({ vBC: '0.30', total: '9007199254740993.02', notas: 2, notasNaoCalculadas: 1, itensNaoCalculados: 2 });
    expect(j.naoCalculadasSemMes).toBe(1);
    expect(a.resumo[0]?.vBC).toBe('0.10'); // inputs untouched
  });
});

describe('lotesSimples (whole months per request)', () => {
  it('packs months without splitting one', () => {
    const notas = [
      ...Array.from({ length: 3 }, (_, i) => ({ id: `a${i}`, competencia: '2027-01' })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: `b${i}`, competencia: '2027-02' })),
      { id: 'sem', competencia: null },
    ];
    const r = lotesSimples(notas, { notas: 4, bytes: 1e9, itens: 1e9 });
    expect(r.lotes.map((l) => l.map((n) => n.id))).toEqual([['sem', 'a0', 'a1', 'a2'], ['b0', 'b1', 'b2']]);
    expect(r.mesesGrandes).toEqual([]);
  });
  it('reports a month that alone passes the limits', () => {
    const notas = Array.from({ length: 5 }, (_, i) => ({ id: `${i}`, competencia: '2027-01', itens: [1, 2, 3] }));
    expect(lotesSimples(notas, { notas: 100, bytes: 1e9, itens: 10 }).mesesGrandes).toEqual(['2027-01']);
  });
  it('juntarSimples orders the months', () => {
    const p = (c: string): SimplesCalcularResposta => ({ meses: [{ competencia: c, notas: [], receitaTotal: '0.00', pendencias: [], foraDoCalculo: [] }], erros: [{ nota: c, erro: 'x' }] });
    expect(juntarSimples([p('2027-02'), p('2027-01')]).meses.map((m) => m.competencia)).toEqual(['2027-01', '2027-02']);
  });
});
