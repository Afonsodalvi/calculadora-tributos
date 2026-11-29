// @vitest-environment node
// Ports test/regime-regular/aplicacao-revisao.test.js F1, F2 and "Regressão (F2) filial" (client
// rules only; the server part stays in the node tests).
import { describe, expect, it } from 'vitest';
import { importarDoRepo, lerDoRepo } from '../../testes/repo';
import type { NotaLida, OperacaoRegular } from '../tipos';
import { chavesCanceladas, identidade, marcarExclusoes, motivoOutroCnpj, motivosExclusaoSimples, raizDaEmpresa, separarRepetidas, soDigitos } from './notas';

type Normalizar = (nf: unknown, nome: string, bytes: Buffer) => NotaLida;
const { parseNfseXml } = await importarDoRepo<{ parseNfseXml: (t: string) => unknown }>('src/notas/xml-nf.js');
const { normalizarNota } = await importarDoRepo<{ normalizarNota: Normalizar }>('src/notas/notas.js');
const lerNfse = (xml: string, nome: string): NotaLida => normalizarNota(parseNfseXml(xml), nome, Buffer.from(xml));

const CH228 = '41137002211111111000111000000000022826054848833960';

describe('F1: the same invoice in two files counts once', () => {
  const xml = lerDoRepo('test/fixtures/notas/oficiais/nfse_valido_com_IBSCBS.xml');
  const n1 = lerNfse(xml, 'nota-228.xml');
  const n2 = lerNfse(xml, 'nota-228-copia.xml');

  it('same batch, later batch, PDF without key, different keys', () => {
    const lote = separarRepetidas([n1, n2], []);
    expect(lote.novas.length).toBe(1);
    expect(lote.repetidas).toBe(1);
    // a later drop with the same invoice (the first one may still be at /preparar)
    expect(separarRepetidas([n2], lote.novas.map((x) => x.idn))).toEqual({ novas: [], repetidas: 1 });
    // the DANFSe PDF of the same NFS-e without a readable key: issuer + number + date
    const pdf = { id: 'hash-do-pdf', tipo: 'NFS-e' as const, numero: n1.numero, prestador: n1.prestador, dataEmissao: n1.dataEmissao, chave: null };
    expect(separarRepetidas([pdf], lote.novas.map((x) => x.idn)).repetidas).toBe(1);
    // two different invoices with their own keys are never merged by number
    const outra = { ...n1, id: 'x', chave: '41137002211111111000111000000000022899999999999999' };
    expect(separarRepetidas([outra], lote.novas.map((x) => x.idn)).repetidas).toBe(0);
  });

  it('identity: key normalized (alphanumeric kept), issuer|type|number|series|date', () => {
    expect(soDigitos('12.ab-c')).toBe('12ABC');
    expect(soDigitos('')).toBeNull();
    const idn = identidade(n1);
    expect(idn.chave).toBe(CH228);
    expect(idn.emissao).toBe(['11111111000111', 'NFS-e', '228', '', n1.dataEmissao].join('|'));
  });
});

/** What the screen keeps per operation (completarOperacao), enough for marcarExclusoes. */
const op = (o: Partial<OperacaoRegular>): Partial<OperacaoRegular> => ({ tipo: 'NFS-e', chave: null, substitui: null, ignorarNota: null, ...o });

describe('F2: replaced invoice and invoice of another CNPJ stay out', () => {
  const CH229 = '41137002211111111000111000000000022926054848833961';
  const CH300 = '41137002299999999000199000000000030026054848833962';
  const novo = () => [
    op({ notaId: '228', emitenteDoc: '11111111000111', chave: CH228 }),
    op({ notaId: '229', emitenteDoc: '11111111000111', chave: CH229, substitui: CH228 }),
    op({ notaId: '300', emitenteDoc: '99999999000199', chave: CH300 }),
  ];

  it('marks in the old order and honours incluirMesmoAssim, cancellations and reading reasons', () => {
    const ops = novo();
    marcarExclusoes(ops, new Set());
    expect(ops.map((o) => o.ignorar)).toEqual(['substituída por outra nota enviada', null, 'emitida por outro CNPJ/CPF (99999999000199), não é receita da empresa']);
    const [o228, , o300] = ops as [Partial<OperacaoRegular>, Partial<OperacaoRegular>, Partial<OperacaoRegular>];
    o300.incluirMesmoAssim = true;
    marcarExclusoes(ops, new Set());
    expect(o300.ignorar).toBeNull();
    const semSubstituta = [o228, o300];
    marcarExclusoes(semSubstituta, new Set([CH228]));
    expect(o228.ignorar).toBe('cancelada (evento de cancelamento enviado)');
    marcarExclusoes(semSubstituta, new Set());
    expect(o228.ignorar).toBeNull();
    // a reason given when the file was read is never overwritten
    o228.ignorarNota = 'nota cancelada';
    marcarExclusoes(ops, new Set([CH228]));
    expect(o228.ignorar).toBe('nota cancelada');
  });

  it('typed operations are never excluded', () => {
    const ops = [op({ tipo: 'Digitado', notaId: 'manual-1', emitenteDoc: null }), ...novo()];
    marcarExclusoes(ops, [CH228]);
    expect(ops[0]?.ignorar).toBeUndefined();
  });
});

describe('Regressão (F2): a branch of the same company (same CNPJ root) is not "another CNPJ"', () => {
  it('root of 8 digits; CPF compared whole', () => {
    const ops = ['11111111000111', '11111111000111', '11111111000200', '99999999000199', '12345678909'].map((doc, i) => op({ notaId: `f${i}`, emitenteDoc: doc }));
    marcarExclusoes(ops, new Set());
    expect(ops.map((o) => o.ignorar)).toEqual([null, null, null, motivoOutroCnpj('99999999000199'), motivoOutroCnpj('12345678909')]);
  });
});

describe('new: the registered CNPJ of the empresa decides who "the company" is', () => {
  it('even when another issuer is the most frequent', () => {
    const ops = ['99999999000199', '99999999000199', '11111111000111'].map((doc, i) => op({ notaId: `e${i}`, emitenteDoc: doc }));
    marcarExclusoes(ops, new Set(), '11.111.111/0002-92');
    expect(ops.map((o) => o.ignorar)).toEqual([motivoOutroCnpj('99999999000199'), motivoOutroCnpj('99999999000199'), null]);
    expect(raizDaEmpresa(['99999999000199'], null)).toBe('99999999');
    expect(raizDaEmpresa(['99999999000199'], '52998224725')).toBe('52998224725');
  });

  it('Simples: same rules, per note, without touching the notes', () => {
    const notas = [
      { tipo: 'NFS-e', chave: CH228, prestador: { doc: '11111111000111' } },
      { tipo: 'NFS-e', chave: 'X1', prestador: { doc: '22222222000100' }, incluirMesmoAssim: true },
      { tipo: 'NFS-e', chave: 'X2', prestador: { doc: '22222222000100' } },
      { tipo: 'NF-e', chave: 'X3', prestador: { doc: '11111111000111' }, ignorarLeitura: 'nota de entrada (compra), não é receita' },
      { tipo: 'manual', chave: null, prestador: null },
    ];
    expect(motivosExclusaoSimples(notas, chavesCanceladas([{ tipo: 'cancelamento', chave: CH228, descricao: '' }]), '11111111000111')).toEqual([
      'cancelada (evento de cancelamento enviado)',
      null,
      motivoOutroCnpj('22222222000100'),
      'nota de entrada (compra), não é receita',
      null,
    ]);
    expect(notas[0]).not.toHaveProperty('ignorar');
  });
});
