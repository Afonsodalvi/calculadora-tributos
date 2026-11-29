// Pure rules of the Regime regular screen: exclusions with the registered CNPJ, what blocks the
// calculation, stale results per month, the month history for the Meses screen, the REG-xxx errors
// tied to the field that caused them (E8), XML availability and the spreadsheets.
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { gerarCsv } from '../../lib/csv';
import { somarLista } from '../../lib/decimal';
import { linhasDoAno } from '../meses/regras';
import { montarHistorico } from '../../lib/historico';
import { completarOperacao, enxugarOperacao } from '../../lib/regras/regular';
import { identidade } from '../../lib/regras/notas';
import type { OperacaoRegular, ResultadoRegular } from '../../lib/tipos';
import { CHAVE_123, CHAVE_228, CHAVE_42, CHAVE_NFCE, calculadoraFalsa, EMPRESA, NOTAS, PREPARADAS } from './amostras';
import { errosDoCalculo, errosVigentes, textoErro } from './erros';
import {
  assinaturaCalculo,
  assinaturasPorMes,
  estadoInicial,
  filtrarOperacoes,
  idUnico,
  incluidasDeOutroCnpj,
  listarPendencias,
  marcarOperacoes,
  mesDesatualizado,
  normalizarEstado,
  resumirMeses,
  textoAnuncio,
  tituloOperacao,
  todosCalculados,
  valorEstimado,
  type AliquotasInformadas,
  type ResultadoSalvo,
} from './estado';
import { COLUNAS_ITENS, COLUNAS_RESUMO, linhasItens, linhasResumo } from './exportar';
import { montarZip, nomesUnicos, nomeXml, situacaoXml } from './xml';

const SEM_ALIQUOTAS: AliquotasInformadas = { cbs: '', ibsEstadual: '', ibsMunicipal: '' };
const ALIQUOTAS_2027: AliquotasInformadas = { cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' };

/** The operation as the screen keeps it after /preparar (issuer, key, identity). */
function preparada(arquivo: string, mudar: Partial<OperacaoRegular> = {}): OperacaoRegular {
  const n = NOTAS[arquivo];
  if (!n) throw new Error(arquivo);
  const op = structuredClone(PREPARADAS[n.id] as OperacaoRegular);
  return { ...completarOperacao(op, n, identidade(n)), ...mudar };
}

const brl = (v: string) => `R$ ${v}`;
const calcular = (ops: OperacaoRegular[], a = ALIQUOTAS_2027) => calculadoraFalsa({ operacoes: ops.map(enxugarOperacao), aliquotas: a.cbs ? a : null });

describe('exclusions with the registered CNPJ', () => {
  it('invoices of another CNPJ stay out with the reason; "Incluir mesmo assim" brings them back and they can be taken out again', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfse-exemplo.xml')];
    const marcadas = marcarOperacoes(ops, [], EMPRESA.cnpj);
    expect(marcadas.map((o) => o.ignorar)).toEqual(['emitida por outro CNPJ/CPF (11111111000111), não é receita da empresa', null]);
    // the saved operations are never mutated
    expect(ops[0]?.ignorar).toBeUndefined();

    const incluida = [{ ...(ops[0] as OperacaoRegular), incluirMesmoAssim: true }, ops[1] as OperacaoRegular];
    expect(marcarOperacoes(incluida, [], EMPRESA.cnpj).map((o) => o.ignorar)).toEqual([null, null]);
    expect([...incluidasDeOutroCnpj(incluida, [], EMPRESA.cnpj)]).toEqual([CHAVE_228]);
  });

  it('a cancellation event wins over "Incluir mesmo assim"; typed operations never leave', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml', { incluirMesmoAssim: true }), { ...preparada('nfse-exemplo.xml'), tipo: 'Digitado' as const, notaId: 'manual-1', emitenteDoc: '99999999000199' }];
    const marcadas = marcarOperacoes(ops, [CHAVE_228], EMPRESA.cnpj);
    expect(marcadas.map((o) => o.ignorar ?? null)).toEqual(['cancelada (evento de cancelamento enviado)', null]);
    expect(incluidasDeOutroCnpj(ops, [CHAVE_228], EMPRESA.cnpj).size).toBe(0);
  });

  it('without a registered CNPJ the most frequent issuer root is the company', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfce_valido.xml'), preparada('nfse-exemplo.xml')];
    expect(marcarOperacoes(ops, [], null).map((o) => o.ignorar)).toEqual([null, null, 'emitida por outro CNPJ/CPF (11222333000181), não é receita da empresa']);
  });
});

