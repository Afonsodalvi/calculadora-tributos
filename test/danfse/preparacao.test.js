// Port of internal/service/{danfse_preparation_test.go,danfse_tax_totals_test.go,xml_security_test.go}
// and utils_strings_test.go, plus the Go encoding/xml semantics the port relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogoFiel } from '../../src/danfse/catalogo.js';
import { montarLinhaTotaisTributos, preparar, sanitizarAmpersand, truncarComReticencias } from '../../src/danfse/preparacao.js';
import { rejeitarDTD } from '../../src/danfse/xml.js';
import { fixture } from './util.js';

const prep = (xml, opts = {}) => preparar(Buffer.from(xml), { catalogo: catalogoFiel(), ...opts });

/** Minimal NFS-e of the upstream tests. */
const nota = ({ id = 'NFS123', desc = 'Servico', compl = '', extraDPS = '', totTrib = '' } = {}) => `<NFSe versao="1.00">
  <infNFSe Id="${id}" dhProc="2026-07-14T10:00:00-03:00">
    <nNFSe>101</nNFSe><ambGer>1</ambGer>
    <DPS><infDPS>
      <nDPS>101</nDPS><serie>1</serie><dhEmi>2026-07-14T10:00:00-03:00</dhEmi><dCompet>2026-07-14</dCompet>
      <tpEmit>1</tpEmit><tpAmb>1</tpAmb>
      <prest><regTrib><opSimpNac>1</opSimpNac></regTrib></prest>
      <serv><cServ><cTribNac>010101</cTribNac><xDescServ>${desc}</xDescServ></cServ>${compl ? `<infoCompl><xInfComp>${compl}</xInfComp></infoCompl>` : ''}</serv>
      <valores><vServPrest><vServ>100</vServ></vServPrest><trib>${totTrib}</trib></valores>${extraDPS}
    </infDPS></DPS>
    <emit><CNPJ>12345678000195</CNPJ><xNome>Prestador</xNome><enderNac><cMun>3550308</cMun><CEP>01001000</CEP></enderNac></emit>
    <valores><vLiq>100</vLiq></valores>
  </infNFSe>
</NFSe>`;

test('SanitizarAmpersand: preserva entidades válidas e escapa "&" solto', () => {
  const s = (x) => sanitizarAmpersand(Buffer.from(x)).toString();
  assert.equal(s('&amp; &lt; &gt; &quot; &apos; &#65; &#x41;'), '&amp; &lt; &gt; &quot; &apos; &#65; &#x41;');
  assert.equal(s('A & B'), 'A &amp; B');
  assert.equal(s('no ampersand here'), 'no ampersand here');
  assert.equal(s('safe &amp; unsafe & evil'), 'safe &amp; unsafe &amp; evil');
  assert.equal(s('&nbsp; &#; &#xZ;'), '&amp;nbsp; &amp;#; &amp;#xZ;');
});

test('TruncarComReticencias conta runas e remove espaços/quebras finais antes de "..."', () => {
  assert.equal(truncarComReticencias('abc', 3), 'abc');
  assert.equal(truncarComReticencias('ab \ncd', 3), 'ab...');
  assert.equal(truncarComReticencias('😀😀😀😀', 2), '😀😀...');
});

test('RejectDTDAndEntities', () => {
  const r = (x) => () => rejeitarDTD(Buffer.from(x));
  assert.throws(r('<?xml version="1.0"?><!DOCTYPE foo SYSTEM "http://evil.com/evil.dtd"><NFSe><infNFSe Id="NFS123"></infNFSe></NFSe>'), { message: 'XML contains DTD or entity declaration' });
  assert.throws(r('<?xml version="1.0"?><!ENTITY foo "bar"><NFSe><infNFSe Id="NFS123"></infNFSe></NFSe>'), { message: /entity/ });
  assert.throws(r('<?xml version="1.0"?><!doctype foo><NFSe><infNFSe Id="NFS123"></infNFSe></NFSe>'), { message: /DTD/ });
  assert.doesNotThrow(r('<?xml version="1.0" encoding="UTF-8"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infNFSe Id="NFS123"></infNFSe></NFSe>'));
  assert.doesNotThrow(r('<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" xmlns:ns2="http://example.com"><infNFSe Id="NFS123"></infNFSe></NFSe>'));
  assert.throws(r('<?xml version="1.0"?><NFSe><infNFSe Id="NFS123"><unclosed>'), { message: 'XML syntax error on line 1: unexpected EOF' });
});

