import { describe, expect, it } from 'vitest';
import type { ResumoMes } from '../../lib/historico';
import type { MesSimples } from '../../lib/tipos';
import { ATIVIDADES, CNPJ_OUTRA, EMPRESA, INFO, MES_2027_02, nfse } from './dadosDeTeste';
import { COLUNAS_RESUMO, COLUNAS_NOTAS, linhasNotasCsv, linhasResumoCsv } from './exportar';
import { resumoDoResultado, textoAnuncio } from './index';
import { adicionarDigitada, ehEstadoAtual, estadoInicial, guardarNota, normalizarEstado, receberNotas, type EstadoSimples, type NotaGuardada, type ResultadoSalvo } from './estado';
import {
  aplicarEscolha,
  assinaturaMes,
  corposPorMes,
  diferencaEmReais,
  escolhaDaNota,
  filtrarNotas,
  FILTRO_INICIAL,
  juntarHistorico,
  listarPendencias,
  dasIncompleto,
  mensagemComNota,
  mesCoberto,
  mesesDoCalculo,
  mesesSoComExcluidas,
  MOTIVO_MEI,
  MOTIVO_TIRADA,
  motivosDasNotas,
  notasDeOutroCnpj,
  passosDaLinha,
  rbt12Sugerido,
  receitaPorMes,
  resumosDosMeses,
  situacaoDosMeses,
  textoCobertura,
} from './regras';
import { lerMes } from './TabelaNotas';

const guardadas = (...n: Parameters<typeof nfse>[0][]): NotaGuardada[] => n.map((x) => guardarNota(nfse(x)));
/** brl() separates "R$" with a non-breaking space */
const semNbsp = (t: string): string => t.replace(/\u00a0/g, ' ');
const estado = (notas: NotaGuardada[], extra: Partial<EstadoSimples> = {}): EstadoSimples => ({ ...estadoInicial(), notas, ...extra });