describe('what must be fixed before calculating (I10)', () => {
  it('lists the município, the base, the 2027 rates and the IS rate of each item, each tied to its field', () => {
    const semBase = preparada('nfse-exemplo.xml');
    (semBase.itens[0] as { baseCalculo: string | null }).baseCalculo = null;
    const comIS = preparada('nfce_valido.xml', { data: '2027-03-01' });
    delete comIS.itens[0]?.aliquotasIS;
    const ops = [preparada('nfe-exemplo.xml'), semBase, comIS, preparada('nfse_valido_com_IBSCBS.xml', { data: null })];
    const p = listarPendencias(ops, SEM_ALIQUOTAS);
    expect(p.map((x) => [x.notaId, x.campo, x.item])).toEqual([
      [CHAVE_123, 'municipio', null],
      [CHAVE_42, 'baseCalculo', 0],
      [CHAVE_228, 'data', null],
      [null, 'aliquotas', null],
      [CHAVE_NFCE, 'aliquotasIS', 0],
    ]);
    expect(p[0]?.mensagem).toBe('NF-e nº 123: escolha o município onde o IBS é devido.');
    expect(p[4]?.mensagem).toBe('NFC-e nº 664350, item 1: informe a alíquota do Imposto Seletivo.');
    // 2026 needs no rates: the official test rates apply
    expect(listarPendencias([preparada('nfse_valido_com_IBSCBS.xml')], SEM_ALIQUOTAS)).toEqual([]);
    expect(listarPendencias([{ ...preparada('nfe-exemplo.xml'), municipio: 3509502 }], ALIQUOTAS_2027)).toEqual([]);
  });
});

describe('stale result (E5)', () => {
  it('changes with anything /calcular receives, not with what only the screen shows', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfse-exemplo.xml')];
    const a = assinaturaCalculo(ops, ALIQUOTAS_2027);
    expect(assinaturaCalculo([{ ...(ops[0] as OperacaoRegular), emitente: 'Outro nome', avisos: ['x'] }, ops[1] as OperacaoRegular], ALIQUOTAS_2027)).toBe(a);
    expect(assinaturaCalculo([{ ...(ops[0] as OperacaoRegular), municipio: 4106902 }, ops[1] as OperacaoRegular], ALIQUOTAS_2027)).not.toBe(a);
    expect(assinaturaCalculo(ops, { ...ALIQUOTAS_2027, cbs: '9' })).not.toBe(a);
    // the 2027 rates do not matter when every operation is from 2026
    expect(assinaturaCalculo([ops[0] as OperacaoRegular], ALIQUOTAS_2027)).toBe(assinaturaCalculo([ops[0] as OperacaoRegular], SEM_ALIQUOTAS));
  });

  it('only the months whose invoices changed turn stale', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfse-exemplo.xml')];
    const resultado: ResultadoSalvo = { resposta: calcular(ops), calculadoEm: '2026-11-28T12:00:00.000Z', assinatura: assinaturaCalculo(ops, ALIQUOTAS_2027), assinaturasMes: assinaturasPorMes(ops, ALIQUOTAS_2027) };
    const depois = [ops[0] as OperacaoRegular, { ...(ops[1] as OperacaoRegular), municipio: 3509502 }];
    const atuais = assinaturasPorMes(depois, ALIQUOTAS_2027);
    expect(mesDesatualizado('2026-04', resultado, true, atuais)).toBe(false);
    expect(mesDesatualizado('2027-02', resultado, true, atuais)).toBe(true);
    // a result saved before per-month fingerprints: every month
    expect(mesDesatualizado('2026-04', { ...resultado, assinaturasMes: undefined }, true, atuais)).toBe(true);
    expect(mesDesatualizado('2027-02', resultado, false, atuais)).toBe(false);
  });
});

