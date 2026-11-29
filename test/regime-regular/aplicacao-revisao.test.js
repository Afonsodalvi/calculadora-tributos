// Regime Regular app flow: regressions of the adversarial review (batch D-regular).
// Official values: each base/CBS below was compared with the Java calculadora-rtc-regime-regular
// 1.7.2 (observabilidade/regime-geral) for the same entrada; the port is checked here only.
// The client halves (repeated notes, exclusions, local "today", batches and exact sums) moved with
// the interface to web/: web/src/lib/regras/notas.test.ts, lotes.test.ts and web/src/lib/datas.test.ts.
// Here: what the server gives the screen for those rules, and the calculation of what it keeps.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { subir } from '../lib/servidor.js';
import { parseNfseXml, parseNfeXml } from '../../src/notas/xml-nf.js';
import { Dec } from '../../src/core/decimal.js';

const s = await subir();
after(() => s.fechar());
const fx = (f) => readFileSync(new URL(`../fixtures/notas/oficiais/${f}`, import.meta.url), 'utf8');
async function lerNota(texto, nome = 'nota.xml') {
  const r = await s.chamar('/api/notas', { method: 'POST', headers: { 'x-filename': nome }, body: Buffer.from(texto) });
  assert.equal(r.status, 200, r.texto);
  return r.json.nota;
}
const preparar = async (notas) => {
  const r = await s.chamar('/api/regime-regular/preparar', { method: 'POST', body: { notas } });
  assert.equal(r.status, 200, r.texto);
  return r.json.operacoes;
};
const calcular = async (operacoes, aliquotas = null) => {
  const r = await s.chamar('/api/regime-regular/calcular', { method: 'POST', body: { operacoes, aliquotas } });
  assert.equal(r.status, 200, r.texto);
  return r.json;
};
const totIBSCBS = (res) => res.resposta?.total?.tribCalc?.IBSCBSTot;
const ALIQ_2027 = { cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' };

/** NF-e from the official sample with custom items (dated, keyed). */
function nfe({ data = '2026-09-01', chave = 'NFe21260911111111000111558890000000051003360290', itens }) {
  const base = fx('nfe_valido.xml');
  const ini = base.indexOf('<det nItem="1">');
  const fim = base.indexOf('</det>') + '</det>'.length;
  const icms0 = '<ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>0.00</vBC><pICMS>7.00</pICMS><vICMS>0.00</vICMS></ICMS00></ICMS>';
  const dets = itens.map((it, i) => `<det nItem="${i + 1}"><prod><cProd>${i + 1}</cProd><cEAN>SEM GTIN</cEAN><xProd>ITEM</xProd><NCM>${it.ncm ?? '76071120'}</NCM><CFOP>6101</CFOP><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>${it.vProd}</vUnCom><vProd>${it.vProd}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib><qTrib>1.0000</qTrib><vUnTrib>${it.vProd}</vUnTrib><indTot>1</indTot></prod><imposto>${it.icms ?? icms0}${it.extra ?? ''}${it.is ?? ''}<IBSCBS><CST>${it.cst ?? '000'}</CST><cClassTrib>${it.cClassTrib ?? '000001'}</cClassTrib></IBSCBS></imposto></det>`).join('');
  return (base.slice(0, ini) + dets + base.slice(fim))
    .replace(/<dhEmi>[^<]*<\/dhEmi>/, `<dhEmi>${data}T10:00:00-03:00</dhEmi>`)
    .replace(/<dhSaiEnt>[^<]*<\/dhSaiEnt>/, `<dhSaiEnt>${data}T10:00:00-03:00</dhSaiEnt>`)
    .replace(/Id="NFe[0-9]+"/, `Id="${chave}"`);
}

test('F1: a mesma nota em dois arquivos tem a mesma identidade, e calculada uma vez conta uma vez só', async () => {
  const xml = fx('nfse_valido_com_IBSCBS.xml');
  const n1 = await lerNota(xml, 'nota-228.xml');
  const n2 = await lerNota(xml, 'nota-228-copia.xml');
  // what the screen uses to count it once (web/src/lib/regras/notas.test.ts): same id and key, any file name
  assert.deepEqual([n2.id, n2.chave, n2.numero], [n1.id, n1.chave, n1.numero]);
  assert.match(n1.chave, /^\d{50}$/);
  assert.equal(n2.arquivo, 'nota-228-copia.xml');
  const lote = { novas: [{ nota: n1 }] }; // the copy left out by the screen
  const r = await calcular(await preparar(lote.novas.map((x) => x.nota)));
  assert.equal(r.resumo[0].notas, 1);
  assert.equal(r.resumo[0].vBC, '950.00');
  assert.equal(r.resumo[0].total, '9.50');
});

test('F2: nota substituída e nota de outro CNPJ: o servidor dá à tela o que ela precisa para tirá-las, e calcula só as que ficam', async () => {
  const base = fx('nfse_valido_com_IBSCBS.xml');
  const CH228 = '41137002211111111000111000000000022826054848833960';
  const CH229 = '41137002211111111000111000000000022926054848833961';
  const CH300 = '41137002299999999000199000000000030026054848833962';
  const x229 = base.replaceAll(CH228, CH229).replace('<nNFSe>228</nNFSe>', '<nNFSe>229</nNFSe>')
    .replace('<dCompet>2026-04-29</dCompet>', `<dCompet>2026-04-29</dCompet><subst><chSubstda>${CH228}</chSubstda><cMotivo>99</cMotivo><xMotivo>teste</xMotivo></subst>`);
  const x300 = base.replaceAll(CH228, CH300).replace('<nNFSe>228</nNFSe>', '<nNFSe>300</nNFSe>').replaceAll('<CNPJ>11111111000111</CNPJ>', '<CNPJ>99999999000199</CNPJ>');
  const notas = [await lerNota(base, '228.xml'), await lerNota(x229, '229.xml'), await lerNota(x300, '300.xml')];
  // the fields the screen's exclusion rules read (marcarExclusoes, web/src/lib/regras/notas.test.ts)
  assert.deepEqual(notas.map((n) => [n.chave, n.substitui ?? null, n.prestador?.doc, n.ignorar ?? null]), [
    [CH228, null, '11111111000111', null], [CH229, CH228, '11111111000111', null], [CH300, null, '99999999000199', null],
  ]);
  const ops = await preparar(notas);
  assert.equal(ops.length, 3);
  // the screen leaves out 228 (replaced by 229) and 300 (other CNPJ): only 229 is calculated
  const r = await calcular(ops.filter((_, i) => i === 1));
  assert.deepEqual([r.resumo[0].notas, r.resumo[0].vBC, r.resumo[0].total], [1, '950.00', '9.50']);
});

test('F3: DIFAL (vICMSUFDest, vFCPUFDest) e ICMS monofásico (vICMSMono) saem da base, como na fórmula oficial', async () => {
  const icms70 = '<ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>1000.00</vBC><pICMS>7.00</pICMS><vICMS>70.00</vICMS></ICMS00></ICMS>';
  const difal = '<ICMSUFDest><vBCUFDest>1000.00</vBCUFDest><vBCFCPUFDest>1000.00</vBCFCPUFDest><pFCPUFDest>2.0000</pFCPUFDest><pICMSUFDest>18.0000</pICMSUFDest><pICMSInter>7.00</pICMSInter><pICMSInterPart>100.0000</pICMSInterPart><vFCPUFDest>20.00</vFCPUFDest><vICMSUFDest>110.00</vICMSUFDest><vICMSUFRemet>0.00</vICMSUFRemet></ICMSUFDest>';
  const mono = '<ICMS><ICMS15><orig>0</orig><CST>15</CST><qBCMono>100.0000</qBCMono><adRemICMS>1.0000</adRemICMS><vICMSMono>100.00</vICMSMono><qBCMonoReten>10.0000</qBCMonoReten><adRemICMSReten>1.0000</adRemICMSReten><vICMSMonoReten>10.00</vICMSMonoReten></ICMS15></ICMS>';
  const it = parseNfeXml(nfe({ itens: [{ vProd: '1000.00', icms: mono, ncm: '27101259' }] })).itens[0].rtc;
  assert.equal(it.vICMSMono, '100.00'); // not vICMSMonoReten

  const casos = [['difal', { vProd: '1000.00', icms: icms70, extra: difal }, '800.00', '7.20'], ['mono', { vProd: '1000.00', icms: mono, ncm: '27101259' }, '900.00', '8.10']];
  for (const [nome, item, vBC, vCBS] of casos) {
    const [op] = await preparar([await lerNota(nfe({ itens: [item] }), `${nome}.xml`)]);
    const t = totIBSCBS((await calcular([op])).resultados[0]);
    assert.deepEqual([t.vBCIBSCBS, t.gCBS.vCBS], [vBC, vCBS], nome); // Java: 800.00/7.20 and 900.00/8.10
  }
});

const grupoIS = '<IS><CSTIS>000</CSTIS><cClassTribIS>000001</cClassTribIS><vBCIS>100000.00</vBCIS><pIS>10.0000</pIS><pISEspec>0.0000</pISEspec><uTrib>UN</uTrib><qTrib>1.0000</qTrib><vIS>10000.00</vIS></IS>';
const notaIS = () => nfe({ data: '2027-03-10', chave: 'NFe21270311111111000111558890000000051003360291', itens: [{ vProd: '100000.00', ncm: '87032100', is: grupoIS }, { vProd: '1000.00' }] });

test('F4: item com Imposto Seletivo tem a base do IBS/CBS = base do IS + IS (não fica zerada)', async () => {
  const [op] = await preparar([await lerNota(notaIS(), 'is.xml')]);
  const r = await calcular([op], { ...ALIQ_2027, impostoSeletivo: { adValorem: '10' } });
  const res = r.resultados[0];
  assert.equal(res.entrada.itens[0].gComponentesBC, undefined); // legacy rule of the official engine
  const g = res.resposta.objetos[0].tribCalc.IBSCBS.gIBSCBS;
  assert.equal(g.vBC, '110000.00'); // Java: 110000.00
  assert.equal(g.gCBS.vCBS, '9680.00'); // Java: 9680.00
  assert.equal(totIBSCBS(res).gCBS.vCBS, '9768.00');
  assert.equal(r.resumo[0].vIS, '10000.00');
});

test('F5: a partir de 2027 a alíquota do IS vem do item (destacada na nota ou editada)', async () => {
  const [op] = await preparar([await lerNota(notaIS(), 'is.xml')]);
  assert.deepEqual(op.itens[0].aliquotasIS, { adValorem: '10.0000' }); // zero ad rem is dropped
  // the aliquotas the UI sends (no IS key): the item's rate is used
  const r = await calcular([op], ALIQ_2027);
  assert.deepEqual(r.resultados[0].resposta.objetos.map((o) => o.estadoItem), ['CALCULO_SIMULADO', 'CALCULO_SIMULADO']);
  assert.equal(r.resumo[0].vIS, '10000.00');
  assert.equal(r.resumo[0].itensNaoCalculados, 0);
  // edited per item
  op.itens[0].aliquotasIS = { adValorem: '5' };
  assert.equal((await calcular([op], ALIQ_2027)).resumo[0].vIS, '5000.00');
  // a rate sent for the whole request still wins
  assert.equal((await calcular([op], { ...ALIQ_2027, impostoSeletivo: { adValorem: '20' } })).resumo[0].vIS, '20000.00');
});

test('F6: o resumo do mês conta notas e itens que ficaram fora do total', async () => {
  const [op] = await preparar([await lerNota(nfe({ itens: [{ vProd: '1000.00' }, { vProd: '500.00', cst: '999', cClassTrib: '999999' }] }), 'f6.xml')]);
  const r = await calcular([op, { ...op, notaId: 'b', data: '' }, { ...op, notaId: 'c', data: '2025-05-01' }]);
  const set = r.resumo.find((m) => m.mes === '2026-09');
  assert.deepEqual([set.notas, set.vBC, set.total, set.itensNaoCalculados, set.notasNaoCalculadas], [1, '1000.00', '10.00', 1, 0]);
  assert.deepEqual(r.resumo.find((m) => m.mes === '2025-05'), { mes: '2025-05', notas: 0, vBC: '0', vCBS: '0', vIBSUF: '0', vIBSMun: '0', vIBS: '0', vIS: '0', total: '0', notasNaoCalculadas: 1, itensNaoCalculados: 0 });
  assert.equal(r.naoCalculadasSemMes, 1);
});

test('F7: NFS-e sem o grupo IBS/CBS: local do IBS = município do tomador, antes do local do ISS', async () => {
  const x = fx('nfse_valido_sem_IBSCBS.xml');
  const a = x.indexOf('<toma>'), b = x.indexOf('</toma>');
  const y = x.slice(0, a) + x.slice(a, b).replace(/<cMun>\d+<\/cMun>/, '<cMun>3550308</cMun>') + x.slice(b);
  const [op] = await preparar([await lerNota(y, 'f7.xml')]);
  assert.equal(op.municipio, 3550308);
  assert.match(op.origem.municipio, /^município do tomador/);
  // DANFSe (PDF): the customer's município printed on it comes before the place of supply
  const [pdf] = await preparar([{ id: 'p1', tipo: 'NFS-e', numero: '1', dataEmissao: '2026-05-06', tomador: { municipio: 'São Paulo / SP' }, servico: { localPrestacao: 'Londrina / PR' }, valores: { vServ: '100.00' } }]);
  assert.equal(pdf.municipio, 3550308);
  assert.match(pdf.origem.municipio, /tomador impresso no DANFSe/);
});

test('DOS-3: NFS-e com milhares de "<DPS " sem fechamento é lida em tempo linear', () => {
  const xml = `<NFSe><infNFSe Id="NFS1">${'<DPS '.repeat(60000)}<infDPS><dCompet>2026-04-29</dCompet></infDPS></infNFSe></NFSe>`;
  const t0 = performance.now();
  parseNfseXml(xml);
  assert.ok(performance.now() - t0 < 1000, `${performance.now() - t0} ms`); // regex version: ~13.6 s
  // same cut as the regex: the result group outside the DPS is still read
  assert.equal(parseNfseXml(fx('nfse_valido_com_IBSCBS.xml')).rtc.cLocalidadeIncid, '4113700');
});

test('DOS-9: nome do município (DANFSe) não renormaliza a tabela oficial a cada nota', async () => {
  const notas = Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, tipo: 'NFS-e', numero: String(i), servico: { localPrestacao: 'Porto Alegre' } }));
  await preparar(notas.slice(0, 1)); // index built once
  const t0 = performance.now();
  const ops = await preparar(notas);
  assert.ok(performance.now() - t0 < 1000, `${performance.now() - t0} ms`); // before: ~1.8 s
  assert.equal(ops[499].municipio, 4314902);
});

