// Standard-14 Helvetica / Helvetica-Bold as used by folio v0.10.1 (github.com/carlos7ags/folio,
// Apache-2.0; metrics derived from the Adobe Core14 AFM files): text width with AFM kerning between
// grapheme clusters (font/metrics.go MeasureString, PrefixFit), WinAnsi encoding (font/standard.go)
// and folio's UAX #29 grapheme segmentation (unicode/grapheme/grapheme.go), with the Go 1.27
// unicode tables (data/danfse/unicode-go.json).
import { readFileSync } from 'node:fs';

const dados = (f) => JSON.parse(readFileSync(new URL(`../../data/danfse/${f}`, import.meta.url), 'utf8'));
const M = dados('helvetica.json');
const U = dados('unicode-go.json');

const emRanges = (tab) => (cp) => {
  for (const [lo, hi, stride] of tab) {
    if (cp < lo) return false;
    if (cp <= hi) return (cp - lo) % stride === 0;
  }
  return false;
};
const isMn = emRanges(U.Mn);
const isMc = emRanges(U.Mc);
const isMe = emRanges(U.Me);
const isCc = emRanges(U.Cc);
const isCf = emRanges(U.Cf);

// ---- grapheme (folio unicode/grapheme) ----
const P = {
  Other: 0, CR: 1, LF: 2, Control: 3, Extend: 4, ZWJ: 5, RI: 6, Prepend: 7, SpacingMark: 8,
  L: 9, V: 10, T: 11, LV: 12, LVT: 13, EP: 14,
};

function isExtendedPictographic(r) {
  return r === 0x00a9 || r === 0x00ae || r === 0x203c || r === 0x2049
    || (r >= 0x2122 && r <= 0x2139) || (r >= 0x2194 && r <= 0x2199) || (r >= 0x21a9 && r <= 0x21aa)
    || (r >= 0x231a && r <= 0x231b) || r === 0x2328 || (r >= 0x23e9 && r <= 0x23f3) || (r >= 0x23f8 && r <= 0x23fa)
    || r === 0x24c2 || (r >= 0x25aa && r <= 0x25ab) || r === 0x25b6 || r === 0x25c0 || (r >= 0x25fb && r <= 0x25fe)
    || (r >= 0x2600 && r <= 0x27bf)
    || r === 0x2b05 || r === 0x2b06 || r === 0x2b07 || r === 0x2b1b || r === 0x2b1c || r === 0x2b50 || r === 0x2b55
    || r === 0x3030 || r === 0x303d || r === 0x3297 || r === 0x3299
    || (r >= 0x1f000 && r <= 0x1f02f) || (r >= 0x1f0a0 && r <= 0x1f0ff) || (r >= 0x1f100 && r <= 0x1f64f)
    || (r >= 0x1f680 && r <= 0x1f6ff) || (r >= 0x1f700 && r <= 0x1f77f) || (r >= 0x1f780 && r <= 0x1f7ff)
    || (r >= 0x1f800 && r <= 0x1f8ff) || (r >= 0x1f900 && r <= 0x1f9ff) || (r >= 0x1fa00 && r <= 0x1faff);
}

function isPrepend(r) {
  return (r >= 0x0600 && r <= 0x0605) || r === 0x06dd || r === 0x070f || r === 0x0890 || r === 0x0891 || r === 0x08e2
    || r === 0x0d4e || r === 0x110bd || r === 0x110cd || (r >= 0x111c2 && r <= 0x111c3) || r === 0x1193f || r === 0x11941
    || r === 0x11a3a || (r >= 0x11a84 && r <= 0x11a89) || r === 0x11d46;
}

export function propriedade(r) {
  if (r === 0x0d) return P.CR;
  if (r === 0x0a) return P.LF;
  if (r === 0x200d) return P.ZWJ;
  if (r >= 0x1f1e6 && r <= 0x1f1ff) return P.RI;
  if (r >= 0x1100 && r <= 0x11ff) return r <= 0x115f ? P.L : r <= 0x11a7 ? P.V : P.T;
  if (r >= 0xa960 && r <= 0xa97f) return P.L;
  if (r >= 0xd7b0 && r <= 0xd7ff) return r <= 0xd7c6 ? P.V : P.T;
  if (r >= 0xac00 && r <= 0xd7a3) return (r - 0xac00) % 28 === 0 ? P.LV : P.LVT;
  if (isExtendedPictographic(r)) return P.EP;
  if (isPrepend(r)) return P.Prepend;
  if (isMc(r)) return P.SpacingMark;
  if (isMn(r) || isMe(r)) return P.Extend;
  if (r === 0x2028 || r === 0x2029) return P.Control;
  if (isCc(r) || isCf(r)) return P.Control;
  return P.Other;
}

function quebraEntre(prev, curr, oddRI, zwjAfterPict) {
  if (prev === P.CR && curr === P.LF) return false;
  if (prev === P.Control || prev === P.CR || prev === P.LF) return true;
  if (curr === P.Control || curr === P.CR || curr === P.LF) return true;
  if (prev === P.L && (curr === P.L || curr === P.V || curr === P.LV || curr === P.LVT)) return false;
  if ((prev === P.LV || prev === P.V) && (curr === P.V || curr === P.T)) return false;
  if ((prev === P.LVT || prev === P.T) && curr === P.T) return false;
  if (curr === P.Extend || curr === P.ZWJ) return false;
  if (curr === P.SpacingMark) return false;
  if (prev === P.Prepend) return false;
  if (zwjAfterPict && curr === P.EP) return false;
  if (prev === P.RI && curr === P.RI && oddRI) return false;
  return true;
}

