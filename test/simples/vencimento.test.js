// DAS due date (Resolução CGSN nº 140/2018, art. 40, caput and § 3º; LC 123/2006, art. 21, III):
// day 20 of the month after the competência; with no bank business that day, the next business day.
// Expected dates marked "Agenda Tributária" are the ones the Receita Federal published for the DAS
// (ADE Corat nº 1/2023 for 02/2023 and ADE Codac nº 12/2019 for 06/2019); the others follow from the
// calendar documented in src/simples/vencimento.js (weekends, national holidays by law, Carnival,
// Good Friday and Corpus Christi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vencimentoDas, semExpedienteBancario, pascoa } from '../../src/simples/vencimento.js';
import { calcular } from '../../src/simples/calculo.js';

const dia = (iso) => new Date(`${iso}T00:00:00Z`);
const somarDias = (iso, n) => new Date(dia(iso).getTime() + n * 86400000).toISOString().slice(0, 10);

test('Páscoa (cômputo gregoriano) em anos conhecidos', () => {
  const casos = { 2008: '2008-03-23', 2018: '2018-04-01', 2019: '2019-04-21', 2023: '2023-04-09', 2024: '2024-03-31', 2025: '2025-04-20',
    2026: '2026-04-05', 2027: '2027-03-28', 2030: '2030-04-21', 2038: '2038-04-25', 2285: '2285-03-22' };
  for (const [ano, esperado] of Object.entries(casos)) assert.equal(new Date(pascoa(Number(ano))).toISOString().slice(0, 10), esperado, ano);
});

test('vencimentos confirmados pela Agenda Tributária da Receita', () => {
  // 20 e 21/02/2023: segunda e terça de Carnaval; a Quarta-feira de Cinzas (expediente a partir das 12h) é dia útil
  assert.deepEqual(vencimentoDas('2023-01'), {
    data: '2023-02-22', ajustado: true,
    motivo: 'Os dias 20/02/2023 (segunda-feira de Carnaval) e 21/02/2023 (terça-feira de Carnaval) não têm expediente bancário. O vencimento passa para o dia útil seguinte, 22/02/2023 (Resolução CGSN nº 140/2018, art. 40, § 3º).',
  });
  // 20/06/2019: Corpus Christi
  assert.deepEqual(vencimentoDas('2019-05'), {
    data: '2019-06-21', ajustado: true,
    motivo: 'O dia 20/06/2019 (Corpus Christi) não tem expediente bancário. O vencimento passa para o dia útil seguinte, 21/06/2019 (Resolução CGSN nº 140/2018, art. 40, § 3º).',
  });
});

test('feriado nacional de 20/11 (Lei 14.759/2023) só a partir de 2024', () => {
  assert.deepEqual(vencimentoDas('2023-10'), { data: '2023-11-20', ajustado: false, motivo: null }, '20/11/2023, segunda-feira: ainda não era feriado nacional');
  assert.equal(vencimentoDas('2024-10').data, '2024-11-21', '20/11/2024, quarta-feira');
  const v = vencimentoDas('2026-10'); // 20/11/2026 sexta-feira + fim de semana
  assert.equal(v.data, '2026-11-23');
  assert.equal(v.motivo, 'Os dias 20/11/2026 (feriado nacional de Zumbi e da Consciência Negra), 21/11/2026 (sábado) e 22/11/2026 (domingo) não têm expediente bancário. O vencimento passa para o dia útil seguinte, 23/11/2026 (Resolução CGSN nº 140/2018, art. 40, § 3º).');
});

test('fim de semana, feriados encadeados e virada de ano', () => {
  const casos = [
    ['2018-01', '2018-02-20', false], // terça-feira
    ['2018-04', '2018-05-21', true], // 20/05/2018 domingo
    ['2020-05', '2020-06-22', true], // sábado
    ['2021-08', '2021-09-20', false],
    ['2022-10', '2022-11-21', true], // domingo
    ['2025-03', '2025-04-22', true], // 20/04/2025 domingo de Páscoa + 21/04 Tiradentes
    ['2025-12', '2026-01-20', false], // competência de dezembro vence em janeiro do ano seguinte
    ['2026-05', '2026-06-22', true],
    ['2026-08', '2026-09-21', true], // domingo
    ['2026-11', '2026-12-21', true], // domingo
    ['2027-02', '2027-03-22', true], // 20/03/2027 sábado (exemplo da revisão de produto)
    ['2027-05', '2027-06-21', true],
    ['2027-09', '2027-10-20', false],
    ['2028-08', '2028-09-20', false],
    ['2030-03', '2030-04-22', true], // 20/04/2030 sábado, 21/04 domingo (Páscoa e Tiradentes)
    ['2033-12', '2034-01-20', false],
  ];
  for (const [competencia, data, ajustado] of casos) {
    const v = vencimentoDas(competencia);
    assert.equal(v.data, data, competencia);
    assert.equal(v.ajustado, ajustado, competencia);
    assert.equal(v.motivo === null, !ajustado, competencia);
  }
});