describe('exclusions (same rules as the server, decided on the screen)', () => {
  it('another CNPJ, a cancelled key, a replaced invoice and the reason read from the file; typed values never leave', () => {
    const substituta = nfse({ numero: '3', mes: '2027-02', substitui: nfse({ numero: '2', mes: '2027-02' }).chave });
    const notas = [
      ...guardadas({ numero: '1', mes: '2027-02' }, { numero: '2', mes: '2027-02' }, { numero: '9', mes: '2027-02', doc: CNPJ_OUTRA }, { numero: '4', mes: '2027-02', ignorar: 'nota de entrada (compra), não é receita' }, { numero: '5', mes: '2027-02' }),
      guardarNota(substituta),
    ];
    const cancelada = (notas[4] as { chave?: string }).chave as string;
    const { estado: e } = adicionarDigitada(estado(notas), { competencia: '2027-02', valor: '10.00', atividade: 'servicos-iii', issRetido: false });
    const m = motivosDasNotas(e.notas, [cancelada], EMPRESA.cnpj);
    const por = (num: string) => m.get(e.notas.find((n) => n.tipo !== 'manual' && n.numero === num)?.id ?? '');
    expect(por('1')).toBeNull();
    expect(por('2')).toBe('substituída por outra nota enviada');
    expect(por('9')).toBe(`emitida por outro CNPJ/CPF (${CNPJ_OUTRA}), não é receita da empresa`);
    expect(por('4')).toBe('nota de entrada (compra), não é receita');
    expect(por('5')).toBe('cancelada (evento de cancelamento enviado)');
    expect(m.get('manual-1')).toBeNull();
  });

  it('the registered CNPJ decides, even when most invoices are of another company', () => {
    const notas = guardadas({ numero: '1', mes: '2027-01', doc: CNPJ_OUTRA }, { numero: '2', mes: '2027-01', doc: CNPJ_OUTRA }, { numero: '3', mes: '2027-01' });
    const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
    expect([...m.values()].filter(Boolean)).toHaveLength(2);
    // without a registered CNPJ the most frequent issuer is the company (old rule)
    const sem = motivosDasNotas(notas, [], null);
    expect(sem.get(notas[2]?.id as string)).toMatch(/outro CNPJ/);
    expect([...notasDeOutroCnpj(notas, EMPRESA.cnpj)]).toEqual([notas[0]?.id, notas[1]?.id]);
  });

  it('row toggle: "Incluir mesmo assim" for another CNPJ, "Tirar do cálculo" / "Incluir de novo" for the person, none for facts', () => {
    const [nossa, outra, cancelada] = guardadas({ numero: '1', mes: '2027-02' }, { numero: '2', mes: '2027-02', doc: CNPJ_OUTRA }, { numero: '3', mes: '2027-02', ignorar: 'nota cancelada' }) as [NotaGuardada, NotaGuardada, NotaGuardada];
    const motivo = (lista: NotaGuardada[], n: NotaGuardada) => motivosDasNotas(lista, [], EMPRESA.cnpj).get(n.id) ?? null;
    let lista = [nossa, outra, cancelada];
    expect(escolhaDaNota(outra, motivo(lista, outra), true)).toBe('incluir-mesmo-assim');
    expect(escolhaDaNota(cancelada, motivo(lista, cancelada), false)).toBeNull();
    expect(escolhaDaNota(nossa, motivo(lista, nossa), false)).toBe('tirar');

    const outraDentro = aplicarEscolha(outra, 'incluir-mesmo-assim');
    lista = [nossa, outraDentro, cancelada];
    expect(motivo(lista, outraDentro)).toBeNull();
    expect(escolhaDaNota(outraDentro, null, true)).toBe('desfazer-inclusao');
    expect(motivo([nossa, aplicarEscolha(outraDentro, 'desfazer-inclusao')], outraDentro)).toMatch(/outro CNPJ/);

    const tirada = aplicarEscolha(nossa, 'tirar');
    expect(motivo([tirada], tirada)).toBe(MOTIVO_TIRADA);
    expect(escolhaDaNota(tirada, MOTIVO_TIRADA, false)).toBe('incluir-de-novo');
    expect(motivo([aplicarEscolha(tirada, 'incluir-de-novo')], tirada)).toBeNull();
    // a rule reason is never hidden by the person's choice
    const outraTirada = aplicarEscolha(outra, 'tirar');
    expect(motivo([nossa, outraTirada], outraTirada)).toMatch(/outro CNPJ/);
    expect(motivo([nossa, aplicarEscolha(outraTirada, 'incluir-mesmo-assim')], outraTirada)).toBeNull();
  });

  it('what goes to the server carries the screen decision (ignorar / incluirMesmoAssim) and nothing the calculation does not read', () => {
    const notas = guardadas({ numero: '1', mes: '2027-02' }, { numero: '2', mes: '2027-02', doc: CNPJ_OUTRA });
    const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
    const corpos = corposPorMes(notas, m).get('2027-02') ?? [];
    expect(corpos).toHaveLength(2);
    expect(corpos[0]).toMatchObject({ id: notas[0]?.id, ignorar: null, incluirMesmoAssim: true, valor: '1000.00', atividade: 'servicos-iii' });
    expect(corpos[1]).toMatchObject({ ignorar: expect.stringMatching(/outro CNPJ/), incluirMesmoAssim: false, prestador: { doc: CNPJ_OUTRA } });
    expect(Object.keys(corpos[0] ?? {})).not.toContain('tomador');
    expect(Object.keys(corpos[0] ?? {})).not.toContain('arquivo');
    // a month whose invoices are all out is not sent
    expect(corposPorMes(guardadas({ numero: '3', mes: '2027-03', doc: CNPJ_OUTRA }, { numero: '4', mes: '2027-02' }), motivosDasNotas(guardadas({ numero: '3', mes: '2027-03', doc: CNPJ_OUTRA }, { numero: '4', mes: '2027-02' }), [], EMPRESA.cnpj)).has('2027-03')).toBe(false);
  });
});