describe('month history for the Meses screen', () => {
  it('total = CBS + IBS + IS, reforma split, incomplete totals said in words; pending months without a total; nothing before 2026', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfce_valido.xml'), preparada('nfse-exemplo.xml')];
    const resposta = calcular(ops);
    const resultado: ResultadoSalvo = { resposta, calculadoEm: '2026-11-28T12:00:00.000Z', assinatura: 'x', assinaturasMes: assinaturasPorMes(ops, ALIQUOTAS_2027) };
    const pendente = { ...preparada('nfe-exemplo.xml'), data: '2027-03-01' };
    const ativas = [...ops, pendente];
    const meses = resumirMeses(ativas, resultado, false, listarPendencias(ativas, ALIQUOTAS_2027));
    expect(meses).toEqual([
      { competencia: '2026-04', situacao: 'calculado', notas: 1, receita: '950.00', total: '9.50', pendencia: null, reforma: { cbs: '8.55', ibs: '0.95', total: '9.50' }, calculadoEm: '2026-11-28T12:00:00.000Z' },
      // no invoice of the month was calculated: no amount, no false R$ 0,00 (and no difference against it)
      { competencia: '2026-05', situacao: 'pendente', notas: 1, receita: somarLista((ops[1] as OperacaoRegular).itens.map(valorEstimado)), total: null, pendencia: 'Nenhuma nota do mês foi calculada: corrija e calcule de novo.', reforma: null, calculadoEm: null },
      { competencia: '2027-02', situacao: 'calculado', notas: 1, receita: '2940.00', total: '261.66', pendencia: null, reforma: { cbs: '258.72', ibs: '2.94', total: '261.66' }, calculadoEm: '2026-11-28T12:00:00.000Z' },
      { competencia: '2027-03', situacao: 'pendente', notas: 1, receita: '255.00', total: null, pendencia: '1 coisa para resolver antes de calcular.', reforma: null, calculadoEm: null },
    ]);
  });
});

describe('a month where no invoice was calculated (third review wave)', () => {
  it('is pending in Meses: no R$ 0,00, no false difference for the next month, no "R$ 0,00" announcement', () => {
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfce_valido.xml')];
    const resposta = calcular(ops);
    const resultado: ResultadoSalvo = { resposta, calculadoEm: '2026-11-28T12:00:00.000Z', assinatura: 'x', assinaturasMes: assinaturasPorMes(ops, ALIQUOTAS_2027) };
    const meses = resumirMeses(ops, resultado, false, []);
    expect(meses.find((m) => m.competencia === '2026-05')).toMatchObject({ situacao: 'pendente', total: null });
    const linhas = linhasDoAno(montarHistorico(meses), 2026, 'regular', '2026-06');
    expect(linhas.find((l) => l.competencia === '2026-05')).toMatchObject({ situacao: 'pendente', total: null, diferencaMesAnterior: null });
    expect(textoAnuncio(resposta, (v) => `R$ ${v}`)).not.toMatch(/maio de 2026: R\$ 0/);
  });

  it('a saved result without the month summary (a backup edited by hand) is dropped, not a crash', () => {
    const e = normalizarEstado({ operacoes: [], resultado: { resposta: { resultados: [] }, calculadoEm: '2026-11-28T12:00:00.000Z', assinatura: 'x' }, historico: { meses: {} } });
    expect(e.resultado).toBeNull();
    expect(e.historico).toBeUndefined();
  });
});

describe('official errors tied to the field (E8)', () => {
  const resultadoDe = (op: OperacaoRegular, a = ALIQUOTAS_2027): ResultadoRegular => calcular([op], a).resultados[0] as ResultadoRegular;

  it('REG-005 pointing to the item cClassTrib but about code 000000 belongs to the regular taxation group', () => {
    const op = preparada('nfce_valido.xml');
    const [e] = errosDoCalculo(resultadoDe(op));
    expect(e).toMatchObject({ codigo: 'REG-005', campo: 'tributacaoRegular.cClassTrib', item: 0, enviado: '000000' });
    expect(textoErro(e as never)).toBe('A classificação 000000 da tributação regular não existe na tabela oficial nesta data. Escolha outra ou deixe de usar esse grupo. (REG-005)');
    // the error stays while the field holds the value sent, and goes away once it changes
    expect(errosVigentes(op, [e as never])).toHaveLength(1);
    const corrigida = structuredClone(op);
    (corrigida.itens[0] as { tributacaoRegular: { cClassTrib: string } }).tributacaoRegular.cClassTrib = '000001';
    expect(errosVigentes(corrigida, [e as never])).toHaveLength(0);
  });

  it('REG-004 of the Imposto Seletivo before 2027 asks to take the IS group out', () => {
    const op = preparada('nfce_valido.xml');
    (op.itens[0] as { tributacaoRegular: { cClassTrib: string } }).tributacaoRegular.cClassTrib = '000001';
    const [e] = errosDoCalculo(resultadoDe(op));
    expect(e).toMatchObject({ codigo: 'REG-004', campo: 'impostoSeletivo.cst', item: 0 });
    expect(e?.mensagem).toBe('O Imposto Seletivo só existe a partir de 2027: tire o grupo do Imposto Seletivo deste item para calcular a CBS e o IBS.');
  });

  it('REG-023 without a field in the pointer but about a negative base goes to the base de cálculo', () => {
    const op = preparada('nfce_valido.xml');
    delete op.itens[0]?.impostoSeletivo;
    (op.itens[0] as { tributacaoRegular: { cClassTrib: string } }).tributacaoRegular.cClassTrib = '000001';
    const [e] = errosDoCalculo(resultadoDe(op));
    expect(e).toMatchObject({ codigo: 'REG-023', campo: 'baseCalculo', item: 0, enviado: null });
    expect(e?.mensagem).toBe('A base calculada pelos valores da nota ficou negativa. Digite a base de cálculo deste item.');
    const comBase = structuredClone(op);
    (comBase.itens[0] as { baseCalculo: string }).baseCalculo = '13.48';
    expect(errosVigentes(comBase, [e as never])).toHaveLength(0);
  });

  it('REG-028 on item -1 before 2026 is about the date, with the plain explanation', () => {
    const op = preparada('nfse_valido_com_IBSCBS.xml', { data: '2025-09-01' });
    const x = resultadoDe(op);
    expect(x.status).toBe(422);
    const [e] = errosDoCalculo(x);
    expect(e).toMatchObject({ codigo: 'REG-028', campo: 'data', item: null, enviado: '2025-09-01' });
    expect(e?.mensagem).toBe('A CBS e o IBS só existem a partir de 2026; esta nota é anterior e não tem esses tributos.');
    expect(errosVigentes({ ...op, data: '2026-04-29' }, [e as never])).toHaveLength(0);
  });

  it('a failure with no detail still says what happened', () => {
    const x: ResultadoRegular = { notaId: 'n', numero: '1', tipo: 'NF-e', data: '2026-01-02', entrada: {}, status: 500, resposta: {}, simulado: null };
    expect(errosDoCalculo(x)).toEqual([{ codigo: null, mensagem: 'A calculadora oficial respondeu com o erro 500.', detalhe: '', campo: 'geral', item: null, enviado: null }]);
  });
});

