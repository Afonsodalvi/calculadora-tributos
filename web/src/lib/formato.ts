// pt-BR formatting for the screens: money, percentages, months, dates, fiscal codes, plurals.
// Money and percentages are formatted from the exact decimal text (lib/decimal.ts), so a value of
// any size prints exactly; invalid input prints "—".
import { ehDecimal, formatarDecimal } from './decimal';

const NBSP = ' ';

/** "1234.5" → "R$ 1.234,50" (non-breaking space, like Intl pt-BR); empty/invalid → "—". */
export function brl(v: string | number | null | undefined): string {
  if (v == null || v === '' || !ehDecimal(v)) return '—';
  const t = formatarDecimal(v, 2, 2);
  return t.startsWith('-') ? `-R$${NBSP}${t.slice(1)}` : `R$${NBSP}${t}`;
}

/** Number without currency: "1234.5" → "1.234,50" (casas fixed). */
export function numeroBR(v: string | number | null | undefined, casas = 2): string {
  if (v == null || v === '' || !ehDecimal(v)) return '—';
  return formatarDecimal(v, casas, casas);
}

/** "16.666666" → "16,6667%" (max places, at least min). Port of comum.js pctBR (exact). */
export function pctBR(v: string | number | null | undefined, max = 4, min = 2): string {
  if (v == null || v === '' || !ehDecimal(v)) return '—';
  return `${formatarDecimal(v, Math.min(min, max), max)}%`;
}

/** Integer count in pt-BR ("1.234"). */
export const inteiroBR = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });

/** "1 nota", "2 notas" (count formatted in pt-BR). */
export const plural = (n: number, um: string, varios: string): string => `${inteiroBR(n)} ${n === 1 ? um : varios}`;

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] as const;

/** "AAAA-MM" with a real month. */
export const mesValido = (c: string | null | undefined): c is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(c ?? '');

const nomeMes = (c: string): string => MESES[Number(c.slice(5, 7)) - 1] ?? '';

/** "2027-02" → "fevereiro de 2027" (invalid → the text itself). */
export const mesLongo = (c: string | null | undefined): string => (mesValido(c) ? `${nomeMes(c)} de ${c.slice(0, 4)}` : String(c ?? ''));

/** "2027-02" → "fev/2027". */
export const mesCurto = (c: string | null | undefined): string => (mesValido(c) ? `${nomeMes(c).slice(0, 3)}/${c.slice(0, 4)}` : String(c ?? ''));

/** "2027-02" → "02/2027" (as printed on payment guides). */
export const mesNumerico = (c: string | null | undefined): string => (mesValido(c) ? `${c.slice(5, 7)}/${c.slice(0, 4)}` : String(c ?? ''));

/** First letter upper case ("fevereiro de 2027" → "Fevereiro de 2027"). */
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "2027-02-15…" → "15/02/2027"; empty → "—". */
export const dataBR = (d: string | null | undefined): string => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : (d ?? '—'));

/** ISO timestamp → "14:32" in local time. */
export function horaBR(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** ISO timestamp → "28/11/2026" on the local calendar: a company created at 22:00 in Brazil is
 *  not "tomorrow", as cutting the UTC text (dataBR) would say. A plain date ("2026-11-28") is kept. */
export function dataLocalBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return dataBR(iso);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** ISO timestamp → "28/11/2026 às 14:32" (local time). */
export function dataHoraBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} às ${horaBR(d)}`;
}

/** LC 116 service code "010101" → "01.01.01". */
export const codigoServico = (c: string | null | undefined): string => (c && c.length === 6 ? `${c.slice(0, 2)}.${c.slice(2, 4)}.${c.slice(4)}` : (c ?? ''));
/** NBS "101011100" → "1.0101.11.00". */
export const nbsFmt = (n: string | null | undefined): string => (n && n.length === 9 ? `${n[0]}.${n.slice(1, 5)}.${n.slice(5, 7)}.${n.slice(7)}` : (n ?? ''));
/** NCM "10063021" → "1006.30.21". */
export const ncmFmt = (n: string | null | undefined): string => (n && n.length === 8 ? `${n.slice(0, 4)}.${n.slice(4, 6)}.${n.slice(6)}` : (n ?? ''));

/** Text without accents, lower case: for searches ("Educação" → "educacao"). */
export const semAcento = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Every search term appears in the text (accent and case insensitive). */
export function contemTermos(texto: string, busca: string): boolean {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const alvo = semAcento(texto);
  return termos.every((t) => alvo.includes(t));
}

/** Numeric-aware pt-BR comparison ("2" < "10"). */
export const compararTexto = (a: unknown, b: unknown): number => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