describe('what needs action and what is information', () => {
  it('lists missing month, value, activity, RBT12, payroll and sublimit, each with the field to go to', () => {
    const notas = guardadas(
      { numero: '1', mes: null },
      { numero: '2', mes: '2027-02', valor: null },
      { numero: '3', mes: '2027-02', atividade: null },
      { numero: '4', mes: '2027-03', atividade: 'servicos-fator-r' },
      { numero: '9', mes: '2027-02', doc: CNPJ_OUTRA },
    );
    const e = estado(notas, { empresa: { '2027-02': { rbt12: '4000000.00', folha12: '' } } });
    const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
    const { acoes, avisos } = listarPendencias(e, m, INFO.periodos);
    expect(acoes.map((a) => a.texto)).toEqual([
      'Informe o mês de competência da NFS-e nº 1 de EXEMPLO SERVICOS LTDA.',
      'Informe o valor da NFS-e nº 2 de EXEMPLO SERVICOS LTDA.',
      'Escolha o tipo de atividade da NFS-e nº 3 de EXEMPLO SERVICOS LTDA.',
      'Responda se a receita do ano já passou do sublimite de R$ 3,6 milhões (fevereiro de 2027).',
      'Informe o faturamento dos 12 meses anteriores (RBT12) de março de 2027.',
      'Informe a folha de salários dos 12 meses de março de 2027 (Fator "r").',
    ]);
    expect(acoes.map((a) => a.alvo)).toContain('rbt12-2027-03');
    expect(acoes[0]?.alvo).toMatch(/^nota-.*-mes$/);
    expect(avisos.map((a) => a.texto)).toEqual(['1 nota fica fora do cálculo (1 de outro CNPJ/CPF).']);
  });

  it('warns when a month is outside the tables the calculator has', () => {
    expect(mesCoberto('2017-12', INFO.periodos)).toBe(false);
    expect(mesCoberto('2026-05', INFO.periodos)).toBe(true);
    expect(mesCoberto('2040-01', INFO.periodos)).toBe(true);
    expect(textoCobertura(INFO.periodos)).toBe('de jan/2018 em diante');
    const notas = guardadas({ numero: '1', mes: '2017-06' });
    const { avisos } = listarPendencias(estado(notas, { empresa: { '2017-06': { rbt12: '1.00' } } }), motivosDasNotas(notas, [], EMPRESA.cnpj), INFO.periodos);
    expect(avisos[0]?.texto).toBe('As tabelas desta calculadora cobrem de jan/2018 em diante: junho de 2017 não será calculado.');
  });
});

describe('filters', () => {
  const notas = guardadas({ numero: '10', mes: '2027-01', tomador: 'Padaria Sol' }, { numero: '4321', mes: '2027-02', valor: null }, { numero: '12', mes: '2027-02', doc: CNPJ_OUTRA });
  const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
  it('by month, only pending, only out, and search by number or client', () => {
    expect(filtrarNotas(notas, m, { ...FILTRO_INICIAL, mes: '2027-02' }).map((n) => n.id)).toEqual([notas[1]?.id, notas[2]?.id]);
    expect(filtrarNotas(notas, m, { ...FILTRO_INICIAL, modo: 'pendencias' }).map((n) => n.id)).toEqual([notas[1]?.id]);
    expect(filtrarNotas(notas, m, { ...FILTRO_INICIAL, modo: 'fora' }).map((n) => n.id)).toEqual([notas[2]?.id]);
    expect(filtrarNotas(notas, m, { ...FILTRO_INICIAL, busca: 'padaria' }).map((n) => n.id)).toEqual([notas[0]?.id]);
    expect(filtrarNotas(notas, m, { ...FILTRO_INICIAL, busca: '4321' }).map((n) => n.id)).toEqual([notas[1]?.id]);
  });
  it('a row already shown stays while the person works on it', () => {
    const resolvida = notas.map((n) => (n.id === notas[1]?.id ? { ...n, valor: '5.00' } : n));
    const f = { ...FILTRO_INICIAL, modo: 'pendencias' as const };
    expect(filtrarNotas(resolvida, m, f)).toHaveLength(0);
    expect(filtrarNotas(resolvida, m, f, new Set([notas[1]?.id as string]))).toHaveLength(1);
  });
  it('reads a typed month in either format', () => {
    expect(lerMes('2027-02')).toBe('2027-02');
    expect(lerMes('2/2027')).toBe('2027-02');
    expect(lerMes(' 11/2026 ')).toBe('2026-11');
    expect(lerMes('13/2026')).toBeNull();
    expect(lerMes('')).toBe('');
  });
});

