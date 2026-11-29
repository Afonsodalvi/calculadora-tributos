// @vitest-environment node
// Pure rules of the Consultas screen. The synonyms are checked against the official classification
// table itself (data/calculadora-pro.db through the server's own dados-abertos service), so a new
// base version that renames a description makes this test fail instead of a search silently
// finding nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { caminhoRepo, importarDoRepo } from '../../testes/repo';
import type { ClassificacaoTributaria } from '../../lib/tipos';
import {
  dataValida,
  descreverCreditoPresumido,
  descreverNomenclatura,
  descreverReducao,
  documentosAceitos,
  expansoes,
  filtrarClassificacoes,
  lerCodigoNomenclatura,
  mensagemSemAliquota,
  paginar,
  SINONIMOS,
  versaoEmPalavras,
} from './regras';

interface Banco {
  close(): void;
}
let banco: Banco;
let lista: ClassificacaoTributaria[];

beforeAll(async () => {
  const { abrirBanco } = await importarDoRepo<{ abrirBanco: (p: string) => Banco }>('src/core/db.js');
  const { criarServicoDadosAbertos } = await importarDoRepo<{
    criarServicoDadosAbertos: (b: Banco) => { consultarClassificacoesTributariasCbsIbs: (d: unknown) => Record<string, unknown>[] };
  }>('src/regime-regular/dados-abertos/servico.js');
  const { lerIsoLocalDate } = await importarDoRepo<{ lerIsoLocalDate: (t: string) => unknown }>('src/regime-regular/dados-abertos/datas.js');
  banco = abrirBanco(caminhoRepo('data/calculadora-pro.db'));
  // through JSON, as the browser gets it (decimals become numbers)
  lista = JSON.parse(JSON.stringify(criarServicoDadosAbertos(banco).consultarClassificacoesTributariasCbsIbs(lerIsoLocalDate('2026-06-01')))) as ClassificacaoTributaria[];
});
afterAll(() => banco?.close());

const cod = (r: { achadas: ClassificacaoTributaria[] }) => r.achadas.map((c) => c.codigo);

describe('classification search with everyday words', () => {
  it('the official table is there (170+ classifications in 2026)', () => {
    expect(lista.length).toBeGreaterThan(150);
    expect(lista.find((c) => c.codigo === '200028')?.descricao).toMatch(/educação/i);
  });

  it('every expansion of the synonyms map finds at least one official classification', () => {
    const semResultado = SINONIMOS.flatMap((s) => s.buscar).filter((b) => filtrarClassificacoes(lista, b).achadas.length === 0);
    expect(semResultado).toEqual([]);
  });

  it('"cesta básica" used to find nothing (B10); now it finds the food classifications', () => {
    const r = filtrarClassificacoes(lista, 'cesta básica');
    expect(r.achadas.length).toBeGreaterThan(0);
    expect(r.usados).toContain('alimentação humana');
    expect(r.achadas.every((c) => /aliment|hortícolas/i.test(`${c.descricao} ${c.descricaoTratamentoTributario}`))).toBe(true);
    // accents and case do not matter
    expect(cod(filtrarClassificacoes(lista, 'CESTA BASICA'))).toEqual(cod(r));
  });

  it('popular words: remédio, transporte, escola, aluguel', () => {
    expect(filtrarClassificacoes(lista, 'remédio').achadas.some((c) => /medicamentos/i.test(c.descricao))).toBe(true);
    expect(filtrarClassificacoes(lista, 'transporte').achadas.length).toBeGreaterThanOrEqual(5);
    expect(cod(filtrarClassificacoes(lista, 'escola'))).toContain('200028');
    expect(filtrarClassificacoes(lista, 'aluguel').achadas.some((c) => /locação/i.test(c.descricao))).toBe(true);
  });

  it('the code and the literal words still work as before (every typed word)', () => {
    expect(cod(filtrarClassificacoes(lista, '200028'))).toEqual(['200028']);
    expect(filtrarClassificacoes(lista, 'educação').achadas.length).toBeGreaterThanOrEqual(1);
    expect(filtrarClassificacoes(lista, '').achadas).toHaveLength(lista.length);
    expect(filtrarClassificacoes(lista, 'xyzzy palavra inexistente')).toEqual({ achadas: [], usados: [] });
  });

  it('a popular term is matched as whole words, not inside another word', () => {
    expect(expansoes('bar')).toContain('bares e restaurantes');
    expect(expansoes('barco')).toEqual([]);
    expect(expansoes('  ')).toEqual([]);
    expect(expansoes('Remédios para farmácia')).toEqual(['medicamentos', 'farmácias de manipulação', 'soros ou vacinas']);
  });
});