test('limites de tamanho (padrão 5 MiB, explícito, pós-sanitização, inválido)', () => {
  assert.throws(() => preparar(Buffer.alloc(5 * 1024 * 1024 + 1, 0x41), { catalogo: catalogoFiel() }), { message: 'input exceeds maximum size of 5242880 bytes' });
  assert.throws(() => prep('x'.repeat(65), { maxInput: 64 }), { message: 'input exceeds maximum size of 64 bytes' });
  assert.throws(() => prep('<a>&&&&</a>', { maxInput: 16 }), { message: 'sanitized input exceeds maximum size of 16 bytes' });
  for (const v of [0, -1, 32 * 1024 * 1024 + 1]) assert.throws(() => prep('<a/>', { maxInput: v }), { message: `invalid XML max input size ${v} bytes` });
  assert.throws(() => prep('  \n '), { message: 'input XML is empty' });
});

test('raiz e Id: <NFSe/> e Id vazio → "infNFSe Id is empty"; raiz errada', () => {
  assert.throws(() => prep('<NFSe/>'), { message: 'infNFSe Id is empty' });
  assert.throws(() => prep(nota({ id: '   ' })), { message: 'infNFSe Id is empty' });
  assert.throws(() => prep('<enviNFe><x/></enviNFe>'), { message: 'expected element type <NFSe> but have <enviNFe>' });
});

