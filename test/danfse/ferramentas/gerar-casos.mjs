// Builds the DANFSe fixture corpus and its expected results (dev tool, not run by npm test):
//   node test/danfse/ferramentas/gerar-casos.mjs
// 1. writes synthetic XMLs (no real data) to test/fixtures/danfse/extras/ — wrapping, long texts,
//    every stc, with/without canhoto, foreign addresses, missing optional groups, XML features,
//    description tables, rounding ties and a seeded fuzz of the rich sample;
// 2. runs the official generator compiled to WASM (./oraculo.mjs) on every case of the corpus and
//    stores the SHA-256 of each PDF (or the error message) in test/fixtures/danfse/esperado.json.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { carregarOraculo, gerarOraculo } from './oraculo.mjs';

const FIX = new URL('../../fixtures/danfse/', import.meta.url).pathname;
const EXTRAS = join(FIX, 'extras');
const ler = (rel) => readFileSync(join(FIX, rel), 'utf8');
const RICH = ler('sinteticos/rich.xml');
const SEM = ler('oficiais/nfse_valido_sem_IBSCBS.xml');

function sub(xml, de, para) {
  if (typeof de === 'string' ? !xml.includes(de) : !de.test(xml)) throw new Error(`trecho ausente: ${de}`);
  return xml.replace(de, para);
}
const semBloco = (xml, tag) => sub(xml, new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`), '');
const rep = (s, n) => Array.from({ length: n }, () => s).join('');

const extras = {};
const x = (nome, xml) => { extras[nome] = xml; };

// ---- texts and wrapping ----
const palavras = 'serviço técnico especializado de manutenção preventiva e corretiva em equipamentos industriais com reposição de peças'.split(' ');
const frase = (n, sep = ' ') => Array.from({ length: n }, (_, i) => palavras[(i * 7) % palavras.length]).join(sep);
x('desc-quebras-de-linha', sub(sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, `<xDescServ>Linha um do serviço\nLinha dois do serviço\r\nLinha três com CRLF\n\n\nLinha após linhas em branco\n${frase(30)}</xDescServ>`),
  /<xInfComp>[\s\S]*?<\/xInfComp>/, '<xInfComp>Primeira linha da informação\nSegunda linha\nTerceira linha</xInfComp>'));
x('desc-1297-exata', sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, `<xDescServ>${'abcdefghi '.repeat(129)}xyzwvut</xDescServ>`));
x('desc-1298', sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, `<xDescServ>${'abcdefghi '.repeat(129)}xyzwvuts</xDescServ>`));
x('compl-1997-exata', sub(RICH, /<xInfComp>[\s\S]*?<\/xInfComp>/, `<xInfComp>${frase(200).slice(0, 1985)}</xInfComp>`));
x('compl-muito-longo', sub(RICH, /<xInfComp>[\s\S]*?<\/xInfComp>/, `<xInfComp>${frase(600)}</xInfComp>`));
x('desc-e-compl-maximos', sub(sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, `<xDescServ>${frase(400)}</xDescServ>`), /<xInfComp>[\s\S]*?<\/xInfComp>/, `<xInfComp>${frase(600)}</xInfComp>`));
x('palavra-gigante', sub(sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, `<xDescServ>${rep('ABCDEFGHIJ', 60)} fim ${rep('x', 400)}</xDescServ>`),
  '<xNome>FULANO DE TAL DA SILVA</xNome>', `<xNome>${rep('W', 120)}</xNome>`));
x('desc-uma-linha-curta', sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, '<xDescServ>Serviço.</xDescServ>'));
x('desc-vazia', sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, '<xDescServ>   </xDescServ>'));
x('caracteres-especiais', sub(sub(sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/,
  '<xDescServ>Parênteses (a) [b] {c} barra \\ invertida, aspas “curvas” ‘simples’ — travessão – meia-risca … reticências € euro ™ marca • ponto; ' +
  'emoji 😀 👍🏽 👨‍👩‍👧 bandeira 🇧🇷 combinante é à cjk 中文 hangul 한국어 devanagari हिन्दी अक्षर; símbolos &lt;tag&gt; &amp; &quot;x&quot; &apos;y&apos; ¼ ½ ¾ ß ÿ Ÿ œ Œ š Ž ƒ ˆ ˜ ‰ ‹ › −menos tab\tfim</xDescServ>'),
  '<xNome>FULANO DE TAL DA SILVA</xNome>', '<xNome>JOSÉ D’ÁVILA (FILHO) &amp; CIA \\ LTDA ÇÃÕ</xNome>'),
  '<email>fulano@example.com</email>', '<email>ﬁ-ligatura@example.com</email>'));
x('kerning-pares', sub(RICH, /<xDescServ>[\s\S]*?<\/xDescServ>/, `<xDescServ>${rep('AV AW AY Ay Av LT LV LW LY P. P, T. T, T: Ta Te To Tr Tu Tw Ty V. V, Va Ve Vo W. Wa We Wo Y. Ya Ye Yo ff f. r. r, y. y, ', 6)}</xDescServ>`));

// ---- parties and addresses ----
x('documentos-variados', sub(sub(sub(RICH, '<CPF>12345678909</CPF>', '<NIF>NIF-ESTRANGEIRO-0001</NIF>'),
  '<NIF>ABC123456789</NIF>', '<CPF>98765432100</CPF>'), '<CNPJ>11222333000181</CNPJ>', '<CNPJ>12ABC34501DE35</CNPJ>'));
x('enderecos-exterior', sub(sub(RICH, '<endNac><cMun>3304557</cMun><CEP>20040002</CEP></endNac>',
  '<endExt><cPais>PT</cPais><cEndPost>1000-001</cEndPost><xCidade>Lisboa</xCidade><xEstProvReg>Lisboa</xEstProvReg></endExt>'),
  '<endNac><cMun>4106902</cMun><CEP>80010000</CEP></endNac>', '<endExt><cPais>AR</cPais><cEndPost>C1002</cEndPost><xCidade>Buenos Aires</xCidade><xEstProvReg>CABA</xEstProvReg></endExt>'));
x('destinatario-igual-tomador', sub(RICH, '<CNPJ>11222333000181</CNPJ>', '<CPF>12345678909</CPF>'));
x('sem-grupos-opcionais', semBloco(semBloco(semBloco(semBloco(semBloco(semBloco(semBloco(RICH, 'toma'), 'interm'), 'prest'), 'tribMun'), 'tribFed'), 'totTrib'),
  'IBSCBS').replace(/<IBSCBS>[\s\S]*?<\/IBSCBS>/, ''));
x('tomador-sem-endereco', semBloco(RICH, 'end'));
x('intermediario-sem-endnac', sub(RICH, /<endExt><cPais>US[\s\S]*?<\/endExt>/, ''));
x('municipio-nome-longo', sub(sub(RICH, '<cMun>3550308</cMun>', '<cMun>5105507</cMun>'), '<cLocIncid>3304557</cLocIncid>', '<cLocIncid>5105507</cLocIncid>'));
x('municipios-apostrofo-todos', sub(sub(sub(sub(RICH, '<cMun>3550308</cMun>', '<cMun>3545803</cMun>'), '<cMun>3304557</cMun>', '<cMun>2910057</cMun>'),
  '<cMun>4106902</cMun>', '<cMun>4317103</cMun>'), '<cLocIncid>3304557</cLocIncid>', '<cLocIncid>1100015</cLocIncid>'));
x('codigos-ibge-invalidos', sub(sub(sub(RICH, '<cMun>3550308</cMun>', '<cMun> 3550308</cMun>'), '<cMun>3304557</cMun>', '<cMun>+3304557</cMun>'), '<cLocIncid>3304557</cLocIncid>', '<cLocIncid>9999999</cLocIncid>'));
x('telefones-e-ceps', sub(sub(sub(RICH, '<fone>11987654321</fone>', '<fone>+55 (11) 3333-4444 ramal 9</fone>'), '<CEP>01310100</CEP>', '<CEP>1310-100</CEP>'), '<fone>2133334444</fone>', '<fone>123</fone>'));

// ---- description tables and values ----
for (let tp = 1; tp <= 4; tp++) x(`tpbm-${tp}`, sub(RICH, '<tpBM>2</tpBM>', `<tpBM>${tp}</tpBM>`).replace('<vRedBCBM>250.50</vRedBCBM>', tp === 2 ? '<pRedBCBM>12.5</pRedBCBM>' : '<vRedBCBM>250.50</vRedBCBM>'));
for (let tp = 0; tp <= 9; tp++) x(`tpretpiscofins-${tp}`, sub(RICH, '<tpRetPisCofins>1</tpRetPisCofins>', `<tpRetPisCofins>${tp}</tpRetPisCofins>`));
for (const [nome, de, para] of [
  ['regaptribsn-1', '<regApTribSN>2</regApTribSN>', '<regApTribSN>1</regApTribSN>'],
  ['regaptribsn-3', '<regApTribSN>2</regApTribSN>', '<regApTribSN>3</regApTribSN>'],
  ['opsimpnac-1', '<opSimpNac>3</opSimpNac>', '<opSimpNac>1</opSimpNac>'],
  ['opsimpnac-2', '<opSimpNac>3</opSimpNac>', '<opSimpNac>2</opSimpNac>'],
  ['ambger-2-tpamb-1', '<ambGer>1</ambGer>', '<ambGer>2</ambGer>'],
  ['ambger-invalido', '<ambGer>1</ambGer>', '<ambGer> 1</ambGer>'],
  ['competencia-2027', '<dCompet>2026-09-30</dCompet>', '<dCompet>2027-01-01</dCompet>'],
  ['competencia-invalida', '<dCompet>2026-09-30</dCompet>', '<dCompet>2026-02-30</dCompet>'],
  ['datas-com-milissegundos', '<dhProc>2026-09-30T23:59:58-03:00</dhProc>', '<dhProc>2026-09-30T23:59:58.123-03:00</dhProc>'],
  ['datas-invalidas', '<dhEmi>2026-09-30T10:11:12-03:00</dhEmi>', '<dhEmi>30/09/2026 10:11</dhEmi>'],
  ['finnfse-0', '<finNFSe>1</finNFSe>', '<finNFSe>0</finNFSe>'],
  ['finnfse-2', '<finNFSe>1</finNFSe>', '<finNFSe>2</finNFSe>'],
  ['finnfse-9', '<finNFSe>1</finNFSe>', '<finNFSe>9</finNFSe>'],
  ['tpemit-1', '<tpEmit>3</tpEmit>', '<tpEmit>1</tpEmit>'],
  ['tpemit-2', '<tpEmit>3</tpEmit>', '<tpEmit>2</tpEmit>'],
  ['cstat-desconhecido', '<cStat>103</cStat>', '<cStat>999</cStat>'],
  ['tpretissqn-3', '<tpRetISSQN>2</tpRetISSQN>', '<tpRetISSQN>3</tpRetISSQN>'],
  ['tpsusp-2', '<tpSusp>1</tpSusp>', '<tpSusp>2</tpSusp>'],
  ['tpamb-1-producao', '<tpAmb>2</tpAmb>', '<tpAmb>1</tpAmb>'],
]) x(nome, sub(RICH, de, para));
for (let r = 0; r <= 9; r++) x(`regesptrib-${r}`, sub(RICH, '<regEspTrib>6</regEspTrib>', `<regEspTrib>${r}</regEspTrib>`));
for (let i = 1; i <= 5; i++) x(`imunidade-${i}`, sub(sub(RICH, '<tribISSQN>1</tribISSQN>', '<tribISSQN>2</tribISSQN>'), '<tpRetISSQN>2</tpRetISSQN>', `<tpRetISSQN>2</tpRetISSQN><tpImunidade>${i}</tpImunidade>`));
for (const t of [3, 4]) x(`tribissqn-${t}`, sub(RICH, '<tribISSQN>1</tribISSQN>', `<tribISSQN>${t}</tribISSQN>`));
for (const c of [100, 101, 102, 104, 105]) x(`cstat-${c}`, sub(SEM, '<cStat>100</cStat>', `<cStat>${c}</cStat>`));
x('valores-grandes-e-negativos', sub(sub(sub(sub(RICH, '<vServ>12345.67</vServ>', '<vServ>123456789012.345</vServ>'),
  '<vLiq>11111.11</vLiq>', '<vLiq>-1234.5</vLiq>'), '<vRetIRRF>185.19</vRetIRRF>', '<vRetIRRF> 1e3 </vRetIRRF>'), '<vTotTribFed>1500.10</vTotTribFed>', '<vTotTribFed>-5.5</vTotTribFed>'));
x('empates-de-arredondamento', sub(sub(sub(sub(sub(RICH, '<vServ>12345.67</vServ>', '<vServ>0.125</vServ>'), '<vLiq>11111.11</vLiq>', '<vLiq>2.675</vLiq>'),
  '<vBC>12345.67</vBC>', '<vBC>1.005</vBC>'), '<pAliqAplic>2.50</pAliqAplic>', '<pAliqAplic>0.375</pAliqAplic>'), '<vISSQN>308.64</vISSQN>', '<vISSQN>1000000.005</vISSQN>'));
x('percentuais-totais', sub(RICH, /<totTrib>[\s\S]*?<\/totTrib>/, '<totTrib><pTotTrib><pTotTribFed>13.45</pTotTribFed><pTotTribEst>0</pTotTribEst><pTotTribMun>2.005</pTotTribMun></pTotTrib></totTrib>'));
x('sem-totais-tributos', sub(RICH, /<totTrib>[\s\S]*?<\/totTrib>/, '<totTrib><indTotTrib>0</indTotTrib></totTrib>'));
x('municipal-suprimido-com-vbc', sub(semBloco(RICH, 'tribMun'), '<cLocIncid>3304557</cLocIncid>', ''));
x('aliquota-zero-presente', sub(RICH, '<pAliqAplic>2.50</pAliqAplic>', '<pAliqAplic>0</pAliqAplic>'));

// ---- XML features (Go encoding/xml semantics) ----
x('xml-recursos', `﻿<?xml version="1.0" encoding="UTF-8"?>\r\n<!-- comentário -->\r\n${sub(sub(sub(RICH,
  '<xNome>FULANO DE TAL DA SILVA</xNome>', '<xNome><![CDATA[FULANO <CDATA> & CIA]]> &#233;&#xE9; fim</xNome><xNome>ÚLTIMO VENCE</xNome>'),
  '<nNFSe>1234567890123</nNFSe>', '<nNFSe>1</nNFSe><!-- x --><nNFSe>2<extra>ignorado</extra>3</nNFSe>'),
  '<tomaX/>'.length ? '<toma>' : '', '<toma><ignorado a="1"><b/></ignorado>').replace(/\n/g, '\r\n')}`);
x('xml-prefixos-namespace', sub(sub(RICH, '<NFSe versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse">', '<n:NFSe versao="1.01" xmlns:n="http://www.sped.fazenda.gov.br/nfse" xmlns:x="urn:x">'),
  /<\/NFSe>\s*$/, '</n:NFSe>\n').replace('<emit>', '<x:emit>').replace('</emit>', '</x:emit>'));
x('xml-marca-dagua-no-xml', sub(RICH, '<infNFSe Id=', '<MarcaDagua>RASCUNHO</MarcaDagua><infNFSe Id='));
x('xml-ampersands-crus', sub(RICH, '<xNome>FULANO DE TAL DA SILVA</xNome>', '<xNome>A & B &nbsp; C &#; &copy; &#x41;</xNome>'));
x('id-longo-qr', sub(RICH, 'Id="NFS35503082299999999000199000000000012345678901234567"', `Id="NFS${rep('3550308229999999900019900000000001234567890', 7)}"`));
x('id-caracteres-especiais', sub(RICH, 'Id="NFS35503082299999999000199000000000012345678901234567"', 'Id="NFS 35&amp;50/30?8=2+NFSé"'));
x('minimo', '<NFSe><infNFSe Id="NFS1"/></NFSe>');
x('espacos-e-vazios', sub(sub(sub(RICH, '<xNome>FULANO DE TAL DA SILVA</xNome>', '<xNome>   </xNome>'), '<email>fulano@example.com</email>', '<email></email>'), '<IM>987654</IM>', '<IM>\t</IM>'));

// ---- error cases (message comparison) ----
const ERROS = {
  'erro-numero-virgula': sub(RICH, '<vLiq>11111.11</vLiq>', '<vLiq>1,00</vLiq>'),
  'erro-numero-espacos': sub(RICH, '<vLiq>11111.11</vLiq>', '<vLiq> </vLiq>'),
  'erro-inteiro': sub(RICH, '<tpAmb>2</tpAmb>', '<tpAmb>2.0</tpAmb>'),
  'erro-raiz-errada': '<?xml version="1.0"?><enviNFe><x/></enviNFe>',
  'erro-dtd': '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><NFSe><infNFSe Id="NFS1"/></NFSe>',
  'erro-truncado': RICH.slice(0, 3000),
  'erro-iso-8859-1': `<?xml version="1.0" encoding="ISO-8859-1"?>${RICH}`,
  'erro-tag-cruzada': '<NFSe><infNFSe Id="NFS1"><a></b></infNFSe></NFSe>',
  'erro-id-vazio': '<NFSe><infNFSe Id="  "/></NFSe>',
  'erro-so-comentario': '<!-- nada -->',
  'erro-versao-xml': `<?xml version="1.1"?>${RICH}`,
  'erro-caractere-ilegal': sub(RICH, '<xNome>FULANO DE TAL DA SILVA</xNome>', '<xNome>A&#1;B</xNome>'),
  'erro-atributo-sem-aspas': '<NFSe><infNFSe Id=NFS1/></NFSe>',
  'erro-comentario-invalido': '<NFSe><!-- a -- b --><infNFSe Id="NFS1"/></NFSe>',
};
for (const [k, v] of Object.entries(ERROS)) x(k, v);

// ---- seeded fuzz over the rich sample ----
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261128);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const POOL = ['', ' ', 'X', 'texto curto', frase(40), frase(90), '0', '1', '2', '3', '9', '-1', '0.005', '12345678.995', 'Á É Í Ó Ú Ç ã õ', 'a\nb\nc', '(x) \\ y', '“z”', rep('M', 80)];
const FUZZ = [];
for (let i = 0; i < 60; i++) {
  let xml = RICH;
  const n = 1 + Math.floor(rnd() * 6);
  for (let k = 0; k < n; k++) {
    const folhas = [...xml.matchAll(/<([A-Za-z]+)>([^<]*)<\/\1>/g)];
    const f = pick(folhas);
    const op = rnd();
    let novo;
    if (op < 0.3) novo = '';
    else {
      let v = pick(POOL);
      if (/^(v|p)[A-Z]/.test(f[1]) || /^(tp|op|reg|trib|fin|cStat|tpAmb)/.test(f[1])) v = pick(['0', '1', '2', '3', '4', '5', '0.125', '99.995', '1234567.891', '', ' 7 ']);
      novo = `<${f[1]}>${v.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${f[1]}>`;
    }
    xml = xml.slice(0, f.index) + novo + xml.slice(f.index + f[0].length);
  }
  const nome = `fuzz-${String(i).padStart(2, '0')}`;
  x(nome, xml);
  FUZZ.push({ nome, stc: Math.floor(rnd() * 3), canhoto: rnd() < 0.6 });
}

// ---- write fixtures ----
rmSync(EXTRAS, { recursive: true, force: true });
mkdirSync(EXTRAS, { recursive: true });
for (const [nome, xml] of Object.entries(extras)) writeFileSync(join(EXTRAS, `${nome}.xml`), xml);

// ---- corpus ----
const casos = [];
const caso = (nome, xml, stc = 0, canhoto = true) => casos.push({ nome, xml, stc, canhoto });
for (const f of ['nfse_valido_com_IBSCBS', 'nfse_valido_sem_IBSCBS']) {
  for (const stc of [0, 1, 2]) for (const canhoto of [true, false]) caso(`${f}_stc${stc}${canhoto ? '' : '_semcanhoto'}`, `oficiais/${f}.xml`, stc, canhoto);
}
for (const f of readdirSync(join(FIX, 'upstream')).sort()) caso(`upstream_${f.replace('.xml', '')}`, `upstream/${f}`);
for (const f of readdirSync(join(FIX, 'sinteticos')).sort()) {
  const base = f.replace('.xml', '');
  caso(base, `sinteticos/${f}`);
  if (base === 'rich' || base === 'stress') for (const stc of [0, 1, 2]) caso(`${base}_stc${stc}_semcanhoto`, `sinteticos/${f}`, stc, false);
}
for (const nome of Object.keys(extras)) {
  const fz = FUZZ.find((z) => z.nome === nome);
  if (fz) caso(nome, `extras/${nome}.xml`, fz.stc, fz.canhoto);
  else {
    caso(nome, `extras/${nome}.xml`);
    if (['desc-quebras-de-linha', 'desc-e-compl-maximos', 'caracteres-especiais', 'municipio-nome-longo', 'minimo'].includes(nome)) {
      caso(`${nome}_stc2_semcanhoto`, `extras/${nome}.xml`, 2, false);
      caso(`${nome}_stc1`, `extras/${nome}.xml`, 1, true);
    }
  }
}

// The WASM entry point trims the XML before calling the service (cmd/danfse-wasm), which shifts the
// line numbers of syntax errors; error messages are therefore taken from the HTTP service binary
// (go build ./cmd/danfse), whose contract the route /api/danfse reproduces.
async function servicoHttp(bin = process.env.DANFSE_SERVICO_BIN ?? join(FIX, '..', '..', '..', '.work', 'danfse', 'bin', 'danfse-service')) {
  const { spawn } = await import('node:child_process');
  const { createServer } = await import('node:net');
  const porta = await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const proc = spawn(bin, [], { env: { ...process.env, SERVER_PORT: String(porta), LOG_LEVEL: 'error' }, stdio: 'ignore' });
  const base = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/health/ready`)).ok) break; } catch { /* starting */ }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  return {
    async post(xml, { stc, canhoto }) {
      const r = await fetch(`${base}/api/danfse?stc=${stc}&canhoto=${canhoto}`, { method: 'POST', body: xml, headers: { 'content-type': 'application/xml' } });
      const corpo = Buffer.from(await r.arrayBuffer());
      return { status: r.status, corpo };
    },
    fechar: () => proc.kill('SIGTERM'),
  };
}