describe('RBT12 suggested from the screen', () => {
  const doze = Array.from({ length: 12 }, (_, i) => ({ numero: String(100 + i), mes: `2026-${String(i + 1).padStart(2, '0')}`, valor: '1000.50' }));
  it('sums the 12 months of the window (from 2027: m−13 to m−2) when every one has invoices', () => {
    const notas = guardadas(...doze);
    const r = receitaPorMes(notas, motivosDasNotas(notas, [], EMPRESA.cnpj));
    expect(rbt12Sugerido('2027-02', r)).toEqual({ valor: '12006.00', origem: 'soma das notas de jan/2026 a dez/2026', inicio: '2026-01', fim: '2026-12' });
    expect(rbt12Sugerido('2027-01', r)).toBeNull(); // dez/2025 is missing
    // until 2026 the window is m−12 to m−1
    expect(rbt12Sugerido('2027-01', r, { meses: [{ competencia: '2025-12', situacao: 'calculado', notas: 1, receita: '999.50', total: '10.00' }] })).toMatchObject({
      valor: '12005.00',
      origem: 'soma das notas e dos meses já calculados de dez/2025 a nov/2026',
    });
  });
  it('leaves out invoices out of the calculation and non-taxable operations', () => {
    const notas = guardadas(...doze, { numero: '900', mes: '2026-05', valor: '500.00', doc: CNPJ_OUTRA }, { numero: '901', mes: '2026-06', valor: '700.00', atividade: 'nao-tributavel' });
    const r = receitaPorMes(notas, motivosDasNotas(notas, [], EMPRESA.cnpj));
    expect(rbt12Sugerido('2027-02', r)?.valor).toBe('12006.00');
  });
});

describe('outdated results and the month history', () => {
  const notas = guardadas({ numero: '1', mes: '2027-02', valor: '12000.00', retido: true });
  const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
  const corpos = corposPorMes(notas, m);
  const dados = { rbt12: '150000.00' };
  const assinatura = assinaturaMes('2027-02', corpos.get('2027-02') ?? [], dados, true);
  const resultado: ResultadoSalvo = { calculadoEm: '2026-11-28T12:00:00.000Z', versaoBase: 'V0074 (26/11/2026)', meses: [MES_2027_02], erros: [], assinaturas: { '2027-02': assinatura }, entradas: { '2027-02': dados } };

  it('any change of an invoice, of the company data or of the simulation marks the month', () => {
    expect(situacaoDosMeses(resultado, { '2027-02': assinatura }).get('2027-02')).toBe('atual');
    expect(assinaturaMes('2027-02', corpos.get('2027-02') ?? [], { rbt12: '150000.01' }, true)).not.toBe(assinatura);
    const outra = corposPorMes([{ ...(notas[0] as NotaGuardada), atividade: 'comercio' }], m).get('2027-02') ?? [];
    expect(assinaturaMes('2027-02', outra, dados, true)).not.toBe(assinatura);
    // the simulation only matters before 2027
    expect(assinaturaMes('2027-02', corpos.get('2027-02') ?? [], dados, false)).toBe(assinatura);
    expect(assinaturaMes('2026-02', [], dados, false)).not.toBe(assinaturaMes('2026-02', [], dados, true));
    expect(situacaoDosMeses(resultado, { '2027-02': 'outra' }).get('2027-02')).toBe('desatualizado');
    expect(situacaoDosMeses(null, { '2027-02': assinatura }).get('2027-02')).toBe('sem-calculo');
    // every invoice removed: the result stands (guardado); still there but all out: desatualizado
    expect(situacaoDosMeses(resultado, {}).get('2027-02')).toBe('guardado');
    expect(situacaoDosMeses(resultado, {}, new Set(['2027-02'])).get('2027-02')).toBe('desatualizado');
  });

  it('builds the summaries the Meses screen reads (DAS, due date, CBS and IBS inside the DAS)', () => {
    const e = estado(notas, { empresa: { '2027-02': dados }, resultado });
    const receitas = receitaPorMes(notas, m);
    const [r] = resumosDosMeses(e, m, situacaoDosMeses(resultado, { '2027-02': assinatura }), receitas);
    expect(r).toEqual({
      competencia: '2027-02',
      situacao: 'calculado',
      notas: 1,
      receita: '12000.00',
      total: '478.80',
      pendencia: null,
      reforma: { cbs: '111.10', ibs: '1.22', total: '478.80' },
      vencimento: '2027-03-22',
      calculadoEm: '2026-11-28T12:00:00.000Z',
    });
    const [d] = resumosDosMeses(e, m, situacaoDosMeses(resultado, { '2027-02': 'outra' }), receitas);
    expect(d).toMatchObject({ situacao: 'desatualizado', total: '478.80', pendencia: 'Os dados mudaram depois do cálculo: calcule de novo.' });
    const [p] = resumosDosMeses(estado(notas), m, situacaoDosMeses(null, { '2027-02': assinatura }), receitas);
    expect(p).toMatchObject({ situacao: 'pendente', total: null, pendencia: 'Informe o faturamento dos 12 meses anteriores (RBT12) de fevereiro de 2027.', vencimento: '2027-03-22' });
  });

  it('keeps months calculated before whose invoices left the screen', () => {
    const antigo: ResumoMes = { competencia: '2026-12', situacao: 'calculado', notas: 3, receita: '9000.00', total: '540.00' };
    const pendente: ResumoMes = { competencia: '2026-11', situacao: 'pendente', notas: 1, receita: '10.00', total: null };
    const agora: ResumoMes = { competencia: '2027-02', situacao: 'pendente', notas: 1, receita: '12000.00', total: null };
    expect(juntarHistorico({ meses: [antigo, pendente, { ...agora, situacao: 'calculado', total: '1.00' }] }, [agora]).map((x) => [x.competencia, x.situacao])).toEqual([
      ['2026-12', 'calculado'],
      ['2027-02', 'pendente'],
    ]);
  });
});

