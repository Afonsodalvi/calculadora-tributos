// Dates in LOCAL time. toISOString() is UTC: late in the evening in Brazil it is already
// tomorrow, so "today" is always built from the local calendar (public/js/regular.js `hoje`).
import { mesValido } from './formato';

const dois = (n: number): string => String(n).padStart(2, '0');
const iso = (d: Date): string => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;

/** Today's LOCAL date, "AAAA-MM-DD". */
export const hoje = (): string => iso(new Date());

/** Current LOCAL month, "AAAA-MM". */
export const mesAtual = (): string => hoje().slice(0, 7);

/** "2027-01" + n months ("2027-01", -1 → "2026-12"). */
export function somarMeses(c: string, n: number): string {
  const d = new Date(Number(c.slice(0, 4)), Number(c.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}`;
}

/** Months from `inicio` to `fim` inclusive ("2026-11", "2027-01" → 3 months). */
export function mesesEntre(inicio: string, fim: string): string[] {
  const out: string[] = [];
  for (let m = inicio; m <= fim && out.length < 1200; m = somarMeses(m, 1)) out.push(m);
  return out;
}

/** "AAAA-MM-DD…" → "AAAA-MM", or null. */
export const competenciaDe = (data: string | null | undefined): string | null => {
  const c = (data ?? '').slice(0, 7);
  return mesValido(c) ? c : null;
};

/**
 * Months that make up the RBT12 of a competência (LC 123 art. 18 §1): until 2026 the 12 months
 * before it (m−12 to m−1); from 2027 the 12 months before the previous month (m−13 to m−2).
 */
export function janelaRbt12(competencia: string): { inicio: string; fim: string } {
  const reforma = competencia >= '2027-01';
  return { inicio: somarMeses(competencia, reforma ? -13 : -12), fim: somarMeses(competencia, reforma ? -2 : -1) };
}

/** Easter Sunday (Gregorian computus, Meeus/Jones/Butcher). */
function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

const somarDias = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Days without banking hours nationwide in `ano` ("AAAA-MM-DD"): national holidays (Lei 662/1949,
 * Lei 6.802/1980, Lei 14.759/2023) plus Carnaval, Sexta-feira Santa and Corpus Christi, when
 * banks close. State and municipal holidays are not included.
 */
export function diasSemExpedienteBancario(ano: number): Set<string> {
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  if (ano >= 2024) fixos.push('11-20');
  const p = pascoa(ano);
  const moveis = [somarDias(p, -48), somarDias(p, -47), somarDias(p, -2), somarDias(p, 60)].map(iso);
  return new Set([...fixos.map((d) => `${ano}-${d}`), ...moveis]);
}

/** Business day for payments: not Saturday, Sunday or a national banking holiday. */
export function ehDiaUtil(dataIso: string): boolean {
  const d = new Date(Number(dataIso.slice(0, 4)), Number(dataIso.slice(5, 7)) - 1, Number(dataIso.slice(8, 10)));
  const dia = d.getDay();
  return dia !== 0 && dia !== 6 && !diasSemExpedienteBancario(d.getFullYear()).has(dataIso);
}

/**
 * Due date of the DAS of a competência: day 20 of the following month (LC 123 art. 21 III); when
 * there is no banking on that day it moves to the next business day (Res. CGSN 140/2018 art. 40).
 * `ajustado` says it moved, so the screen can say why the date is not the 20th.
 */
export function vencimentoDas(competencia: string): { data: string; ajustado: boolean; original: string } {
  const prox = somarMeses(competencia, 1);
  const original = `${prox}-20`;
  let d = new Date(Number(prox.slice(0, 4)), Number(prox.slice(5, 7)) - 1, 20);
  while (!ehDiaUtil(iso(d))) d = somarDias(d, 1);
  return { data: iso(d), ajustado: iso(d) !== original, original };
}