await carregarOraculo();
const http = await servicoHttp();
const esperado = [];
for (const c of casos) {
  const xml = readFileSync(join(FIX, c.xml));
  const r = gerarOraculo(xml, { stc: c.stc, canhoto: c.canhoto });
  const h = await http.post(xml, c);
  if (r.pdf) {
    // the HTTP service must produce the very same bytes
    if (h.status !== 200 || Buffer.compare(h.corpo, r.pdf) !== 0) throw new Error(`${c.nome}: PDF do serviço HTTP difere do WASM`);
    esperado.push({ ...c, sha256: createHash('sha256').update(r.pdf).digest('hex'), tamanho: r.pdf.length });
    continue;
  }
  if (h.status === 200) throw new Error(`${c.nome}: WASM falhou (${r.erro}) mas o HTTP gerou PDF`);
  esperado.push({ ...c, erro: JSON.parse(h.corpo.toString('utf8')).mensagem, status: h.status });
}
http.fechar();
writeFileSync(join(FIX, 'esperado.json'), `${JSON.stringify({
  _origem: 'ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0 (commit 8d79e6b), Go 1.27.0: PDFs do build WASM, conferidos byte a byte com o serviço HTTP (cmd/danfse); mensagens de erro do serviço HTTP. Gerado por test/danfse/ferramentas/gerar-casos.mjs',
  casos: esperado,
}, null, 1)}\n`);
console.log(`${esperado.length} casos (${esperado.filter((c) => c.erro).length} com erro)`);
process.exit(0);
