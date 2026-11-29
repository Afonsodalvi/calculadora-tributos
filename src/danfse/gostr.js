// Go string/number semantics needed to reproduce the official DANFSe generator (Go 1.27) exactly:
// strings.TrimSpace, %.Nf (exact, round-half-even), strconv.ParseFloat/ParseInt/Atoi/Quote,
// strings.ToUpper/ToLower, url.QueryEscape and byte-indexed slicing of UTF-8 strings.
// Strings are JS strings whose code points are the Go runes; an invalid UTF-8 byte produced by
// byte slicing becomes U+FFFD (as Go's range loop decodes it).
import { readFileSync } from 'node:fs';

const U = JSON.parse(readFileSync(new URL('../../data/danfse/unicode-go.json', import.meta.url), 'utf8'));
const ESPACOS = new Set(U.space);
const MAIUSCULA = new Map(Object.entries(U.upper).map(([k, v]) => [Number(k), v]));
const MINUSCULA = new Map(Object.entries(U.lower).map(([k, v]) => [Number(k), v]));

/** Error raised with the exact message of the Go code (err.Error()). */
export class ErroGo extends Error {
  constructor(message, { status = 400 } = {}) {
    super(message);
    this.name = 'ErroGo';
    this.status = status;
  }
}

export const isGoSpace = (cp) => ESPACOS.has(cp);

/** strings.TrimSpace */
export function trimSpace(s) {
  let ini = 0;
  let fim = s.length;
  while (ini < fim) {
    const cp = s.codePointAt(ini);
    if (!ESPACOS.has(cp)) break;
    ini += cp > 0xffff ? 2 : 1;
  }
  while (fim > ini) {
    let cp = s.charCodeAt(fim - 1);
    let w = 1;
    if (cp >= 0xdc00 && cp <= 0xdfff && fim - 2 >= ini) { cp = s.codePointAt(fim - 2); w = 2; }
    if (!ESPACOS.has(cp)) break;
    fim -= w;
  }
  return s.slice(ini, fim);
}

/** strings.TrimRight(s, cutset) for an ASCII cutset. */
export function trimRight(s, cutset) {
  let fim = s.length;
  while (fim > 0 && cutset.includes(s[fim - 1])) fim--;
  return s.slice(0, fim);
}

/** strings.ToUpper / ToLower (per-rune unicode.ToUpper / ToLower of Go 1.27). */
export function toUpper(s) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    out += MAIUSCULA.has(cp) ? String.fromCodePoint(MAIUSCULA.get(cp)) : ch;
  }
  return out;
}
export function toLower(s) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    out += MINUSCULA.has(cp) ? String.fromCodePoint(MINUSCULA.get(cp)) : ch;
  }
  return out;
}

/** Number of runes (code points). */
export const runeCount = (s) => {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
    }
    n++;
  }
  return n;
};

/** string([]rune(s)[:n]) */
export function runePrefix(s, n) {
  if (n <= 0) return '';
  let i = 0;
  let k = 0;
  while (i < s.length && k < n) {
    const c = s.charCodeAt(i);
    i += c >= 0xd800 && c <= 0xdbff && i + 1 < s.length ? 2 : 1;
    k++;
  }
  return s.slice(0, i);
}

export const utf8Len = (s) => Buffer.byteLength(s, 'utf8');

/** Go-style UTF-8 decoding: each byte of an invalid sequence becomes U+FFFD. */
export function decodeGo(buf) {
  let out = '';
  let i = 0;
  const n = buf.length;
  while (i < n) {
    const b = buf[i];
    if (b < 0x80) { out += String.fromCharCode(b); i++; continue; }
    let need = 0; let min = 0; let cp = 0;
    if (b >= 0xc2 && b <= 0xdf) { need = 1; cp = b & 0x1f; min = 0x80; } else if (b >= 0xe0 && b <= 0xef) { need = 2; cp = b & 0x0f; min = 0x800; } else if (b >= 0xf0 && b <= 0xf4) { need = 3; cp = b & 0x07; min = 0x10000; } else { out += '\ufffd'; i++; continue; }
    let ok = true;
    for (let k = 1; k <= need; k++) {
      const c = buf[i + k];
      if (c === undefined || (c & 0xc0) !== 0x80) { ok = false; break; }
      cp = (cp << 6) | (c & 0x3f);
    }
    if (!ok || cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) { out += '\ufffd'; i++; continue; }
    out += String.fromCodePoint(cp);
    i += need + 1;
  }
  return out;
}

/** s[a:b] over the UTF-8 bytes of s (Go string slicing). */
export function byteSlice(s, a, b) {
  const buf = Buffer.from(s, 'utf8');
  return decodeGo(buf.subarray(a, b === undefined ? buf.length : b));
}

/** Byte at index i of the UTF-8 encoding of s. */
export const byteAt = (s, i) => Buffer.from(s, 'utf8')[i];

// ---- exact decimal formatting (fmt %.Nf: correctly rounded, ties to even) ----
const DV = new DataView(new ArrayBuffer(8));