describe('the account step by step (B18: every subtraction shown)', () => {
  it('ISS retained: effective rate minus the ISS share, then the amount', () => {
    const passos = passosDaLinha(MES_2027_02.das!.linhas[0]!, { rbt12: '150000.00' }).map((p) => semNbsp(p.texto));
    expect(passos).toEqual([
      'Anexo III, 1ª faixa (RBT12 de R$ 150.000,00): alíquota nominal de 6,00% e parcela a deduzir de R$ 0,00.',
      'Alíquota efetiva = (R$ 150.000,00 × 6,00% − R$ 0,00) ÷ R$ 150.000,00 = 6,00%',
      '6,00% − 2,01% (ISS fora do DAS: ISS retido pelo tomador do serviço) = 3,99%',
      'A alíquota aplicada no DAS é 3,99%.',
      'Imposto = R$ 12.000,00 × 3,99% = R$ 478,80',
    ]);
  });
  it('differences in reais, with words', () => {
    const d = diferencaEmReais('478.80', '466.50');
    expect([d.valor, semNbsp(d.texto)]).toEqual(['12.30', 'R$ 12,30 a mais']);
    expect(semNbsp(diferencaEmReais('1.20', '1.22').texto)).toBe('R$ 0,02 a menos');
    expect(diferencaEmReais('5', '5.00').texto).toBe('o mesmo valor');
  });
  it('names the invoice in server messages (two invoices may share a number)', () => {
    const n = guardarNota(nfse({ numero: '42', mes: '2027-02', doc: CNPJ_OUTRA, nome: 'OUTRA EMPRESA LTDA' }));
    expect(mensagemComNota('Nota nº 42 fora do cálculo: emitida por outro CNPJ/CPF', n)).toBe('NFS-e nº 42 de OUTRA EMPRESA LTDA fora do cálculo: emitida por outro CNPJ/CPF');
  });
});

