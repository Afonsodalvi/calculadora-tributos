// Port of internal/domain/presentation/danfse_format_test.go and of the Go-semantics helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../src/danfse/formatos.js';
import { fixed, formatNum, formatReal, parseFloat64, parseInt64, queryEscape, quote, toUpper, trimSpace } from '../../src/danfse/gostr.js';

const tabela = (fn, casos) => { for (const [entrada, esperado] of casos) assert.equal(fn(entrada), esperado, `${fn.name}(${JSON.stringify(entrada)})`); };

test('FormatarDocumento: CPF, CNPJ, CNPJ alfanumérico, tamanho inválido, espaços', () => {
  tabela(F.formatarDocumento, [['12345678901', '123.456.789-01'], ['12345678000195', '12.345.678/0001-95'], ['12ABC34501DE35', '12.ABC.345/01DE-35'],
    ['12345', '12345'], ['  12345678901  ', '123.456.789-01']]);
});

test('FormatarDocumento corta por bytes como o Go (runas de 2 bytes viram U+FFFD)', () => {
  assert.equal(F.formatarDocumento('AÁBCDEFGHI'), 'AÁ.BCD.EFG-HI'); // 11 bytes, cuts between runes
  assert.equal(F.formatarDocumento('AAÁBCDEFGH'), 'AA�.�BC.DEF-GH'); // 11 bytes, cuts inside "Á"
  assert.equal(F.formatarDocumento('ÁÁÁÁÁÁÁ'), `Á.Á${'�'}.${'�'}Á/ÁÁ-Á`); // 14 bytes
});

test('FormatarCEP / FormatarTelefone', () => {
  tabela(F.formatarCEP, [['01001000', '01.001-000'], ['12345', '12345']]);
  tabela(F.formatarTelefone, [['(11) 1234-5678', '(11) 1234-5678'], ['11912345678', '(11) 91234-5678'], ['12345', '12345'], ['+55 (11) 3333-4444 r9', '551133334444'.slice(0) + '9']]);
});

test('FormatarMoeda / Percentual / ValorMonetario', () => {
  tabela(F.formatarMoeda, [[1234.56, 'R$ 1.234,56'], [-1234.56, 'R$ -1.234,56'], [0, 'R$ 0,00'], [1234567.891, 'R$ 1.234.567,89']]);
  tabela(F.formatarPercentual, [[12.345, '12,35%'], [0.125, '0,12%'], [2.375, '2,38%']]);
  tabela(F.formatarNumeroPercentual, [[12.345, '12,35'], [5, '5,00']]);
  tabela(F.formatarNumeroPercentualOuTraco, [[0, '-'], [5, '5,00']]);
  tabela(F.formatarPercentualOuTraco, [[0, '-'], [5, '5,00%']]);
  tabela(F.formatarValorMonetario, [[1234.56, 'R$ 1.234,56'], [0, 'R$ 0,00'], [-5, 'R$ 5,00']]);
  tabela(F.formatarValorMonetarioOuTraco, [[null, '-'], [0, '-'], [123.45, 'R$ 123,45'], [10.125, 'R$ 10,12']]);
});

test('valores NaN/Inf: o Go entra em pânico (índice fora do intervalo) → erro marcado como pânico', () => {
  assert.throws(() => F.formatarValorMonetario(NaN), (e) => e.panico === true);
  assert.throws(() => F.formatarMoeda(Infinity), (e) => e.panico === true);
});

test('FormatarData / FormatarDataHora', () => {
  tabela(F.formatarData, [['2026-07-14', '14/07/2026'], ['', '-'], ['  ', '-'], ['14/07/2026', '14/07/2026'], ['2026-7-14', '2026-7-14']]);
  tabela(F.formatarDataHora, [['2026-07-14T10:30:00-03:00', '14/07/2026 10:30:00'], ['2026-07-14T10:30:00.123Z', '14/07/2026 10:30:00'],
    ['', '-'], ['14-07-2026 10:00:00', '14-07-2026 10:00:00'], ['2026-07-14', '14/07/2026'], ['2026-07-14T10:30', '2026-07-14T10:30']]);
});

