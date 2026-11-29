// @vitest-environment node
// The worked examples of "Como calculamos" run through the real DAS module (src/simples/das.js with
// data/anexos.json): if the law tables or the code change, the help text has to change with them.
import { beforeAll, describe, expect, it } from 'vitest';
import { importarDoRepo, lerDoRepo } from '../../testes/repo';
import { leiDoPeriodo } from './Sobre';

interface DecLike {
  toString(): string;
  isZero(): boolean;
}
interface Receita {
  anexo: string;
  faixa: number;
  total: DecLike;
  aliquotaEfetiva: DecLike;
  fatorR: DecLike | null;
  tetoIssAplicado: boolean;
  tributos: Record<string, { percentual: DecLike; valor: DecLike }>;
}
interface Das {
  calcularReceita(p: Record<string, unknown>): Receita;
}
type Dec = { of(v: string): DecLike; ZERO: DecLike };

let das: Das;
let D: Dec;
const tabelas = JSON.parse(lerDoRepo('data/anexos.json')) as { periodos: { id: string; anexos: Record<string, { faixas: { reparticao: Record<string, string> }[] }> }[] };

beforeAll(async () => {
  const { criarDas } = await importarDoRepo<{ criarDas: (t: unknown) => Das }>('src/simples/das.js');
  ({ Dec: D } = await importarDoRepo<{ Dec: Dec }>('src/core/decimal.js'));
  das = criarDas(tabelas);
});

const receita = (rbt12: string, valor: string, extra: Record<string, unknown> = {}) =>
  das.calcularReceita({ competencia: '2026-03', rbt12: D.of(rbt12), folha12: null, valor: D.of(valor), das: { anexo: 'III' }, ...extra });
const num = (d: DecLike) => Number(d.toString());

describe('Como calculamos: the Simples examples', () => {
  it('Anexo III, RBT12 R$ 600.000,00, R$ 50.000,00 in the month: 3ª faixa, 10,56%, DAS R$ 5.280,00 split as in the table', () => {
    const r = receita('600000', '50000');
    expect(r.faixa).toBe(3);
    expect(num(r.aliquotaEfetiva)).toBeCloseTo(10.56, 10);
    expect(r.total.toString()).toBe('5280.00');
    const valores = Object.fromEntries(Object.entries(r.tributos).map(([t, v]) => [t, v.valor.toString()]));
    expect(valores).toEqual({ IRPJ: '211.20', CSLL: '184.80', COFINS: '720.19', PIS: '156.29', CPP: '2291.52', ISS: '1716.00' });
  });

  it('Fator "r": folha R$ 180.000,00 (r = 30%) stays in III; R$ 120.000,00 (r = 20%) goes to V, 17,85%, DAS R$ 8.925,00', () => {
    const fatorR = { das: { anexo: 'V', anexoFatorR: 'III' } };
    const iii = receita('600000', '50000', { ...fatorR, folha12: D.of('180000') });
    expect(iii.anexo).toBe('III');
    expect(num(iii.fatorR as DecLike)).toBeCloseTo(0.3, 10);
    expect(iii.total.toString()).toBe('5280.00');
    const v = receita('600000', '50000', { ...fatorR, folha12: D.of('120000') });
    expect(v.anexo).toBe('V');
    expect(num(v.aliquotaEfetiva)).toBeCloseTo(17.85, 10);
    expect(v.total.toString()).toBe('8925.00');
    // no payroll → r = 1%; no revenue with payroll → r = 28%
    expect(num(receita('600000', '50000', { ...fatorR, folha12: D.ZERO }).fatorR as DecLike)).toBeCloseTo(0.01, 10);
    expect(num(receita('0', '1000', { ...fatorR, folha12: D.of('1000') }).fatorR as DecLike)).toBeCloseTo(0.28, 10);
  });

  it('teto do ISS: RBT12 R$ 2.400.000,00 gives 15,765% and the ISS stays at 5%', () => {
    const r = receita('2400000', '100000');
    expect(r.faixa).toBe(5);
    expect(num(r.aliquotaEfetiva)).toBeCloseTo(15.765, 10);
    expect(r.tetoIssAplicado).toBe(true);
    expect(num(r.tributos.ISS?.percentual as DecLike)).toBeCloseTo(5, 10);
  });

  it('ISS retido: R$ 5.280,00 − R$ 1.716,00 = R$ 3.564,00; RBT12 zero counts as R$ 1,00 (1ª faixa)', () => {
    expect(receita('600000', '50000', { issRetido: true }).total.toString()).toBe('3564.00');
    const inicio = receita('0', '1000');
    expect(inicio.faixa).toBe(1);
    expect(num(inicio.aliquotaEfetiva)).toBeCloseTo(6, 10);
  });

  it('the CBS/IBS/ISS table of the Anexo III, 3ª faixa, by period', () => {
    const linha = (id: string) => tabelas.periodos.find((p) => p.id === id)?.anexos.III?.faixas[2]?.reparticao ?? {};
    expect(linha('lc123-lc155-2018-2026')).toMatchObject({ COFINS: '13.64', PIS: '2.96', ISS: '32.5' });
    expect(linha('lc214-2027-2028')).toMatchObject({ CBS: '16.41', IBS: '0.19', ISS: '32.5' });
    expect(linha('lc214-2029')).toMatchObject({ CBS: '16.6', IBS: '3.25', ISS: '29.25' });
    expect(linha('lc214-2032')).toMatchObject({ CBS: '16.6', IBS: '13', ISS: '19.5' });
    expect(linha('lc214-2033-em-diante')).toMatchObject({ CBS: '16.6', IBS: '32.5' });
    expect(linha('lc214-2033-em-diante').ISS).toBeUndefined();
  });

  it('every period of the tables has a plain description in "Sobre"', () => {
    for (const p of tabelas.periodos) expect(leiDoPeriodo(p.id), p.id).toMatch(/^tabelas da LC (123\/2006|214\/2025)/);
  });
});