describe('reading invoices', () => {
  it('counts repeats once, keeps the cancellation keys for invoices sent later, and keeps only the fields it needs', () => {
    const a = nfse({ numero: '1', mes: '2027-02' });
    const b = nfse({ numero: '2', mes: '2027-02' });
    const r1 = receberNotas(estadoInicial(), [a, { ...a, arquivo: 'copia.pdf' }], [{ tipo: 'cancelamento', chave: b.chave as string, descricao: 'Cancelamento de NFS-e' }]);
    expect([r1.lidas, r1.repetidas, r1.canceladas]).toEqual([1, 1, 0]);
    const r2 = receberNotas(r1.estado, [{ ...b, rtc: { grande: true }, ibscbs: {} }]);
    expect([r2.lidas, r2.canceladas]).toEqual([1, 1]);
    expect(motivosDasNotas(r2.estado.notas, r2.estado.canceladas, EMPRESA.cnpj).get(b.id)).toBe('cancelada (evento de cancelamento enviado)');
    const guardada = r2.estado.notas[1] as unknown as Record<string, unknown>;
    expect(guardada.rtc).toBeUndefined();
    expect(guardada.ibscbs).toBeUndefined();
    expect(guardada.prestador).toEqual({ doc: EMPRESA.cnpj, nome: 'EXEMPLO SERVICOS LTDA' });
  });
});

// ── third review wave ───────────────────────────────────────────────────────

/** A month whose DAS covers only some of its notes (server answer with invented values). */
const mesParcial = (marcado: boolean): MesSimples => ({
  ...MES_2027_02,
  notas: ['nota-114', 'manual-2'],
  receitaTotal: '42000.00',
  pendencias: ['Escolha o tipo de atividade da nota manual-2.'],
  das: { ...(MES_2027_02.das as NonNullable<MesSimples['das']>), ...(marcado ? { incompleto: true, notasNaoCalculadas: ['manual-2'] } : {}) },
});

describe('a DAS that left notes out is never a plain "calculado"', () => {
  const notas = guardadas({ numero: '1', mes: '2027-02', valor: '12000.00', retido: true });
  const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
  const situacoes = new Map([['2027-02', 'atual' as const]]);
  const comResultado = (mes: MesSimples) =>
    estado(notas, { resultado: { calculadoEm: '2026-11-28T12:00:00.000Z', versaoBase: null, meses: [mes], erros: [], assinaturas: {}, entradas: {} } });

  it('marked by the server (and saved before the mark): calculated with the caveat "Total incompleto"', () => {
    for (const marcado of [true, false]) {
      const mes = mesParcial(marcado);
      expect(dasIncompleto(mes)).toBe(true);
      const [r] = resumosDosMeses(comResultado(mes), m, situacoes, receitaPorMes(notas, m));
      expect(r).toMatchObject({ situacao: 'calculado', total: '478.80', pendencia: 'Total incompleto: Escolha o tipo de atividade da nota manual-2.' });
    }
    expect(dasIncompleto(MES_2027_02)).toBe(false);
  });

  it('a saved DAS without any line and with pending items is a pending month, not R$ 0,00', () => {
    const vazio: MesSimples = { ...MES_2027_02, pendencias: ['Informe a folha de salários dos últimos 12 meses: esta atividade depende do Fator "r".'], das: { linhas: [], total: '0.00', receita: '0.00', naoTributavel: '0.00', porTributo: {}, aliquotaMedia: null } };
    const [r] = resumosDosMeses(comResultado(vazio), m, situacoes, receitaPorMes(notas, m));
    expect(r).toMatchObject({ situacao: 'pendente', total: null });
    expect(textoAnuncio([vazio])).toBe('1 mês ficou com pendências.');
  });

  it('the result line, the announcement and the CSV say it is incomplete', () => {
    const parcial = mesParcial(true);
    expect(resumoDoResultado([parcial])).toBe('DAS calculado para 0 de 1 mês; 1 mês com DAS incompleto.');
    expect(resumoDoResultado([MES_2027_02, { ...parcial, competencia: '2027-03' }])).toBe('DAS calculado para 1 de 2 meses; 1 mês com DAS incompleto.');
    expect(semNbsp(textoAnuncio([parcial]))).toBe('DAS de fevereiro de 2027: R$ 478,80 (incompleto).');
    const resultado = { calculadoEm: '2026-11-28T12:00:00.000Z', versaoBase: null, meses: [parcial, { ...MES_2027_02, competencia: '2027-03' }], erros: [], assinaturas: {}, entradas: {} };
    const situacao = COLUNAS_RESUMO.find((c) => c.titulo === 'Situação');
    const sit = linhasResumoCsv(resultado, new Map([['2027-02', 'atual'], ['2027-03', 'atual']])).map((l) => situacao?.valor(l));
    expect(sit).toEqual(['DAS incompleto', 'calculado']);
  });
});