describe('XML IBS/CBS', () => {
  it('only for NF-e and NFC-e whose items were all calculated', () => {
    const [nfse, nfe, nfce] = calcular([preparada('nfse_valido_com_IBSCBS.xml'), { ...preparada('nfe-exemplo.xml'), municipio: 3509502 }, preparada('nfce_valido.xml')]).resultados as ResultadoRegular[];
    expect(situacaoXml(nfse as ResultadoRegular)).toEqual({ disponivel: false, motivo: 'A calculadora oficial só gera o XML do grupo IBS/CBS de NF-e e NFC-e (esta é NFS-e).' });
    expect(situacaoXml(nfe as ResultadoRegular)).toEqual({ disponivel: true, tipo: 'nfe' });
    expect(todosCalculados(nfce as ResultadoRegular)).toBe(false);
    expect(situacaoXml(nfce as ResultadoRegular)).toEqual({ disponivel: false, motivo: 'Sem XML: há item que não foi calculado. Corrija e calcule de novo.' });
    expect(situacaoXml({ ...(nfe as ResultadoRegular), status: 422 })).toEqual({ disponivel: false, motivo: 'Sem XML: a nota não foi calculada.' });
    expect(nomeXml(nfe as ResultadoRegular)).toBe('ibscbs-123.xml');
  });

  it('names inside the ZIP never collide', async () => {
    expect(nomesUnicos(['ibscbs-1.xml', 'ibscbs-2.xml', 'IBSCBS-1.xml', 'ibscbs-1.xml'])).toEqual(['ibscbs-1.xml', 'ibscbs-2.xml', 'IBSCBS-1-2.xml', 'ibscbs-1-3.xml']);
    const zip = await montarZip([
      { nome: 'ibscbs-1.xml', texto: '<a/>' },
      { nome: 'ibscbs-1.xml', texto: '<b/>' },
    ]);
    const arquivos = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(arquivos)).toEqual(['ibscbs-1.xml', 'ibscbs-1-2.xml']);
    expect(new TextDecoder().decode(arquivos['ibscbs-1-2.xml'])).toBe('<b/>');
  });
});

