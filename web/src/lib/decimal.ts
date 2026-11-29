// Exact decimal text. Money never goes through floating point: values travel as text
// ("10000.50"), are added with BigInt (like Java's BigDecimal) and formatted by string rules.
// `Number` is only allowed to compare magnitudes for display (bar widths) — see tests.

/** Parsed decimal: value = n × 10^-escala. */
export interface DecimalLido {
  n: bigint;
  escala: number;
}

const PADRAO_DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/**
 * "12.30", "-0.5", "1E+2", 9.5 → { n, escala }; throws "Valor decimal inválido" otherwise.
 * `vazioEhZero` keeps the old somarDecimais rule ("" and "." count as 0).
 */
export function lerDecimal(t: string | number | bigint, vazioEhZero = false): DecimalLido {
  const m = PADRAO_DECIMAL.exec(String(t));
  if (!m || (!vazioEhZero && !m[2] && !m[3])) throw new Error(`Valor decimal inválido: ${String(t)}`);
  const sinal = m[1] ?? '';
  const int = m[2] ?? '';
  const frac = m[3] ?? '';
  const exp = m[4] ?? '0';
  let escala = frac.length - Number(exp);
  let n = BigInt((sinal === '-' ? '-' : '') + (int + frac || '0'));
  if (escala < 0) {
    n *= 10n ** BigInt(-escala);
    escala = 0;
  }
  return { n, escala };
}

/** True for text the server accepts as a decimal ("1", "10.5", "-0.75"). */
export function ehDecimal(t: unknown): boolean {
  if (typeof t !== 'string' && typeof t !== 'number') return false;
  try {
    lerDecimal(t);
    return true;
  } catch {
    return false;
  }
}

function escrever({ n, escala }: DecimalLido): string {
  const abs = (n < 0n ? -n : n).toString().padStart(escala + 1, '0');
  return (n < 0n ? '-' : '') + (escala ? `${abs.slice(0, -escala)}.${abs.slice(-escala)}` : abs);
}

const alinhar = (x: DecimalLido, escala: number): bigint => x.n * 10n ** BigInt(escala - x.escala);

/**
 * Exact sum of two decimal strings ("12.30" + "0.005" = "12.305"), like BigDecimal.add
 * (scale = the larger scale). Port of public/js/regular.js somarDecimais.
 */
export function somarDecimais(a: string | number, b: string | number): string {
  const x = lerDecimal(a, true);
  const y = lerDecimal(b, true);
  const escala = Math.max(x.escala, y.escala);
  return escrever({ n: alinhar(x, escala) + alinhar(y, escala), escala });
}

/** Exact sum of a list (empty → "0.00"). */
export function somarLista(valores: (string | number | null | undefined)[], escalaMinima = 2): string {
  let total = `0.${'0'.repeat(escalaMinima)}`;
  for (const v of valores) if (v != null && v !== '') total = somarDecimais(total, v);
  return total;
}

/** -1, 0 or 1 (exact). */
export function compararDecimais(a: string | number, b: string | number): -1 | 0 | 1 {
  const x = lerDecimal(a);
  const y = lerDecimal(b);
  const escala = Math.max(x.escala, y.escala);
  const d = alinhar(x, escala) - alinhar(y, escala);
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

/** Rounds half away from zero to `casas` places (exact). */
export function arredondar(v: string | number, casas: number): string {
  const x = lerDecimal(v);
  if (x.escala <= casas) return escrever({ n: alinhar(x, casas), escala: casas });
  const fator = 10n ** BigInt(x.escala - casas);
  const abs = x.n < 0n ? -x.n : x.n;
  let q = abs / fator;
  if ((abs % fator) * 2n >= fator) q += 1n;
  return escrever({ n: x.n < 0n ? -q : q, escala: casas });
}

/**
 * "10.000,50", "10000.50", "R$ 1.234,5" → "10000.50" (exact text, never a float), or null when it
 * is not a non-negative number with up to `casas` decimal places. With a comma, dots are thousand
 * separators and the comma is the decimal mark; without a comma, a dot is the decimal mark.
 * With casas = 2 the result always has two places; otherwise the typed places are kept.
 * Exact port of public/js/comum.js parseValor.
 */
export function parseValor(t: unknown, casas = 2): string | null {
  const s = String(t ?? '').trim().replace(/[R$%\s]/g, '');
  if (!s) return null;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  if (!new RegExp(`^\\d+(\\.\\d{1,${casas}})?$`).test(norm)) return null;
  const [i = '0', f = ''] = norm.split('.');
  return casas === 2 ? `${BigInt(i)}.${f.padEnd(2, '0')}` : `${BigInt(i)}${f ? `.${f}` : ''}`;
}

/**
 * Decimal → pt-BR text with thousand dots and a decimal comma ("10000.5" → "10.000,50"), rounded
 * half away from zero to `max` places and padded to `min` places. Exact for any size.
 */
export function formatarDecimal(v: string | number, min = 2, max = min): string {
  const x = lerDecimal(v);
  let texto = x.escala > max ? arredondar(v, max) : escrever(x);
  const negativo = texto.startsWith('-');
  if (negativo) texto = texto.slice(1);
  let [int = '0', frac = ''] = texto.split('.');
  frac = frac.replace(/0+$/, '');
  if (frac.length < min) frac = frac.padEnd(min, '0');
  int = int.replace(/^0+(?=\d)/, '');
  const grupos = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const zero = /^0*$/.test(int + frac);
  return `${negativo && !zero ? '-' : ''}${grupos}${frac ? `,${frac}` : ''}`;
}

/** Decimal → Number, only for proportions on screen (bar widths, sort order). */
export const paraNumero = (v: string | number | null | undefined): number => (v == null || v === '' ? 0 : Number(v));