/**
 * Grapheme clusters of s (folio grapheme.AppendBreaks), lazily: yields { cps, len } where cps are the
 * cluster's code points and len its length in UTF-16 units.
 */
export function* iterarClusters(s) {
  let atual = null;
  let prevProp = P.Other;
  let havePrev = false;
  let riParity = false;
  let pictActive = false;
  let pictRun = false;
  for (const ch of s) {
    const r = ch.codePointAt(0);
    const curr = propriedade(r);
    if (havePrev) {
      if (quebraEntre(prevProp, curr, riParity, pictActive)) {
        yield atual;
        atual = { cps: [r], len: ch.length };
        pictRun = curr === P.EP;
      } else {
        atual.cps.push(r);
        atual.len += ch.length;
        if (curr !== P.Extend && curr !== P.ZWJ) pictRun = curr === P.EP;
      }
    } else {
      atual = { cps: [r], len: ch.length };
      pictRun = curr === P.EP;
    }
    if (curr === P.RI) riParity = prevProp === P.RI && havePrev ? !riParity : true;
    else riParity = false;
    pictActive = curr === P.ZWJ && pictRun;
    prevProp = curr;
    havePrev = true;
  }
  if (atual) yield atual;
}

export const clusters = (s) => [...iterarClusters(s)];

// Printable ASCII only: every character is its own cluster (GB999), no spacing marks.
const ASCII_IMPRIMIVEL = /^[\x20-\x7e]*$/;

class FonteStandard {
  constructor(nome) {
    const f = M[nome];
    this.nome = nome;
    this.padrao = f.default;
    this.larguras = new Map(Object.entries(f.widths).map(([k, v]) => [Number(k), v]));
    this.kerning = new Map(Object.entries(f.kern).map(([k, v]) => {
      const [a, b] = k.split(',').map(Number);
      return [a * 0x110000 + b, v];
    }));
    this.ascentUnidades = M.ascent;
  }

  largura(r) {
    const w = this.larguras.get(r);
    return w === undefined ? this.padrao : w;
  }

  kern(a, b) { return this.kerning.get(a * 0x110000 + b) ?? 0; }

  ascent(size) { return this.ascentUnidades / 1000 * size; }

  /** Standard.MeasureString */
  medir(texto, size) {
    let total = 0;
    if (ASCII_IMPRIMIVEL.test(texto)) {
      for (let i = 0; i < texto.length; i++) {
        const c = texto.charCodeAt(i);
        if (i > 0) total += this.kern(texto.charCodeAt(i - 1), c);
        total += this.largura(c);
      }
      return total / 1000 * size;
    }
    let prevTail = 0;
    let havePrev = false;
    for (const c of iterarClusters(texto)) {
      const base = c.cps[0];
      if (havePrev) total += this.kern(prevTail, base);
      total += this.largura(base);
      let tail = base;
      for (let k = 1; k < c.cps.length; k++) {
        if (propriedade(c.cps[k]) === P.SpacingMark) {
          total += this.largura(c.cps[k]);
          tail = c.cps[k];
        }
      }
      prevTail = tail;
      havePrev = true;
    }
    return total / 1000 * size;
  }

  /**
   * Standard.PrefixFit: longest prefix (in whole runes, cluster-aware) whose width fits maxWidth.
   * Returns the prefix length in UTF-16 units of `texto` (Go returns bytes; callers only slice).
   */
  prefixo(texto, size, maxWidth) {
    let total = 0;
    let prevTail = 0;
    let havePrev = false;
    let pos = 0;
    let fim = 0;
    let runeLen = 0;
    for (const c of iterarClusters(texto)) {
      const base = c.cps[0];
      if (havePrev) total += this.kern(prevTail, base);
      total += this.largura(base);
      pos += base > 0xffff ? 2 : 1;
      let w = total / 1000 * size;
      if (runeLen >= 1 && w > maxWidth) return fim;
      fim = pos;
      runeLen++;
      let tail = base;
      for (let k = 1; k < c.cps.length; k++) {
        const r = c.cps[k];
        if (propriedade(r) === P.SpacingMark) {
          total += this.largura(r);
          tail = r;
        }
        pos += r > 0xffff ? 2 : 1;
        w = total / 1000 * size;
        if (w > maxWidth) return fim;
        fim = pos;
        runeLen++;
      }
      prevTail = tail;
      havePrev = true;
    }
    return fim;
  }
}

export const HELVETICA = new FonteStandard('Helvetica');
export const HELVETICA_BOLD = new FonteStandard('Helvetica-Bold');

const WIN_ANSI = new Map([
  [0x20ac, 128], [0x201a, 130], [0x0192, 131], [0x201e, 132], [0x2026, 133], [0x2020, 134], [0x2021, 135],
  [0x02c6, 136], [0x2030, 137], [0x0160, 138], [0x2039, 139], [0x0152, 140], [0x017d, 142], [0x2018, 145],
  [0x2019, 146], [0x201c, 147], [0x201d, 148], [0x2022, 149], [0x2013, 150], [0x2014, 151], [0x02dc, 152],
  [0x2122, 153], [0x0161, 154], [0x203a, 155], [0x0153, 156], [0x017e, 158], [0x0178, 159], [0x2212, 0x2d],
]);
for (let c = 0xa0; c <= 0xff; c++) WIN_ANSI.set(c, c);

/** font.WinAnsiEncode → string of bytes (char codes 0-255). Unmapped runes become '?'. */
export function winAnsi(texto) {
  let out = '';
  for (const ch of texto) {
    const r = ch.codePointAt(0);
    const b = WIN_ANSI.get(r);
    if (b !== undefined) out += String.fromCharCode(b);
    else if (r < 128) out += ch;
    else out += '?';
  }
  return out;
}