test('F9: formato inválido nas rotas da aplicação → 400 com {erro}', async () => {
  const post = (path, body) => s.chamar(path, { method: 'POST', body });
  for (const [path, body] of [
    ['/api/regime-regular/preparar', { notas: [null] }],
    ['/api/regime-regular/preparar', { notas: [{ tipo: 'NF-e', itens: 'x' }] }],
    ['/api/regime-regular/preparar', { notas: [{ tipo: 'NF-e', itens: [null] }] }],
    ['/api/regime-regular/preparar', [1]],
    ['/api/regime-regular/calcular', { operacoes: [null] }],
    ['/api/regime-regular/calcular', { operacoes: [{ notaId: 'x', data: '2026-05-01', municipio: 4113700 }] }],
    ['/api/regime-regular/calcular', { operacoes: [{ notaId: 'x', data: '2026-05-01', municipio: 4113700, itens: [] }] }],
    ['/api/regime-regular/calcular', { operacoes: [{ notaId: 'x', data: '2026-05-01', municipio: 4113700, itens: [7] }] }],
  ]) {
    const r = await post(path, body);
    assert.equal(r.status, 400, `${path} ${JSON.stringify(body)}: ${r.texto}`);
    assert.equal(typeof r.json.erro, 'string');
  }
});

test('SEC-3: limite de itens e de JSON por requisição, e o servidor atende outros pedidos entre as operações', async () => {
  const item = { numero: 1, nbs: '122011200', cst: '200', cClassTrib: '200028', baseCalculo: '1200.00' };
  const op = (i, n = 1) => ({ notaId: `m${i}`, tipo: 'Digitado', tpDoc: 91, data: '2027-03-10', municipio: 4314902, itens: Array.from({ length: n }, (_, k) => ({ ...item, numero: k + 1 })) });
  const muitos = await s.chamar('/api/regime-regular/calcular', { method: 'POST', body: { operacoes: Array.from({ length: 6 }, (_, i) => op(i, 900)), aliquotas: ALIQ_2027 } });
  assert.equal(muitos.status, 400);
  assert.match(muitos.json.erro, /5000 itens/);
  const longa = await s.chamar('/api/regime-regular/calcular', { method: 'POST', body: { operacoes: [op(0, 991)], aliquotas: ALIQ_2027 } });
  assert.equal(longa.status, 400);
  assert.match(longa.json.erro, /990 itens/);
  const grande = await s.chamar('/api/regime-regular/calcular', { method: 'POST', body: { operacoes: [{ ...op(0), lixo: 'x'.repeat(2.2 * 1024 * 1024) }], aliquotas: ALIQ_2027 } });
  assert.equal(grande.status, 413);

  // 500 operations x 10 items: the event loop (shared with this test) is free between operations.
  // Before: one ~1.4 s block for the whole request; now the longest gap is one operation (+ the JSON).
  const corpo = JSON.stringify({ operacoes: Array.from({ length: 500 }, (_, i) => op(i, 10)), aliquotas: ALIQ_2027 });
  let ultimo = performance.now(), maiorPausa = 0, saudeDurante = null;
  const relogio = setInterval(() => { const t = performance.now(); maiorPausa = Math.max(maiorPausa, t - ultimo); ultimo = t; }, 5);
  try {
    const calculo = s.chamar('/api/regime-regular/calcular', { method: 'POST', body: corpo, headers: { 'content-type': 'application/json' } });
    await new Promise((r) => setTimeout(r, 50));
    const saude = s.chamar('/api/saude').then((r) => { saudeDurante ??= r.status; });
    const r = await calculo;
    saudeDurante ??= 'depois do cálculo';
    await saude;
    assert.equal(r.status, 200);
    assert.equal(r.json.resumo[0].notas, 500);
  } finally { clearInterval(relogio); }
  assert.equal(saudeDurante, 200);
  assert.ok(maiorPausa < 400, `event loop parado por ${Math.round(maiorPausa)} ms`);
});

