// Regressions of the third review wave (server side of the Simples): a month whose notes did not
// all enter the DAS, and the Fator "r" sent truncated (never rounded up to 28,00% below the line).
// Only invented values.
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarDas } from '../../src/simples/das.js';
import { openDb } from '../../src/simples/rtc/db.js';
import { createEngine } from '../../src/simples/rtc/engine.js';
import { calcular } from '../../src/simples/calculo.js';

const das = criarDas(JSON.parse(readFileSync(new URL('../../data/anexos.json', import.meta.url))));
const engine = createEngine(openDb(fileURLToPath(new URL('../../data/calculadora-pro.db', import.meta.url))));
const manual = (id, competencia, valor, atividade) => ({ id, tipo: 'manual', origem: 'Digitado', competencia, valor, atividade, issRetido: false });
const rodar = (notas, empresa) => calcular({ notas, empresa, simularReforma: false }, { das, engine }).meses;

test('DAS parcial: nota sem atividade fica fora e o DAS sai marcado como incompleto', () => {
  const [m] = rodar([manual('m1', '2026-03', '10000.00', 'servicos-iii'), manual('m2', '2026-03', '30000.00', '')], { '2026-03': { rbt12: '600000.00', folha12: '' } });
  assert.equal(m.das.total, '1056.00');
  assert.equal(m.das.receita, '10000.00');
  assert.equal(m.das.incompleto, true);
  assert.deepEqual(m.das.notasNaoCalculadas, ['m2']);
  assert.ok(m.pendencias.some((p) => /atividade da nota m2/.test(p)));
});

test('DAS parcial: atividade do Fator "r" sem folha deixa a nota fora e marca o DAS', () => {
  const [m] = rodar([manual('m1', '2026-03', '10000.00', 'servicos-iii'), manual('m2', '2026-03', '30000.00', 'servicos-fator-r')], { '2026-03': { rbt12: '600000.00', folha12: '' } });
  assert.equal(m.das.incompleto, true);
  assert.deepEqual(m.das.notasNaoCalculadas, ['m2']);
  assert.equal(m.das.receita, '10000.00');
});

test('DAS parcial: mês fora das tabelas (2017) volta sem DAS, não com R$ 0,00', () => {
  const [m] = rodar([manual('m1', '2017-06', '10000.00', 'servicos-iii')], { '2017-06': { rbt12: '600000.00', folha12: '' } });
  assert.equal(m.das, undefined);
  assert.ok(m.pendencias.length > 0);
});

test('DAS parcial: mês só com Fator "r" sem folha volta sem DAS', () => {
  const [m] = rodar([manual('m1', '2026-05', '25000.00', 'servicos-fator-r')], { '2026-05': { rbt12: '300000.00', folha12: '' } });
  assert.equal(m.das, undefined);
  assert.ok(m.pendencias.some((p) => /folha/i.test(p)));
});

test('DAS completo: incompleto false e lista vazia', () => {
  const [m] = rodar([manual('m1', '2026-03', '10000.00', 'servicos-iii')], { '2026-03': { rbt12: '600000.00', folha12: '' } });
  assert.equal(m.das.incompleto, false);
  assert.deepEqual(m.das.notasNaoCalculadas, []);
});

test('Fator "r" truncado: 27,996% vai para o Anexo V e sai como 27.99, nunca 28.00', () => {
  const [m] = rodar([manual('m1', '2026-03', '10000.00', 'servicos-fator-r')], { '2026-03': { rbt12: '1000000.00', folha12: '279960.00' } });
  assert.equal(m.das.linhas[0].anexo, 'V');
  assert.equal(m.das.linhas[0].fatorR, '27.99');
  const [n] = rodar([manual('m1', '2026-03', '10000.00', 'servicos-fator-r')], { '2026-03': { rbt12: '1000000.00', folha12: '280000.00' } });
  assert.equal(n.das.linhas[0].anexo, 'III');
  assert.equal(n.das.linhas[0].fatorR, '28.00');
});