describe('the suggested RBT12 only uses months really calculated', () => {
  const r = new Map(Array.from({ length: 11 }, (_, i) => [`2026-${String(i + 1).padStart(2, '0')}`, '1000.00']));
  const mes = (situacao: ResumoMes['situacao'], extra: Partial<ResumoMes> = {}): { meses: ResumoMes[] } => ({ meses: [{ competencia: '2025-12', situacao, notas: 1, receita: '0.00', total: null, ...extra }] });
  it('a pending, an outdated or an incomplete month of the history never fills the window', () => {
    expect(rbt12Sugerido('2027-01', r, mes('pendente'))).toBeNull();
    expect(rbt12Sugerido('2027-01', r, mes('desatualizado', { receita: '900.00', total: '50.00' }))).toBeNull();
    expect(rbt12Sugerido('2027-01', r, mes('calculado', { receita: '900.00', total: '50.00', pendencia: 'Total incompleto: Escolha o tipo de atividade da nota 7.' }))).toBeNull();
    expect(rbt12Sugerido('2027-01', r, mes('calculado', { receita: '900.00', total: '50.00' }))?.valor).toBe('11900.00');
  });

  it('whole chain: a month whose invoice has no value yet leaves the suggestion empty', () => {
    const meses = ['2025-03', '2025-04', '2025-05', '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'];
    const notas = guardadas(...meses.map((mes, i) => ({ numero: String(200 + i), mes, valor: mes === '2025-06' ? null : '10000.00' })));
    const mot = motivosDasNotas(notas, [], EMPRESA.cnpj);
    const receitas = receitaPorMes(notas, mot);
    expect(rbt12Sugerido('2026-03', receitas)).toBeNull();
    const e = estado(notas);
    const assin = Object.fromEntries(meses.map((x) => [x, 'a']));
    const historico = juntarHistorico(null, resumosDosMeses(e, mot, situacaoDosMeses(null, assin), receitas));
    expect(historico.find((x) => x.competencia === '2025-06')).toMatchObject({ situacao: 'pendente', receita: '0.00' });
    expect(rbt12Sugerido('2026-03', receitas, { meses: historico })).toBeNull();
  });
});

describe('MEI invoices are out on the screen too (same rule as the server)', () => {
  const normal = guardarNota(nfse({ numero: '1', mes: '2026-02', valor: '10000.00' }));
  const meiNfse = { ...guardarNota(nfse({ numero: '2', mes: '2026-02', valor: '10000.00' })), opSimpNac: '2' } as NotaGuardada;
  const meiCrt = { ...guardarNota(nfse({ numero: '3', mes: '2026-01', valor: '5000.00' })), crt: '4' } as NotaGuardada;
  const notas = [normal, meiNfse, meiCrt];
  const m = motivosDasNotas(notas, [], EMPRESA.cnpj);

  it('opSimpNac 2 or CRT 4 get their own reason; the month with only MEI invoices is not calculated', () => {
    expect(m.get(meiNfse.id)).toBe(MOTIVO_MEI);
    expect(m.get(meiCrt.id)).toBe(MOTIVO_MEI);
    expect(m.get(normal.id)).toBeNull();
    expect(mesesDoCalculo(notas, m)).toEqual(['2026-02']);
    expect(mesesSoComExcluidas(notas, m)).toEqual(['2026-01']);
    expect(receitaPorMes(notas, m).get('2026-02')).toBe('10000.00');
    expect(listarPendencias(estado(notas), m, INFO.periodos).avisos.find((a) => a.chave === 'fora')?.texto).toBe('2 notas ficam fora do cálculo (2 emitida como MEI).');
    const noCalculo = COLUNAS_NOTAS.find((c) => c.titulo === 'No cálculo');
    expect(linhasNotasCsv(notas, m, ATIVIDADES, null).map((l) => [l.nota.id, noCalculo?.valor(l)])).toContainEqual([meiNfse.id, false]);
  });
});