/** Month summaries of several /calcular answers added up exactly (decimal text, never Number). */
function somarResumos(respostas) {
  const meses = new Map();
  for (const m of respostas.flatMap((r) => r.resumo)) {
    const t = meses.get(m.mes);
    if (!t) { meses.set(m.mes, { ...m }); continue; }
    for (const [k, v] of Object.entries(m)) {
      if (k === 'mes') continue;
      t[k] = typeof v === 'number' ? t[k] + v : Dec.of(t[k]).add(Dec.of(v)).toString();
    }
  }
  return [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

test('Regressão (SEC-3): mais de 5000 itens calculados em lotes dão os mesmos totais que um a um', async () => {
  const item = { numero: 1, nbs: '122011200', cst: '200', cClassTrib: '200028', baseCalculo: '1200.00' };
  const op = (i, n) => ({ notaId: `l${i}`, tipo: 'Digitado', tpDoc: 91, data: i % 2 ? '2027-04-10' : '2027-03-10', municipio: 4314902, itens: Array.from({ length: n }, (_, k) => ({ ...item, numero: k + 1 })) });
  const operacoes = Array.from({ length: 7 }, (_, i) => op(i, 900)); // 6300 items: one request is refused (400)
  const tudo = await s.chamar('/api/regime-regular/calcular', { method: 'POST', body: { operacoes, aliquotas: ALIQ_2027 } });
  assert.equal(tudo.status, 400);
  assert.match(tudo.json.erro, /5000 itens/);
  // the screen's batches (web/src/lib/regras/lotes.test.ts) are [5, 2] here
  const respostas = [];
  for (const p of [operacoes.slice(0, 5), operacoes.slice(5)]) respostas.push(await calcular(p, ALIQ_2027));
  assert.equal(respostas.flatMap((r) => r.resultados).length, 7);
  const junto = somarResumos(respostas);
  assert.deepEqual(junto.map((m) => [m.mes, m.notas]), [['2027-03', 4], ['2027-04', 3]]);
  // same totals as one operation per request
  const umAUm = somarResumos(await Promise.all(operacoes.map((o) => calcular([o], ALIQ_2027))));
  assert.deepEqual(junto, umAUm);
  assert.ok(Dec.of(junto[0].total).cmp(Dec.ZERO) > 0, 'the months have tax');
  assert.ok(respostas.every((r) => r.naoCalculadasSemMes === 0));
});
