// @vitest-environment node
// Ports F12 of test/notas/revisao-notas.test.js (client part: the Simples upload callback marks
// the cancelled invoice also when the event comes first)
import { describe, expect, it } from 'vitest';
import { importarDoRepo, lerDoRepo } from '../../testes/repo';
import type { EventoCancelamento, NotaLida, NotaSimples } from '../tipos';
import { MOTIVO_CANCELADA } from './notas';
import { acimaDoSublimite, enxugarNotaSimples, fatorR, issTexto, ordenarNotasSimples, receberLeitura, receberLeituraImutavel } from './simples';

const { parseNfeXml } = await importarDoRepo<{ parseNfeXml: (t: string) => unknown }>('src/notas/xml-nf.js');
const { normalizarNota, lerEventoCancelamento } = await importarDoRepo<{
  normalizarNota: (nf: unknown, nome: string, b: Buffer) => NotaLida;
  lerEventoCancelamento: (x: string) => EventoCancelamento | null;
}>('src/notas/notas.js');

const xmlNfe = lerDoRepo('test/fixtures/notas/oficiais/nfe_valido.xml');
const nota = normalizarNota(parseNfeXml(xmlNfe), 'nfe.xml', Buffer.from(xmlNfe));
const CHAVE = nota.chave as string;
// cancellation event of that NF-e (same shape as the node test's eventoNfe())
const xmlEvento = `<procEventoNFe versao="1.00"><evento versao="1.00"><infEvento Id="ID110111${CHAVE}01"><cOrgao>41</cOrgao><tpAmb>1</tpAmb><CNPJ>11111111000111</CNPJ><chNFe>${CHAVE}</chNFe><dhEvento>2026-09-02T10:00:00-03:00</dhEvento><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Cancelamento</descEvento><nProt>141260000000001</nProt><xJust>Teste de cancelamento</xJust></detEvento></infEvento></evento><retEvento versao="1.00"><infEvento><tpAmb>1</tpAmb><cOrgao>41</cOrgao><cStat>135</cStat><chNFe>${CHAVE}</chNFe><tpEvento>110111</tpEvento></infEvento></retEvento></procEventoNFe>`;
const evento = lerEventoCancelamento(xmlEvento) as EventoCancelamento;

describe('F12: the Simples marks the cancelled invoice, also when the event comes first', () => {
  it('event first, invoice later; invoice first, event later', () => {
    expect(evento).toMatchObject({ tipo: 'cancelamento', chave: CHAVE });
    const estado = { notas: [] as NotaLida[], canceladas: new Set<string>() };
    expect(receberLeitura(estado, [], [evento])).toEqual({ lidas: 0, repetidas: 0, canceladas: 0 });
    expect(receberLeitura(estado, [structuredClone(nota)], [])).toEqual({ lidas: 1, repetidas: 0, canceladas: 1 });
    expect(estado.notas[0]?.ignorar).toBe(MOTIVO_CANCELADA);
    const outro = { notas: [structuredClone(nota)], canceladas: new Set<string>() };
    expect(receberLeitura(outro, [], [evento]).canceladas).toBe(1);
    // repeats (same id) count once
    expect(receberLeitura(outro, [structuredClone(nota)], []).repetidas).toBe(1);
  });
  it('immutable version for React state', () => {
    const inicial = { notas: [] as NotaLida[], canceladas: [] as string[] };
    const a = receberLeituraImutavel(inicial, [nota], []);
    expect(a.lidas).toBe(1);
    const b = receberLeituraImutavel(a.estado, [], [evento]);
    expect(b.canceladas).toBe(1);
    expect(b.estado.notas[0]?.ignorar).toBe(MOTIVO_CANCELADA);
    expect(a.estado.notas[0]?.ignorar).toBeNull(); // the previous state is untouched
    expect(b.estado.canceladas).toEqual([CHAVE]);
  });
});

describe('Fator "r" while typing (Res. CGSN 140 art. 26 §§6-7)', () => {
  it('28% or more → Anexo III, exact at the boundary', () => {
    expect(fatorR('28000.00', '100000.00')).toEqual({ percentual: '28.00', anexo: 'III' });
    expect(fatorR('27999.99', '100000.00')).toEqual({ percentual: '27.99', anexo: 'V' });
    expect(fatorR('27994.99', '100000.00')?.percentual).toBe('27.99');
    // 27,9983%: never shown as 28,00% next to "Anexo V"
    expect(fatorR('167990.00', '600000.00')).toEqual({ percentual: '27.99', anexo: 'V' });
    expect(fatorR('1', '3')).toEqual({ percentual: '33.33', anexo: 'III' });
  });
  it('without revenue: 28% with payroll, 1% without; without payroll: 1%', () => {
    expect(fatorR('100.00', '0')).toEqual({ percentual: '28.00', anexo: 'III' });
    expect(fatorR('0', '0')).toEqual({ percentual: '1.00', anexo: 'V' });
    expect(fatorR('0', '50000')).toEqual({ percentual: '1.00', anexo: 'V' });
    expect(fatorR('', '50000')).toBeNull();
  });
  it('sublimit question above R$ 3.6 million', () => {
    expect(acimaDoSublimite('3600000.00')).toBe(false);
    expect(acimaDoSublimite('3600000.01')).toBe(true);
    expect(acimaDoSublimite('')).toBe(false);
    expect(acimaDoSublimite('abc')).toBe(false);
  });
});

describe('table helpers', () => {
  it('order: month, then number (numeric)', () => {
    const n = (competencia: string, numero: string) => ({ competencia, numero });
    expect(ordenarNotasSimples([n('2027-02', '10'), n('2027-01', '9'), n('2027-02', '2')]).map((x) => `${x.competencia}/${x.numero}`)).toEqual(['2027-01/9', '2027-02/2', '2027-02/10']);
  });
  it('ISS phrase', () => {
    expect(issTexto({ tribISSQN: '2' })).toBe('ISS: imunidade');
    expect(issTexto({ tpRetISSQN: '2' })).toBe('ISS retido');
    expect(issTexto({ regApTribSN: '3' })).toBe('ISS fora do Simples');
    expect(issTexto({ tpRetISSQN: '1' })).toBe('ISS não retido');
    expect(issTexto({})).toBeNull();
  });
  it('request slimming keeps what the calculation reads', () => {
    const slim = enxugarNotaSimples(nota as NotaSimples, null);
    expect(Object.keys(slim).sort()).toEqual(expect.arrayContaining(['id', 'tipo', 'valor', 'itens', 'prestador', 'chave', 'incluirMesmoAssim']));
    expect(slim).not.toHaveProperty('avisos');
    expect(slim).not.toHaveProperty('tomador');
    expect(slim.prestador).toEqual({ doc: nota.prestador?.doc });
    expect(slim.incluirMesmoAssim).toBe(true);
    expect(slim.ignorar).toBeNull();
    expect(enxugarNotaSimples(nota as NotaSimples, 'nota cancelada')).toMatchObject({ ignorar: 'nota cancelada', incluirMesmoAssim: false });
    expect(JSON.stringify(slim).length).toBeLessThan(JSON.stringify(nota).length / 2);
  });
});