/** fmt.Sprintf("%.<d>f", x) */
export function fixed(x, d) {
  if (Number.isNaN(x)) return 'NaN';
  if (x === Infinity) return '+Inf';
  if (x === -Infinity) return '-Inf';
  const neg = x < 0 || Object.is(x, -0);
  DV.setFloat64(0, Math.abs(x));
  const hi = DV.getUint32(0);
  const lo = DV.getUint32(4);
  const expBits = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let e;
  if (expBits === 0) e = -1074;
  else { mant |= 1n << 52n; e = expBits - 1075; }
  let num = mant * 10n ** BigInt(d);
  let den = 1n;
  if (e >= 0) num <<= BigInt(e);
  else den <<= BigInt(-e);
  let q = num / den;
  const r2 = 2n * (num - q * den);
  if (r2 > den || (r2 === den && (q & 1n) === 1n)) q += 1n;
  const s = q.toString().padStart(d + 1, '0');
  const corpo = d > 0 ? `${s.slice(0, s.length - d)}.${s.slice(s.length - d)}` : s;
  return (neg ? '-' : '') + corpo;
}

/** folio content.formatNum: integers without decimals, else %.6f without trailing zeros. */
export function formatNum(v) {
  if (!Number.isFinite(v)) return '0';
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return Object.is(v, -0) ? '0' : String(v);
  let s = fixed(v, 6);
  s = s.replace(/0+$/, '');
  s = s.replace(/\.+$/, '');
  return s;
}

/** folio core.formatReal (PdfNumber reals in dictionaries). */
export function formatReal(v) {
  if (!Number.isFinite(v)) return '0.0';
  if (v === Math.trunc(v) && Math.abs(v) < 1e15) return fixed(v, 1);
  const s = fixed(v, 6);
  let i = s.length - 1;
  while (i > 0 && s[i] === '0') i--;
  if (s[i] === '.') i++;
  return s.slice(0, i + 1);
}

// ---- strconv ----
const PRINT = /^[\p{L}\p{M}\p{N}\p{P}\p{S} ]$/u;

/** strconv.Quote */
export function quote(s) {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === '"' || ch === '\\') { out += `\\${ch}`; continue; }
    if (cp < 0x80 ? cp >= 0x20 && cp < 0x7f : PRINT.test(ch)) { out += ch; continue; }
    const esc = { 7: '\\a', 8: '\\b', 12: '\\f', 10: '\\n', 13: '\\r', 9: '\\t', 11: '\\v' }[cp];
    if (esc) out += esc;
    else if (cp < 0x20 || cp === 0x7f) out += `\\x${cp.toString(16).padStart(2, '0')}`;
    else if (cp < 0x10000) out += `\\u${cp.toString(16).padStart(4, '0')}`;
    else out += `\\U${cp.toString(16).padStart(8, '0')}`;
  }
  return `${out}"`;
}

const erroNum = (fn, s, motivo) => new ErroGo(`strconv.${fn}: parsing ${quote(s)}: ${motivo}`);

/** strconv.ParseFloat(s, 64) */
export function parseFloat64(s) {
  const esp = /^([+-]?)(inf|infinity)$/i.exec(s);
  if (esp) return esp[1] === '-' ? -Infinity : Infinity;
  if (/^nan$/i.test(s)) return NaN;
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) {
    const v = Number(s);
    if (!Number.isFinite(v)) throw erroNum('ParseFloat', s, 'value out of range');
    return v;
  }
  const hex = /^([+-]?)0[xX]([0-9a-fA-F]*)(?:\.([0-9a-fA-F]*))?[pP]([+-]?\d+)$/.exec(s);
  if (hex && (hex[2] + (hex[3] ?? '')).length > 0) {
    const frac = hex[3] ?? '';
    const mant = BigInt(`0x${hex[2] + frac || '0'}`);
    const v = Number(mant) * 2 ** (Number(hex[4]) - 4 * frac.length);
    if (!Number.isFinite(v)) throw erroNum('ParseFloat', s, 'value out of range');
    return hex[1] === '-' ? -v : v;
  }
  throw erroNum('ParseFloat', s, 'invalid syntax');
}

/** strconv.ParseInt(s, 10, 64) */
export function parseInt64(s) {
  if (!/^[+-]?\d+$/.test(s)) throw erroNum('ParseInt', s, 'invalid syntax');
  const v = BigInt(s);
  if (v > 9223372036854775807n || v < -9223372036854775808n) throw erroNum('ParseInt', s, 'value out of range');
  return Number(v);
}

/** strconv.Atoi; returns null on error (callers only log). */
export function atoi(s) {
  if (!/^[+-]?\d+$/.test(s)) return null;
  const v = BigInt(s);
  if (v > 9223372036854775807n || v < -9223372036854775808n) return null;
  return Number(v);
}

/** url.QueryEscape */
export function queryEscape(s) {
  let out = '';
  for (const b of Buffer.from(s, 'utf8')) {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9\-_.~]/.test(c)) out += c;
    else if (c === ' ') out += '+';
    else out += `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}