describe('columns in plain words', () => {
  const base: ClassificacaoTributaria = { codigo: '000001', descricao: 'x' };
  it('reduction', () => {
    expect(descreverReducao(base)).toBe('sem redução');
    expect(descreverReducao({ ...base, percentualReducaoCbs: 60, percentualReducaoIbsUf: 60, percentualReducaoIbsMun: 60 })).toBe('60% na CBS e no IBS');
    expect(descreverReducao({ ...base, percentualReducaoCbs: 100, percentualReducaoIbsUf: 60, percentualReducaoIbsMun: 60 })).toBe('CBS 100%, IBS 60%');
    expect(descreverReducao({ ...base, percentualReducaoCbs: 30, percentualReducaoIbsUf: 60, percentualReducaoIbsMun: 40 })).toBe('CBS 30%, IBS estadual 60%, IBS municipal 40%');
    expect(descreverReducao({ ...base, percentualReducaoCbs: 33.33, percentualReducaoIbsUf: 33.33, percentualReducaoIbsMun: 33.33 })).toBe('33,33% na CBS e no IBS');
  });
  it('presumed credit', () => {
    expect(descreverCreditoPresumido(base)).toBe('não');
    expect(descreverCreditoPresumido({ ...base, indicaCreditoPresumidoFornecedor: true })).toBe('para quem vende');
    expect(descreverCreditoPresumido({ ...base, indicaCreditoPresumidoAdquirente: true })).toBe('para quem compra');
    expect(descreverCreditoPresumido({ ...base, indicaCreditoPresumidoFornecedor: true, indicaCreditoPresumidoAdquirente: true })).toBe('para quem vende e para quem compra');
    // the official table has some
    expect(lista.some((c) => descreverCreditoPresumido(c) !== 'não')).toBe(true);
  });
  it('nomenclature and accepted invoices (every value of the official table has a plain description)', () => {
    expect(descreverNomenclatura('NBS ou NCM')).toBe('Para mercadorias (NCM) e serviços (NBS)');
    expect(descreverNomenclatura('NCM')).toBe('Para mercadorias (NCM)');
    expect(descreverNomenclatura('NBS')).toBe('Para serviços (NBS)');
    expect(descreverNomenclatura('Não possui')).toBe('Não depende de NCM nem de NBS');
    expect(descreverNomenclatura(null)).toBeNull();
    for (const n of new Set(lista.map((c) => c.nomenclatura))) expect(descreverNomenclatura(n), String(n)).toMatch(/^(Para|Não depende)/);
    expect(documentosAceitos({ ...base, tiposDfeClassificacao: [{ tipo: 55, sigla: 'NF-e', descricao: '' }, { tipo: 91, sigla: 'NFS-e ', descricao: '' }] })).toBe('NF-e, NFS-e');
    expect(documentosAceitos(base)).toBe('—');
    expect(documentosAceitos(lista.find((c) => c.codigo === '200028') as ClassificacaoTributaria)).toBe('NFS-e');
  });
});

describe('pagination', () => {
  const itens = Array.from({ length: 45 }, (_, i) => i + 1);
  it('20 per page, clamped to the existing pages', () => {
    expect(paginar(itens, 1)).toMatchObject({ pagina: 1, paginas: 3, de: 1, ate: 20, total: 45 });
    expect(paginar(itens, 3)).toMatchObject({ pagina: 3, de: 41, ate: 45, itens: [41, 42, 43, 44, 45] });
    expect(paginar(itens, 9).pagina).toBe(3);
    expect(paginar(itens, 0).pagina).toBe(1);
    expect(paginar(itens, Number.NaN).pagina).toBe(1);
    expect(paginar([], 1)).toMatchObject({ pagina: 1, paginas: 1, de: 0, ate: 0, itens: [] });
  });
});

describe('NCM / NBS code before asking the server', () => {
  it('8 digits = NCM, 9 = NBS, dots optional', () => {
    expect(lerCodigoNomenclatura('1006.30.21')).toEqual({ tipo: 'ncm', codigo: '10063021' });
    expect(lerCodigoNomenclatura(' 10063021 ')).toEqual({ tipo: 'ncm', codigo: '10063021' });
    expect(lerCodigoNomenclatura('1.0101.11.00')).toEqual({ tipo: 'nbs', codigo: '101011100' });
  });
  it('other lengths and letters get a message that says what to type', () => {
    expect(lerCodigoNomenclatura('')).toEqual({ erro: expect.stringMatching(/8 dígitos para NCM.*9 para NBS/) });
    expect(lerCodigoNomenclatura('123')).toEqual({ erro: 'O código tem 3 dígitos. O NCM tem 8 dígitos (mercadorias) e a NBS tem 9 (serviços).' });
    expect(lerCodigoNomenclatura('1')).toEqual({ erro: expect.stringMatching(/^O código tem 1 dígito\./) });
    expect(lerCodigoNomenclatura('1006302100')).toEqual({ erro: expect.stringMatching(/10 dígitos/) });
    expect(lerCodigoNomenclatura('arroz')).toEqual({ erro: expect.stringMatching(/Use só números/) });
  });
});

describe('reference rates and dates', () => {
  it('a plain message instead of the raw 404 of the official route', () => {
    expect(mensagemSemAliquota('2027-06-01')).toMatch(/^Ainda não há alíquota de referência oficial para 2027\. .*Senado/);
    expect(mensagemSemAliquota('2025-12-31')).toBe('A CBS e o IBS começam em 2026: não há alíquota para 31/12/2025.');
    expect(mensagemSemAliquota('2026-03-01')).toBe('A tabela oficial não tem alíquota para 01/03/2026.');
    for (const d of ['2025-12-31', '2026-03-01', '2027-06-01', '2030-01-01']) expect(mensagemSemAliquota(d)).not.toMatch(/tributo com id|null/);
  });
  it('real calendar dates only', () => {
    expect(dataValida('2026-02-28')).toBe(true);
    expect(dataValida('2028-02-29')).toBe(true);
    expect(dataValida('2026-02-29')).toBe(false);
    expect(dataValida('2026-13-01')).toBe(false);
    expect(dataValida('')).toBe(false);
    expect(dataValida('28/11/2026')).toBe(false);
  });
});

describe('official database version in plain words', () => {
  it('from /api/info, never the raw /versao/status', () => {
    expect(versaoEmPalavras({ versaoBase: { v: 'V0074', d: '2026-11-26 00:00:00' } })).toBe('versão V0074, de 26/11/2026');
    expect(versaoEmPalavras({ versaoBase: { v: 'V0074', d: null } })).toBe('versão V0074');
    expect(versaoEmPalavras({ versaoBase: null })).toBeNull();
    expect(versaoEmPalavras(null)).toBeNull();
  });
});
