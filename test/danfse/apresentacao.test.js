// Port of the applicable cases of internal/service/danfse_presenter_test.go and of the renderer's
// text/layout tests (internal/renderer/{text_test.go,layout_test.go}).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apresentar } from '../../src/danfse/apresentacao.js';
import { catalogoFiel } from '../../src/danfse/catalogo.js';
import { HELVETICA, HELVETICA_BOLD } from '../../src/danfse/fonte.js';
import { preparar } from '../../src/danfse/preparacao.js';
import { gerarQR } from '../../src/danfse/qr.js';
import { _interno, fit, truncateText } from '../../src/danfse/renderizador.js';
import { fixture } from './util.js';

const doc = (xml, opts = {}) => apresentar(preparar(Buffer.from(xml), { catalogo: catalogoFiel(), ...opts }), opts);
const rich = fixture('sinteticos/rich.xml').toString();

test('partes: tomador/intermediário/destinatário ausentes → mensagens de supressão', () => {
  const d = doc('<NFSe><infNFSe Id="NFS1"/></NFSe>');
  assert.deepEqual([d.Partes.Tomador.Visivel, d.Partes.Destinatario.Visivel, d.Partes.Intermediario.Visivel], [false, false, false]);
  assert.equal(d.Partes.Tomador.MensagemSupressao, 'TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');
  assert.equal(d.Partes.Destinatario.MensagemSupressao, 'DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');
  assert.equal(d.Partes.Intermediario.MensagemSupressao, 'INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');
  assert.equal(d.Tributacoes.Municipal.MensagemSupressao, 'TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN');
  assert.equal(d.Partes.Emitente.SimplesNacional, '-');
  assert.equal(d.Partes.Emitente.RegimeApuracaoSN, '-');
});

test('destinatário igual ao tomador (CNPJ, CPF ou NIF iguais e não vazios)', () => {
  const d = doc(rich.replace('<CNPJ>11222333000181</CNPJ>', '<CPF>12345678909</CPF>'));
  assert.equal(d.Partes.Destinatario.Visivel, false);
  assert.equal(d.Partes.Destinatario.MensagemSupressao, 'O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO');
  assert.equal(doc(rich).Partes.Destinatario.CNPJCPFNIF, '11.222.333/0001-81');
});

test('cabeçalho, acesso e serviço', () => {
  const d = doc(rich);
  assert.equal(d.Cabecalho.Municipio, 'São Paulo');
  assert.equal(d.Cabecalho.AmbienteGerador, 'Ambiente de Produção');
  assert.equal(d.Cabecalho.TipoAmbiente, 'Homologação');
  assert.equal(d.Acesso.ChaveAcesso, '35503082299999999000199000000000012345678901234567');
  assert.equal(d.Acesso.DataHoraEmissaoNFSe, '30/09/2026 23:59:58');
  assert.equal(d.Acesso.TipoEmitente, 'Intermediário');
  assert.equal(d.Acesso.Finalidade, 'NFS-e de substituição');
  assert.equal(d.Servico.CodigoTribNacMun, '01.01.01 / 001');
  assert.equal(d.Servico.CodigoNBS, '1.1501.30.00');
  assert.equal(d.Servico.LocalPrestacaoUF, 'Rio de Janeiro / RJ / BR');
  assert.equal(doc(rich.replace('<locPrest><cLocPrestacao>3304557</cLocPrestacao></locPrest>', '<locPrest><cPaisPrestacao>us</cPaisPrestacao></locPrest>')).Servico.LocalPrestacaoUF, 'Rio de Janeiro / - / US');
});

test('tributação federal: tpRetPisCofins = 1 soma CSLL+PIS+COFINS e zera os débitos próprios; competência 2027 oculta a linha', () => {
  const d = doc(rich);
  assert.equal(d.Tributacoes.Federal.ContribSocRet, 'R$ 574,08'); // 123,46 + 80,25 + 370,37
  assert.equal(d.Tributacoes.Federal.PISDebito, 'R$ 0,00');
  assert.equal(d.Tributacoes.Federal.DescContribRet, 'PIS/COFINS Retidos');
  const nao1 = doc(rich.replace('<tpRetPisCofins>1</tpRetPisCofins>', '<tpRetPisCofins>2</tpRetPisCofins>'));
  assert.equal(nao1.Tributacoes.Federal.ContribSocRet, 'R$ 123,46');
  assert.equal(nao1.Tributacoes.Federal.PISDebito, 'R$ 80,25');
  for (const [dc, exibe] of [['2026-12-31', true], ['2027-01-01', false], ['', true], ['2026-02-30', true], ['abc', true]]) {
    assert.equal(doc(rich.replace('<dCompet>2026-09-30</dCompet>', `<dCompet>${dc}</dCompet>`)).Tributacoes.Federal.ExibirPisCofins, exibe, dc);
  }
});

