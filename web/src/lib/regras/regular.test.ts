import { describe, expect, it } from 'vitest';
import type { NotaLida, OperacaoRegular, ResultadoRegular } from '../tipos';
import { aliquotasParaEnvio, CAMPOS_ITEM, CAMPOS_OP, completarOperacao, conferenciaComNota, desde2027, enxugarOperacao, errosDoResultado, operacaoDigitada, ordenarPorData, problemasDoResultado, temAliquotaIS, verificarAntesDeCalcular } from './regular';
import { identidade } from './notas';

const base: OperacaoRegular = {
  notaId: 'n1',
  tipo: 'NF-e',
  numero: '10',
  tpDoc: 55,
  data: '2027-03-10',
  municipio: 4314902,
  origem: { data: 'data de emissão', municipio: 'município do destinatário' },
  avisos: ['aviso do preparo'],
  emitente: 'Fornecedor',
  itens: [{ numero: 1, ncm: '10063021', cst: '000', cClassTrib: '000001', baseCalculo: null, descricao: 'Arroz', declarado: { vCBS: '0.90' }, gComponentesBC: { vProd: '100.00' } }],
};

describe('regime regular client rules (public/js/regular.js)', () => {
  it('enxugarOperacao keeps only CAMPOS_OP / CAMPOS_ITEM (no null values)', () => {
    const e = enxugarOperacao(base);
    expect(Object.keys(e).every((k) => k === 'itens' || (CAMPOS_OP as readonly string[]).includes(k))).toBe(true);
    expect(e).toEqual({ notaId: 'n1', numero: '10', tipo: 'NF-e', data: '2027-03-10', municipio: 4314902, tpDoc: 55, itens: [{ numero: 1, ncm: '10063021', cst: '000', cClassTrib: '000001', gComponentesBC: { vProd: '100.00' } }] });
    expect(Object.keys(e.itens?.[0] ?? {}).every((k) => (CAMPOS_ITEM as readonly string[]).includes(k))).toBe(true);
  });
  it('2027 rates and IS', () => {
    expect(desde2027({ data: '2027-01-01' })).toBe(true);
    expect(desde2027({ data: '2026-12-31' })).toBe(false);
    expect(desde2027({ data: null })).toBe(false);
    expect(temAliquotaIS({ aliquotasIS: { adRem: '1.5' } })).toBe(true);
    expect(temAliquotaIS({})).toBe(false);
    expect(aliquotasParaEnvio({ cbs: '', ibsEstadual: '0.05' })).toBeNull();
    expect(aliquotasParaEnvio({ cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' })).toEqual({ cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' });
  });
  it('checks before calculating, in the old order', () => {
    expect(verificarAntesDeCalcular([], {})?.mensagem).toBe('Nenhuma nota para calcular.');
    expect(verificarAntesDeCalcular([{ ...base, municipio: null }], {})).toMatchObject({ alvo: 'municipio', operacoes: ['n1'] });
    expect(verificarAntesDeCalcular([base], { cbs: '8.8' })).toMatchObject({ alvo: 'aliquotas', mensagem: 'A partir de 2027 informe as alíquotas de CBS, IBS estadual e IBS municipal (passo 2).' });
    const comIS = { ...base, itens: [{ ...base.itens[0]!, impostoSeletivo: { cst: '000' } }] };
    const todas = { cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' };
    expect(verificarAntesDeCalcular([comIS], todas)).toMatchObject({ alvo: 'aliquota-is' });
    expect(verificarAntesDeCalcular([{ ...comIS, itens: [{ ...comIS.itens[0]!, aliquotasIS: { adValorem: '10' } }] }], todas)).toBeNull();
    expect(verificarAntesDeCalcular([{ ...base, data: '2026-09-01' }], {})).toBeNull();
  });
  it('completarOperacao keeps what the exclusion rules need', () => {
    const n = { id: 'K', chave: 'k-1', prestador: { doc: '11.111.111/0001-11', nome: 'Emitente' }, tomador: { nome: 'Cliente' }, arquivo: 'a.xml', substitui: null, ignorar: 'nota cancelada', avisos: ['da leitura'] } as unknown as NotaLida;
    const o = completarOperacao(base, n, identidade(n));
    expect(o).toMatchObject({ emitente: 'Emitente', emitenteDoc: '11111111000111', destinatario: 'Cliente', chave: 'K1', ignorarNota: 'nota cancelada', avisos: ['da leitura', 'aviso do preparo'] });
  });
  it('operacaoDigitada', () => {
    expect(operacaoDigitada({ seq: 3, data: '2026-11-28', tpDoc: 91, municipio: 4113700, servico: true, codigo: '101011100', cClassTrib: '200028', valor: '1200.00', descricao: null })).toEqual({
      notaId: 'manual-3', tipo: 'Digitado', numero: null, tpDoc: 91, data: '2026-11-28', municipio: 4113700, origem: { data: 'digitada', municipio: 'escolhido' }, avisos: [],
      itens: [{ numero: 1, descricao: null, nbs: '101011100', cst: '200', cClassTrib: '200028', baseCalculo: '1200.00', quantidade: '1', unidade: 'UN' }],
    });
  });
  it('result helpers', () => {
    const r = (o: Partial<ResultadoRegular>): ResultadoRegular => ({ notaId: 'n1', numero: '10', tipo: 'NF-e', data: '2027-03-10', entrada: {}, status: 200, resposta: {}, simulado: null, ...o });
    const ok = r({ resposta: { objetos: [{ nObj: 1, estadoItem: 'CALCULADO', tribCalc: { IBSCBS: { gIBSCBS: { gCBS: { vCBS: 0.9 }, gIBSUF: { vIBSUF: 0.05 } } } } }, { nObj: 2, estadoItem: 'INCONSISTENCIA_ENTRADA', erros: [{ code: 'REG-005', detail: 'Classificação não encontrada' }] }] } });
    expect(problemasDoResultado(ok)).toEqual(['Item 2: Dados da nota inconsistentes — REG-005: Classificação não encontrada']);
    expect(conferenciaComNota(base, ok)).toEqual([]);
    expect(conferenciaComNota({ itens: [{ ...base.itens[0]!, declarado: { vCBS: '1.00' } }] }, ok)).toEqual(['CBS na nota R$ 1,00, oficial R$ 0,90']);
    expect(conferenciaComNota({ itens: [{ ...base.itens[0]!, declarado: null }] }, ok)).toBeNull();
    expect(errosDoResultado(r({ status: 422, data: '2025-09-01', resposta: { errors: [{ code: 'REG-001', detail: 'Data' }] } }))).toEqual({ antesDe2026: true, erros: 'REG-001: Data' });
    expect(errosDoResultado(r({ status: 500, resposta: {} })).erros).toBe('HTTP 500');
    expect(ordenarPorData([{ data: '2027-02-01' }, { data: '2026-12-01' }]).map((x) => x.data)).toEqual(['2026-12-01', '2027-02-01']);
  });
});