describe('spreadsheets (E2)', () => {
  it('one line per item with the official values and one line per month with its situation', () => {
    const ops = marcarOperacoes([preparada('nfse_valido_com_IBSCBS.xml', { incluirMesmoAssim: true }), preparada('nfce_valido.xml'), { ...preparada('nfe-exemplo.xml'), municipio: 3509502, incluirMesmoAssim: true }], [], EMPRESA.cnpj);
    const resposta = calcular(ops.filter((o) => !o.ignorar));
    const csv = gerarCsv(COLUNAS_ITENS, linhasItens(ops, new Map(resposta.resultados.map((x) => [x.notaId, x])), new Map([[4113700, 'Londrina/PR']])));
    const linhas = csv.replace(/^﻿/, '').trim().split('\r\n');
    expect(linhas).toHaveLength(5); // header + 1 + 1 + 2 items
    expect(linhas[1]).toContain('29/04/2026;04/2026;NFS-e;228;');
    // codes as ="…" (Excel keeps the leading zeros of CST 000 and cClassTrib 000001)
    expect(linhas[1]).toContain(';Londrina/PR;No cálculo;1;dfssdhsd;;"=""101011100""";"=""000""";"=""000001""";');
    expect(linhas[1]).toMatch(/;950,00;0,90;8,55;0,10;0,95;0,00;0,00;;Calculado;$/);
    expect(linhas[2]).toContain('Fora do cálculo: emitida por outro CNPJ/CPF (11111111000111), não é receita da empresa');
    expect(linhas[3]).toMatch(/;Calculado com as alíquotas informadas;$/);
    // a typed base "950" comes out with its two decimal places, like the official columns
    const base = COLUNAS_ITENS.find((c) => c.titulo === 'Base de cálculo informada');
    const [primeira] = linhasItens(ops, new Map(), new Map());
    if (!base || !primeira) throw new Error('coluna ou linha ausente');
    expect(gerarCsv([base], [{ ...primeira, it: { ...primeira.it, baseCalculo: '950' } }]).replace(/^\uFEFF/, '').trim().split('\r\n')[1]).toBe('950,00');

    const resumo = gerarCsv(COLUNAS_RESUMO, linhasResumo(resposta.resumo, (m) => m === '2027-02'));
    expect(resumo.replace(/^﻿/, '').trim().split('\r\n')).toEqual([
      'Mês;Notas calculadas;Notas não calculadas;Itens não calculados;Base de cálculo;CBS;IBS estadual;IBS municipal;IBS;Imposto Seletivo;Total (CBS + IBS + IS);Situação',
      '04/2026;1;0;0;950,00;8,55;0,95;0,00;0,95;0,00;9,50;Calculado',
      '02/2027;1;0;0;255,00;22,44;0,13;0,13;0,26;0,00;22,70;Desatualizado: as notas do mês mudaram depois do cálculo',
    ]);
  });
});

describe('saved state and helpers', () => {
  it('malformed saved data falls back to the empty state, part by part', () => {
    expect(normalizarEstado(null)).toEqual(estadoInicial());
    const e = normalizarEstado({ operacoes: [{ notaId: 'a', itens: [] }, { semId: true }], canceladas: ['X', 3], seq: 'x', aliquotas: { cbs: '8.8', ibsEstadual: 'abc' }, resultado: { resposta: {} } });
    expect(e.operacoes).toHaveLength(1);
    expect(e.canceladas).toEqual(['X']);
    expect(e.seq).toBe(0);
    expect(e.aliquotas).toEqual({ cbs: '8.8', ibsEstadual: '', ibsMunicipal: '' });
    expect(e.resultado).toBeNull();
  });

  it('titles, unique ids, search and the short announcement', () => {
    expect(tituloOperacao({ tipo: 'Digitado', numero: null, notaId: 'manual-3' })).toBe('Operação digitada nº 3');
    expect(tituloOperacao({ tipo: 'NF-e', numero: null, notaId: 'x' })).toBe('NF-e nº ?');
    expect(idUnico('a', new Set(['a', 'a~2']))).toBe('a~3');
    const ops = [preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfe-exemplo.xml')];
    expect(filtrarOperacoes(ops, 'todas', 'bermuda', new Set(), new Map()).map((o) => o.numero)).toEqual(['123']);
    expect(filtrarOperacoes(ops, 'todas', 'londrina', new Set(), new Map([[4113700, 'Londrina/PR']])).map((o) => o.numero)).toEqual(['228']);
    expect(filtrarOperacoes(ops, 'pendencias', '', new Set([CHAVE_123]), new Map()).map((o) => o.numero)).toEqual(['123']);
    const r = calcular([preparada('nfse_valido_com_IBSCBS.xml')]);
    expect(textoAnuncio(r, brl)).toBe('CBS, IBS e Imposto Seletivo de abril de 2026: R$ 9.50.');
    const dois = calcular([preparada('nfse_valido_com_IBSCBS.xml'), preparada('nfce_valido.xml')]);
    // may/2026 had no invoice calculated: it is not announced as "R$ 0,00"
    expect(textoAnuncio(dois, brl)).toBe('CBS, IBS e Imposto Seletivo de abril de 2026: R$ 9.50. 1 nota não foi calculada: veja nota por nota.');
  });
});