test('totais e IBS/CBS', () => {
  const d = doc(rich);
  assert.equal(d.Totais.ValorOperacaoServico, 'R$ 12.345,67');
  assert.equal(d.Totais.TotalIBSCBS, 'R$ 48,00');
  assert.equal(d.Totais.ValorLiquidoIBSCBS, 'R$ 11.154,31');
  assert.equal(d.Tributacoes.IBSCBS.CSTcClassTrib, '200 / 200001');
  assert.equal(d.Tributacoes.IBSCBS.RedAliqIBSRedAliqCBS, '60,00% / 60,00% / 60,00%');
  assert.equal(d.Tributacoes.IBSCBS.AliqIBSUFIBSMun, '0,10% / -');
  const sem = doc('<NFSe><infNFSe Id="NFS1"/></NFSe>');
  assert.equal(sem.Totais.TotalIBSCBS, '-');
  assert.equal(sem.Totais.ValorLiquido, 'R$ 0,00');
  assert.equal(sem.Tributacoes.IBSCBS.CSTcClassTrib, '-');
});

test('texto: truncateText/fit com "..." e busca binária; vazio quando só "..." cabe', () => {
  assert.equal(truncateText('Hello', HELVETICA, 7, 200), 'Hello');
  const t = truncateText('This is a very long text that should be truncated with ellipsis', HELVETICA, 7, 50);
  assert.ok(t.endsWith('...') && HELVETICA.medir(t, 7) <= 50);
  assert.equal(truncateText('This is a very long text that cannot fit in a tiny space', HELVETICA, 7, 5), '');
  assert.equal(truncateText('', HELVETICA, 7, 100), '');
  assert.equal(fit('Nome / Nome Empresarial', HELVETICA_BOLD, 6, 1000), 'Nome / Nome Empresarial');
});

test('medição: larguras AFM e kerning entre grafemas (folio MeasureString)', () => {
  assert.equal(HELVETICA.medir('AV', 1000), 667 + 667 - 70);
  // "DANFSe v2.0" centred in [5.41; 15.60] cm at 9 pt gives the official 269.951528 (see the content streams)
  assert.equal((5.41 * 72 / 2.54) + ((10.19 * 72 / 2.54) - HELVETICA_BOLD.medir('DANFSe v2.0', 9)) / 2 > 269.95, true);
  assert.equal(HELVETICA.medir('é', 10), HELVETICA.medir('e', 10)); // combining mark: width 0
  assert.equal(HELVETICA.medir('\u{1F1E7}\u{1F1F7}', 10), 278 / 1000 * 10); // flag = one cluster, default width 278
  assert.equal(HELVETICA.prefixo('abc def', 10, 0), 1); // always at least one rune
});

test('layout: alocação usa o espaço disponível; canhoto oculto libera linhas', () => {
  const { montarLayout, alocarTexto, contarLinhasCompl, CM_PT, LINE_STEP } = _interno;
  assert.equal(CM_PT, 7200 / 254); // Go constant 72.0/2.54, rounded once
  assert.ok(Math.abs(LINE_STEP - (7 * 1.2) / CM_PT) < 1e-12);
  const d = { Partes: { Tomador: { Visivel: true }, Destinatario: { Visivel: false }, Intermediario: { Visivel: false } }, Tributacoes: { Municipal: { Visivel: true } }, Canhoto: { Visivel: true } };
  const l = montarLayout(d);
  assert.ok(Math.abs(l.serviceTop - 9.66) < 1e-9);
  const a = alocarTexto(l, d, 16, 20);
  assert.ok(a.descLinhas > 8 && a.complLinhas >= 1);
  assert.ok(contarLinhasCompl(23.09, 27.65 + 0.67) > contarLinhasCompl(23.09, 27.65));
});

test('QR: URL de 103 bytes → versão 6 (41×41), padrões de posição nos três cantos', () => {
  const m = gerarQR('https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=35503082299999999000199000000000012345678901234567');
  assert.equal(m.length, 41);
  for (const [r, c] of [[0, 0], [0, 34], [34, 0]]) assert.ok(m[r][c] && m[r + 6][c + 6] && m[r + 3][c + 3] && !m[r + 1][c + 1]);
  assert.equal(gerarQR('x'.repeat(300)).length, 17 + 4 * 13);
  assert.throws(() => gerarQR(''), /empty data/);
});
