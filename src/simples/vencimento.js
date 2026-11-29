// Due date (vencimento) of the DAS of the Simples Nacional.
//
// Rule — Resolução CGSN nº 140/2018 (text consolidated up to Res. CGSN nº 191/2026), art. 40:
//   caput: "Os tributos devidos, apurados na forma prevista nesta Resolução, deverão ser pagos até o dia 20
//          (vinte) do mês subsequente àquele em que houver sido auferida a receita bruta. (Lei Complementar
//          nº 123, de 2006, art. 21, inciso III)"
//   § 3º:  "Quando não houver expediente bancário no prazo estabelecido no caput, os tributos deverão ser
//          pagos até o dia útil imediatamente posterior. (Lei Complementar nº 123, de 2006, art. 21, inciso III)"
// (LC 123/2006, art. 21, III leaves the deadline to the Comitê Gestor: "enquanto não regulamentado pelo Comitê
// Gestor, até o último dia útil da primeira quinzena do mês subseqüente àquele a que se referir".)
//
// Calendar used (days WITHOUT bank business, nationwide):
//   - Saturdays and Sundays;
//   - national holidays by federal law: 1º/1, 21/4, 1º/5, 7/9, 2/11, 15/11 and 25/12 (Lei 662/1949, art. 1º,
//     wording of Lei 10.607/2002); 12/10 (Lei 6.802/1980); 20/11 from 2024 on (Lei 14.759, of 21/12/2023);
//   - the movable bank holidays of the national banking calendar: Monday and Tuesday of Carnival, Good Friday
//     (Sexta-feira da Paixão) and Corpus Christi, from the date of Easter (Gregorian computus).
//     The Receita Federal's own Agenda Tributária confirms this calendar for the DAS: competência 01/2023 was due
//     on 22/02/2023 (20 and 21/02/2023 were Carnival; Ash Wednesday, when banks open at noon, is a business
//     day) and competência 05/2019 on 21/06/2019 (20/06/2019 was Corpus Christi).
// Limits (not modelled): state and municipal holidays (where banks are closed locally the deadline also moves,
// but only there); extraordinary extensions decided by the CGSN (e.g. Res. CGSN 179/2025, competência 04/2025
// moved to 28/05/2025) and the calamity extensions of art. 40-A; the MEI (SIMEI) and the DAE, which follow
// other rules.

const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const FIXOS = {
  '01-01': 'feriado nacional da Confraternização Universal',
  '04-21': 'feriado nacional de Tiradentes',
  '05-01': 'feriado nacional do Dia do Trabalho',
  '09-07': 'feriado nacional da Independência',
  '10-12': 'feriado nacional de Nossa Senhora Aparecida',
  '11-02': 'feriado nacional de Finados',
  '11-15': 'feriado nacional da Proclamação da República',
  '12-25': 'feriado nacional de Natal',
};
const CONSCIENCIA_NEGRA_DESDE = 2024;
const FUNDAMENTO = 'Resolução CGSN nº 140/2018, art. 40, § 3º';
const COMPETENCIA = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DIA_MS = 86400000;

const iso = (t) => new Date(t).toISOString().slice(0, 10);
const br = (t) => { const [a, m, d] = iso(t).split('-'); return `${d}/${m}/${a}`; };

/** Easter Sunday of a Gregorian year (anonymous Gregorian algorithm, Meeus/Jones/Butcher), as a UTC timestamp. */
export function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(ano, mes - 1, dia);
}

const moveis = new Map();
/** Movable bank holidays of a year: Map<'YYYY-MM-DD', description>. */
function feriadosMoveis(ano) {
  if (!moveis.has(ano)) {
    const p = pascoa(ano);
    moveis.set(ano, new Map([
      [iso(p - 48 * DIA_MS), 'segunda-feira de Carnaval'],
      [iso(p - 47 * DIA_MS), 'terça-feira de Carnaval'],
      [iso(p - 2 * DIA_MS), 'Sexta-feira da Paixão'],
      [iso(p + 60 * DIA_MS), 'Corpus Christi'],
    ]));
  }
  return moveis.get(ano);
}

/** Why a day has no bank business ('sábado', 'feriado nacional de Tiradentes'...), or null on a business day. */
export function semExpedienteBancario(dataIso) {
  const t = Date.parse(`${dataIso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso) || Number.isNaN(t) || iso(t) !== dataIso) throw new RangeError(`Data inválida: ${dataIso}`);
  const semana = new Date(t).getUTCDay();
  if (semana === 0 || semana === 6) return DIAS_SEMANA[semana];
  const ano = Number(dataIso.slice(0, 4));
  const mmdd = dataIso.slice(5);
  if (FIXOS[mmdd]) return FIXOS[mmdd];
  if (mmdd === '11-20' && ano >= CONSCIENCIA_NEGRA_DESDE) return 'feriado nacional de Zumbi e da Consciência Negra';
  return feriadosMoveis(ano).get(dataIso) ?? null;
}

const juntar = (partes) => (partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`);

/**
 * Due date of the DAS of a competência ('YYYY-MM'): day 20 of the next month, moved to the next day with bank
 * business when needed. Returns { data: 'YYYY-MM-DD', ajustado: boolean, motivo: string|null }.
 */
export function vencimentoDas(competencia) {
  const m = COMPETENCIA.exec(String(competencia ?? ''));
  if (!m) throw new RangeError(`Competência inválida: ${competencia} (use AAAA-MM).`);
  let t = Date.UTC(Number(m[1]), Number(m[2]), 20); // month index m[2] = the NEXT month (0-based)
  const pulados = [];
  for (let motivo = semExpedienteBancario(iso(t)); motivo; motivo = semExpedienteBancario(iso(t))) {
    pulados.push({ data: br(t), motivo });
    t += DIA_MS;
  }
  if (!pulados.length) return { data: iso(t), ajustado: false, motivo: null };
  const dias = juntar(pulados.map((p) => `${p.data} (${p.motivo})`));
  const sujeito = pulados.length === 1 ? `O dia ${dias} não tem` : `Os dias ${dias} não têm`;
  return {
    data: iso(t),
    ajustado: true,
    motivo: `${sujeito} expediente bancário. O vencimento passa para o dia útil seguinte, ${br(t)} (${FUNDAMENTO}).`,
  };
}