test('invariantes de 2018 a 2040: dia 20 ou o primeiro dia com expediente bancário depois dele', () => {
  let ajustados = 0;
  for (let ano = 2018; ano <= 2040; ano++) {
    for (let mes = 1; mes <= 12; mes++) {
      const competencia = `${ano}-${String(mes).padStart(2, '0')}`;
      const v = vencimentoDas(competencia);
      const proximo = mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, '0')}`;
      const dia20 = `${proximo}-20`;
      assert.ok(v.data >= dia20, competencia);
      assert.equal(semExpedienteBancario(v.data), null, `${competencia}: ${v.data} precisa ser dia útil`);
      for (let d = dia20; d < v.data; d = somarDias(d, 1)) assert.ok(semExpedienteBancario(d), `${competencia}: ${d} foi pulado sem motivo`);
      assert.ok((dia(v.data) - dia(dia20)) / 86400000 <= 4, competencia);
      assert.equal(v.ajustado, v.data !== dia20, competencia);
      if (v.ajustado) { ajustados++; assert.match(v.motivo, /^(O dia|Os dias) \d{2}\/\d{2}\/\d{4} \(.+\) não t[eê]m expediente bancário\. O vencimento passa para o dia útil seguinte, \d{2}\/\d{2}\/\d{4} \(Resolução CGSN nº 140\/2018, art\. 40, § 3º\)\.$/); }
    }
  }
  assert.ok(ajustados > 60 && ajustados < 140, `${ajustados} ajustes em 23 anos`);
});

test('calendário: feriados fixos, móveis e dias úteis', () => {
  assert.equal(semExpedienteBancario('2026-04-21'), 'feriado nacional de Tiradentes');
  assert.equal(semExpedienteBancario('2026-10-12'), 'feriado nacional de Nossa Senhora Aparecida');
  assert.equal(semExpedienteBancario('2026-11-02'), 'feriado nacional de Finados');
  assert.equal(semExpedienteBancario('2026-02-16'), 'segunda-feira de Carnaval');
  assert.equal(semExpedienteBancario('2026-02-17'), 'terça-feira de Carnaval');
  assert.equal(semExpedienteBancario('2026-02-18'), null, 'Quarta-feira de Cinzas tem expediente bancário (a partir das 12h)');
  assert.equal(semExpedienteBancario('2026-04-03'), 'Sexta-feira da Paixão');
  assert.equal(semExpedienteBancario('2026-06-04'), 'Corpus Christi');
  assert.equal(semExpedienteBancario('2026-11-28'), 'sábado');
  assert.equal(semExpedienteBancario('2026-11-20'), 'feriado nacional de Zumbi e da Consciência Negra');
  assert.equal(semExpedienteBancario('2023-11-20'), null);
  assert.equal(semExpedienteBancario('2026-11-24'), null);
});

test('competência ou data inválida', () => {
  for (const c of ['2026-13', '2026-1', '26-01', '', null, undefined, '2026-01-01']) assert.throws(() => vencimentoDas(c), RangeError, String(c));
  for (const d of ['2026-02-30', '2026-2-1', 'x']) assert.throws(() => semExpedienteBancario(d), RangeError, d);
});

test('/api/simples/calcular: todo mês traz o vencimento, mesmo com pendência', () => {
  const engine = { naoAssistido: () => assert.fail('não deve chamar o motor sem RBT12') };
  const das = { calcularReceita: () => assert.fail('não deve calcular sem RBT12') };
  const r = calcular({ notas: [{ id: 'a', tipo: 'manual', competencia: '2027-02', valor: '100.00', atividade: 'comercio' }], simularReforma: false }, { das, engine });
  assert.equal(r.meses.length, 1);
  assert.match(r.meses[0].pendencias[0], /RBT12/);
  assert.deepEqual(r.meses[0].vencimento, vencimentoDas('2027-02'));
  assert.equal(r.meses[0].vencimento.data, '2027-03-22');
});