test('códigos: tributação nacional, NBS, município/UF, IBGE/CEP, traço', () => {
  tabela(F.formatarCodigoTributacaoNacional, [['010101', '01.01.01'], ['12345', '12345'], ['01.01.01', '01.01.01']]);
  tabela(F.formatarNBS, [['110010100', '1.1001.01.00'], ['12345', '12345'], ['1.1001.01.00', '1.1001.01.00']]);
  const mun = [['São Paulo', 'SP', 'São Paulo / SP'], ['São Paulo', '', 'São Paulo'], ['', 'SP', 'SP'], ['', '', '-']];
  for (const [m, u, e] of mun) assert.equal(F.formatarMunicipioUF(m, u), e);
  const ibge = [['3550308', '01001000', '3550308 / 01.001-000'], ['3550308', '', '3550308'], ['', '01001000', '01.001-000'], ['', '', '-'], ['  ', '  ', '-']];
  for (const [i, c, e] of ibge) assert.equal(F.formatarCodigoIBGECEP(i, c), e);
  tabela(F.tracoSeVazio, [['', '-'], ['  ', '-'], ['São Paulo', 'São Paulo']]);
  assert.equal(F.primeiroNaoVazio('', ' ', 'x'), 'x');
  assert.equal(F.primeiroNaoVazio('', ''), '-');
  assert.equal(F.montarEndereco(' Rua A ', '', '10', ' '), 'Rua A, 10');
  assert.equal(F.montarEndereco('', ' '), '-');
});

test('tabelas de descrição (mapas do presenter)', () => {
  tabela(F.mapearCStat, [['100', 'NFS-e Regular'], ['101', 'NFS-e Cancelada'], ['102', 'NFS-e Substituída'], ['103', 'NFS-e de Decisão Judicial ou Administrativa'],
    ['104', 'NFS-e Emitida em Contingência'], ['105', 'NFS-e de Ajuste'], ['', '-'], ['999', '999']]);
  tabela(F.mapearTipoAmbiente, [[1, 'Produção'], [2, 'Homologação'], [9, '-']]);
  tabela(F.mapearAmbienteGerador, [['1', 'Ambiente de Produção'], ['2', 'Ambiente de Homologação'], ['9', '-'], [' 1', '-']]);
  tabela(F.mapearTipoEmitente, [[1, 'Prestador'], [2, 'Tomador'], [3, 'Intermediário'], [9, '-']]);
  tabela(F.mapearFinalidadeNFSe, [[0, 'NFS-e regular'], [1, 'NFS-e de substituição'], [2, 'NFS-e de ajuste'], [9, '-']]);
  tabela(F.mapearTributacaoISSQN, [[1, 'Operação Tributável'], [2, 'Imunidade'], [3, 'Exportação de Serviço'], [4, 'Não Incidência'], [0, '-'], [99, '-']]);
  tabela(F.mapearOpcaoSimplesNacional, [[1, '1 - Não Optante'], [2, '2 - Optante - MEI'], [3, '3 - Optante - ME/EPP'], [0, '-'], [99, '-']]);
  tabela(F.mapearRegimeEspecialTributacao, [[0, 'Nenhum'], [1, 'Ato Cooperado (Cooperativa)'], [2, 'Estimativa'], [3, 'Microempresa Municipal'],
    [4, 'Notário ou Registrador'], [5, 'Profissional Autônomo'], [6, 'Sociedade de Profissionais'], [9, 'Outros'], [99, '-']]);
  tabela(F.mapearRegimeApuracaoSN, [[1, '1 - Regime de apuração dos tributos federais e municipal pelo SN'],
    [2, '2 - Regime de apuração dos tributos federais pelo SN e ISSQN por fora do SN'], [3, '-'], [0, '-'], [99, '-']]);
  tabela(F.mapearSuspensaoExigibilidade, [[1, 'Exigibilidade Suspensa por Decisão Judicial'], [2, 'Exigibilidade Suspensa por Processo Administrativo'], [0, '-'], [99, '-']]);
  tabela(F.mapearTipoBeneficioMunicipal, [[1, 'Isenção'], [2, "Redução da BC em 'ppBM' %'"], [3, "Redução da BC em R$ 'vInfoBM'"], [4, "Alíquota Diferenciada de 'aliqDifBM' %"], [0, '-'], [99, '-']]);
  tabela(F.mapearTipoRetencaoISSQN, [[1, 'Não Retido'], [2, 'Retido pelo Tomador'], [3, 'Retido pelo Intermediário'], [0, '-'], [99, '-']]);
  tabela(F.mapearTipoRetencaoPISCOFINS, [[0, 'PIS/COFINS/CSLL Não Retidos'], [1, 'PIS/COFINS Retidos'], [2, 'PIS/COFINS Não Retidos'], [3, 'PIS/COFINS/CSLL Retidos'],
    [4, 'PIS/COFINS Retidos, CSLL Não Retido'], [5, 'PIS Retido, COFINS/CSLL Não Retido'], [6, 'COFINS Retido, PIS/CSLL Não Retido'],
    [7, 'PIS Não Retido, COFINS/CSLL Retidos'], [8, 'PIS/COFINS Não Retidos, CSLL Retido'], [9, 'COFINS Não Retido, PIS/CSLL Retidos'], [99, '-']]);
  tabela(F.mapearTipoImunidade, [[0, '-'], [1, 'Patrimônio, renda ou serviços, uns dos outros (CF88, Art 150, VI, a)'], [99, '-']]);
  tabela(F.mapearCodigoNaoNIF, [[1, 'Não informado na nota de origem'], [2, 'Dispensado do NIF'], [3, 'Não exigência do NIF'], [0, '-'], [99, '-']]);
});