describe('Fator "r": the sentence follows the Anexo of the line, never the rounded percentage', () => {
  const fatorR = ATIVIDADES.find((a) => a.id === 'servicos-fator-r');
  const linha = (anexo: string, fator: string) => ({ ...(MES_2027_02.das?.linhas[0] as NonNullable<MesSimples['das']>['linhas'][number]), atividade: 'servicos-fator-r', anexo, fatorR: fator, excluidos: [] });
  const textos = (anexo: string, fator: string, folha: string) => passosDaLinha(linha(anexo, fator), { rbt12: '1000000.00', folha12: folha }, fatorR).map((p) => semNbsp(p.texto));
  it('Anexo V says "abaixo de 28%" even when an older server sent 28.00', () => {
    expect(textos('V', '27.99', '279960.00')).toContain('Abaixo de 28%: a receita vai para o Anexo V.');
    expect(textos('V', '28.00', '279960.00')).toContain('Abaixo de 28%: a receita vai para o Anexo V.');
    expect(textos('V', '28.00', '279960.00').join(' ')).not.toMatch(/28% ou mais/);
    expect(textos('III', '28.00', '280000.00')).toContain('28% ou mais: a receita vai para o Anexo III (mais barato).');
  });
});

describe('a month with only invoices out of the calculation goes to the history as "so-fora"', () => {
  it('with the count of its invoices; the step 1 summary counts every month with invoices', () => {
    const dentro = guardarNota(nfse({ numero: '1', mes: '2027-02', valor: '100.00' }));
    const fora = guardadas({ numero: '7', mes: '2026-04', doc: CNPJ_OUTRA }, { numero: '8', mes: '2026-04', doc: CNPJ_OUTRA });
    const notas = [dentro, ...fora];
    const m = motivosDasNotas(notas, [], EMPRESA.cnpj);
    const situacoes = situacaoDosMeses(null, assinaturasAtuaisDe(notas, m), new Set(['2026-04', '2027-02']));
    const meses = resumosDosMeses(estado(notas), m, situacoes, receitaPorMes(notas, m));
    expect(meses.map((x) => [x.competencia, x.situacao, x.foraDoCalculo ?? null])).toEqual([
      ['2026-04', 'so-fora', 2],
      ['2027-02', 'pendente', null],
    ]);
  });
});

function assinaturasAtuaisDe(notas: NotaGuardada[], m: Map<string, string | null>): Record<string, string> {
  const corpos = corposPorMes(notas, m);
  return Object.fromEntries([...corpos].map(([mes, lista]) => [mes, assinaturaMes(mes, lista, undefined, true)]));
}

describe('saved work with an unexpected shape (a backup edited by hand) never breaks the screen', () => {
  const base = { ...estadoInicial(), resultado: null };
  const resultado = (extra: Record<string, unknown>) => ({ calculadoEm: '2026-11-28T12:00:00.000Z', versaoBase: null, meses: [], erros: [], assinaturas: {}, entradas: {}, ...extra });
  it.each([
    ['historico.meses is an object', { ...base, historico: { meses: {} } }],
    ['a month of the result without anything', { ...base, resultado: resultado({ meses: [{}, {}] }) }],
    ['a month with only the competência', { ...base, resultado: resultado({ meses: [{ competencia: '2026-01' }] }) }],
    ['assinaturas null', { ...base, resultado: resultado({ assinaturas: null }) }],
    ['resultado is text', { ...base, resultado: 'lixo' }],
  ])('%s: not taken as is, and the normalized state drops the bad part', (_nome, salvo) => {
    expect(ehEstadoAtual(salvo)).toBe(false);
    const e = normalizarEstado(salvo);
    expect(e.resultado).toBeNull();
    expect(Array.isArray(e.historico?.meses ?? [])).toBe(true);
  });
  it('a whole result and history stay', () => {
    const ok = { ...base, resultado: resultado({ meses: [MES_2027_02] }), historico: { atualizadoEm: '', meses: [{ competencia: '2027-02', situacao: 'calculado', notas: 1, receita: '1.00', total: '1.00' }] } };
    expect(ehEstadoAtual(ok)).toBe(true);
  });
});