test('QR: base fixa, remove todos os "NFS" do Id e aplica QueryEscape', () => {
  assert.equal(prep(nota({ id: 'NFS+100&amp;test' })).InfNFSe.Qrcode, 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=%2B100%26test');
  assert.equal(prep(nota({ id: 'NFS123NFS 9' })).InfNFSe.Qrcode, 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=123+9');
});

test('descrição: 1297 runas inteiras; 1301 → 1297 + "..."; multilinha preservada', () => {
  assert.equal(prep(nota({ desc: 'A'.repeat(1297) })).ExibicaoDescServ, 'A'.repeat(1297));
  const n = prep(nota({ desc: 'A'.repeat(1301) }));
  assert.equal(n.ExibicaoDescServ, `${'A'.repeat(1297)}...`);
  assert.equal(n.TextoDescServOriginal.length, 1301);
  const multi = Array.from({ length: 16 }, (_, i) => `linha ${i} do serviço`).join('\n');
  assert.equal(prep(nota({ desc: multi })).ExibicaoDescServ, multi);
});

test('complemento: 1997 runas cabem; acima disso, corte + "..." e linha de totais inteira', () => {
  const linha = 'Totais aproximados dos Tributos cfe. Lei nº 12.741/2012: Federais: R$ 0,00; Estaduais: R$ 0,00; Municipais: R$ 0,00;';
  const base = (n) => `Inf. Cont.: ${'B'.repeat(n - 12)}`;
  assert.equal(prep(nota({ compl: 'B'.repeat(1997 - 12) })).ExibicaoCompl, `${base(1997)} | ${linha}`);
  const longo = prep(nota({ compl: 'B'.repeat(2001 - 12) }));
  assert.equal(longo.ExibicaoCompl, `${base(2001).slice(0, 1997)}... | ${linha}`);
  assert.equal(longo.TextoComplOriginal, `${base(2001)} | ${linha}`);
  assert.equal(prep(nota()).ExibicaoCompl, linha);
});

test('linha de totais da Lei 12.741: monetário > percentual > fixa', () => {
  const linha = (t) => montarLinhaTotaisTributos(prep(nota({ totTrib: `<totTrib>${t}</totTrib>` })));
  const cab = 'Totais aproximados dos Tributos cfe. Lei nº 12.741/2012: ';
  assert.equal(linha('<vTotTrib><vTotTribFed>1234567.5</vTotTribFed><vTotTribEst>0</vTotTribEst><vTotTribMun>-3</vTotTribMun></vTotTrib><pTotTrib><pTotTribFed>9</pTotTribFed></pTotTrib>'),
    `${cab}Federais: R$ 1.234.567,50; Estaduais: R$ 0,00; Municipais: R$ -3,00;`);
  assert.equal(linha('<pTotTrib><pTotTribFed>13.45</pTotTribFed><pTotTribEst>0</pTotTribEst><pTotTribMun>0.125</pTotTribMun></pTotTrib>'),
    `${cab}Federais: 13,45%; Estaduais: 0,00%; Municipais: 0,12%;`);
  assert.equal(linha(''), `${cab}Federais: R$ 0,00; Estaduais: R$ 0,00; Municipais: R$ 0,00;`);
});

test('enriquecimento por código IBGE (catálogo do gerador) e Exclusões e Reduções da BC', () => {
  const n = prep(fixture('upstream/TestServicoPreparacaoDanfseVExclusoesReducoesBC.xml'));
  assert.equal(n.InfNFSe.Emit.EnderNac.XMun, 'São Paulo');
  assert.equal(n.InfNFSe.Emit.EnderNac.UF, 'SP');
  const r = prep(fixture('sinteticos/rich.xml'));
  assert.equal(r.VExclusoesReducoesBC, 0 + 308.64 + 100 + 10 + (80.25 + 370.37));
  assert.equal(r.InfNFSe.DPS.InfDPS.Serv.LocPrest.UF, 'RJ');
  const a = prep(fixture('sinteticos/apostrofo.xml')); // the generator's catalog lacks the 47 names with apostrophe
  assert.equal(a.InfNFSe.Emit.EnderNac.XMun, '');
});

test('encoding/xml do Go: último elemento vence, structs repetidos se fundem, número vazio = 0, CDATA, entidades', () => {
  const n = prep(`<NFSe><infNFSe Id="NFS1"><nNFSe>1</nNFSe><nNFSe>2<x>ignorado</x>3</nNFSe>
    <emit><xNome><![CDATA[A <b> & C]]> &#233;&#xE9;</xNome><fone>1</fone></emit><emit><email>e@x</email></emit>
    <valores><vLiq></vLiq><pAliqAplic/></valores><DPS><infDPS><tpAmb> 2 </tpAmb></infDPS></DPS></infNFSe></NFSe>`);
  assert.equal(n.InfNFSe.NNFSe, '23');
  assert.equal(n.InfNFSe.Emit.XNome, 'A <b> &amp; C éé'); // SanitizarAmpersand runs before parsing, also inside CDATA
  assert.equal(n.InfNFSe.Emit.Fone, '1');
  assert.equal(n.InfNFSe.Emit.Email, 'e@x');
  assert.equal(n.InfNFSe.Valores.VLiq, 0);
  assert.equal(n.InfNFSe.Valores.PAliqAplic, 0); // present → non-nil pointer
  assert.equal(n.InfNFSe.DPS.InfDPS.TpAmb, 2);
  assert.throws(() => prep('<NFSe><infNFSe Id="NFS1"><valores><vLiq> </vLiq></valores></infNFSe></NFSe>'), { message: 'strconv.ParseFloat: parsing "": invalid syntax' });
  assert.throws(() => prep('<?xml version="1.0" encoding="ISO-8859-1"?><NFSe/>'), { message: 'xml: encoding "ISO-8859-1" declared but Decoder.CharsetReader is nil' });
  assert.throws(() => prep('<NFSe><infNFSe Id="NFS1"></NFSe>'), { message: 'XML syntax error on line 1: element <infNFSe> closed by </NFSe>' });
  // CRLF → LF and BOM before the root
  const c = prep(`﻿<NFSe><infNFSe Id="NFS1"><DPS><infDPS><serv><cServ><xDescServ>a\r\nb\rc</xDescServ></cServ></serv></infDPS></DPS></infNFSe></NFSe>`);
  assert.equal(c.TextoDescServOriginal, 'a\nb\nc');
});

test('<MarcaDagua> no XML sobrescreve a marca d\'água (campo sem tag no modelo Go)', () => {
  assert.equal(prep('<NFSe><MarcaDagua>RASCUNHO</MarcaDagua><infNFSe Id="NFS1"/></NFSe>').MarcaDagua, 'RASCUNHO');
  assert.equal(prep('<NFSe><infNFSe Id="NFS1"/></NFSe>', { stc: 2 }).MarcaDagua, 'CANCELADA');
});