test('%.Nf do Go: valor exato do double, empate exato para o par', () => {
  tabela((x) => fixed(x, 2), [[0.125, '0.12'], [0.375, '0.38'], [10.125, '10.12'], [2.675, '2.67'], [1.005, '1.00'], [-0.001, '-0.00'], [1e21, '1000000000000000000000.00']]);
  tabela(formatNum, [[1, '1'], [-0, '0'], [0.5, '0.5'], [158.22682700000001, '158.226827'], [-0.7071067811865476, '-0.707107'], [1e-7, '0'], [-1e-7, '-0']]);
  tabela(formatReal, [[0.35, '0.35'], [595.28, '595.28'], [1, '1.0']]);
});

test('strconv: ParseFloat/ParseInt com as mensagens do Go', () => {
  assert.equal(parseFloat64('1e3'), 1000);
  assert.equal(parseFloat64('.5'), 0.5);
  assert.equal(parseFloat64('0x1p-2'), 0.25);
  assert.equal(parseFloat64('-Inf'), -Infinity);
  assert.throws(() => parseFloat64('1,00'), { message: 'strconv.ParseFloat: parsing "1,00": invalid syntax' });
  assert.throws(() => parseFloat64(''), { message: 'strconv.ParseFloat: parsing "": invalid syntax' });
  assert.throws(() => parseFloat64('1e400'), { message: 'strconv.ParseFloat: parsing "1e400": value out of range' });
  assert.throws(() => parseFloat64('1_000'), { message: 'strconv.ParseFloat: parsing "1_000": invalid syntax' });
  assert.equal(parseInt64('+42'), 42);
  assert.throws(() => parseInt64('2.0'), { message: 'strconv.ParseInt: parsing "2.0": invalid syntax' });
  assert.throws(() => parseInt64('99999999999999999999'), { message: 'strconv.ParseInt: parsing "99999999999999999999": value out of range' });
  assert.equal(quote('a"b\\c\n\u0001é'), '"a\\"b\\\\c\\n\\x01é"');
});

test('TrimSpace, ToUpper e QueryEscape do Go', () => {
  assert.equal(trimSpace(' \u0085 x 　\t'), 'x');
  assert.equal(trimSpace('﻿x'), '﻿x'); // BOM is not white space in Go
  assert.equal(toUpper('br'), 'BR');
  assert.equal(toUpper('ß'), 'ß');
  assert.equal(queryEscape('+100&test é/~ x'), '%2B100%26test+%C3%A9%2F~+x');
});
