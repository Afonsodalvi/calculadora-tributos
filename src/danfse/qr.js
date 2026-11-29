// QR Code encoder ported from folio v0.10.1 barcode/qr.go + barcode.go (github.com/carlos7ags/folio,
// Apache-2.0). Same matrix as the official generator, including folio's own mask choice
// (penalty computed before the format information is placed), so the drawing is identical.
const L = 0; const M = 1;

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const MODO_NUM = 1; const MODO_ALNUM = 2; const MODO_BYTE = 4;

const DATA_CW = [[0, 0, 0, 0], [19, 16, 13, 9], [34, 28, 22, 16], [55, 44, 34, 26], [80, 64, 48, 36], [108, 86, 62, 46], [136, 108, 76, 60], [156, 124, 88, 66], [194, 154, 110, 86], [232, 182, 132, 100], [274, 216, 154, 122], [324, 254, 180, 140], [370, 290, 206, 158], [428, 334, 244, 180], [461, 365, 261, 197], [523, 415, 295, 223], [589, 453, 325, 253], [647, 507, 367, 283], [721, 563, 397, 313], [795, 627, 445, 341], [861, 669, 485, 385], [932, 714, 512, 406], [1006, 782, 568, 442], [1094, 860, 614, 464], [1174, 914, 664, 514], [1276, 1000, 718, 538], [1370, 1062, 754, 596], [1468, 1128, 808, 628], [1531, 1193, 871, 661], [1631, 1267, 911, 701], [1735, 1373, 985, 745], [1843, 1455, 1033, 793], [1955, 1541, 1115, 845], [2071, 1631, 1171, 901], [2191, 1725, 1231, 961], [2306, 1812, 1286, 986], [2434, 1914, 1354, 1054], [2566, 1992, 1426, 1096], [2702, 2102, 1502, 1142], [2812, 2216, 1582, 1222], [2956, 2334, 1666, 1276]];
const ECC_BLOCO = [[0, 0, 0, 0], [7, 10, 13, 17], [10, 16, 22, 28], [15, 26, 18, 22], [20, 18, 26, 16], [26, 24, 18, 22], [18, 16, 24, 28], [20, 18, 18, 26], [24, 22, 22, 26], [30, 22, 20, 24], [18, 26, 24, 28], [20, 30, 28, 24], [24, 22, 26, 28], [26, 22, 24, 22], [30, 24, 20, 24], [22, 24, 30, 24], [24, 28, 24, 30], [28, 28, 28, 28], [30, 26, 28, 28], [28, 26, 26, 26], [28, 26, 30, 28], [28, 26, 28, 30], [28, 28, 30, 24], [30, 28, 30, 30], [30, 28, 30, 30], [26, 28, 30, 30], [28, 28, 28, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30]];
// [group1Blocks, group1DataCW, group2Blocks, group2DataCW] per version and level L/M/Q/H
const BLOCOS = [[], [[1, 19, 0, 0], [1, 16, 0, 0], [1, 13, 0, 0], [1, 9, 0, 0]], [[1, 34, 0, 0], [1, 28, 0, 0], [1, 22, 0, 0], [1, 16, 0, 0]], [[1, 55, 0, 0], [1, 44, 0, 0], [2, 17, 0, 0], [2, 13, 0, 0]], [[1, 80, 0, 0], [2, 32, 0, 0], [2, 24, 0, 0], [4, 9, 0, 0]], [[1, 108, 0, 0], [2, 43, 0, 0], [2, 15, 2, 16], [2, 11, 2, 12]], [[2, 68, 0, 0], [4, 27, 0, 0], [4, 19, 0, 0], [4, 15, 0, 0]], [[2, 78, 0, 0], [4, 31, 0, 0], [2, 14, 4, 15], [4, 13, 1, 14]], [[2, 97, 0, 0], [2, 38, 2, 39], [4, 18, 2, 19], [4, 14, 2, 15]], [[2, 116, 0, 0], [3, 36, 2, 37], [4, 16, 4, 17], [4, 12, 4, 13]], [[2, 68, 2, 69], [4, 43, 1, 44], [6, 19, 2, 20], [6, 15, 2, 16]], [[4, 81, 0, 0], [1, 50, 4, 51], [4, 22, 4, 23], [3, 12, 8, 13]], [[2, 92, 2, 93], [6, 36, 2, 37], [4, 20, 6, 21], [7, 14, 4, 15]], [[4, 107, 0, 0], [8, 37, 1, 38], [8, 20, 4, 21], [12, 11, 4, 12]], [[3, 115, 1, 116], [4, 40, 5, 41], [11, 16, 5, 17], [11, 12, 5, 13]], [[5, 87, 1, 88], [5, 41, 5, 42], [5, 24, 7, 25], [11, 12, 7, 13]], [[5, 98, 1, 99], [7, 45, 3, 46], [15, 19, 2, 20], [3, 15, 13, 16]], [[1, 107, 5, 108], [10, 46, 1, 47], [1, 22, 15, 23], [2, 14, 17, 15]], [[5, 120, 1, 121], [9, 43, 4, 44], [17, 22, 1, 23], [2, 14, 19, 15]], [[3, 113, 4, 114], [3, 44, 11, 45], [17, 21, 4, 22], [9, 13, 16, 14]], [[3, 107, 5, 108], [3, 41, 13, 42], [15, 24, 5, 25], [15, 15, 10, 16]], [[4, 116, 4, 117], [17, 42, 0, 0], [17, 22, 6, 23], [19, 16, 6, 17]], [[2, 111, 7, 112], [17, 46, 0, 0], [7, 24, 16, 25], [34, 13, 0, 0]], [[4, 121, 5, 122], [4, 47, 14, 48], [11, 24, 14, 25], [16, 15, 14, 16]], [[6, 117, 4, 118], [6, 45, 14, 46], [11, 24, 16, 25], [30, 16, 2, 17]], [[8, 106, 4, 107], [8, 47, 13, 48], [7, 24, 22, 25], [22, 15, 13, 16]], [[10, 114, 2, 115], [19, 46, 4, 47], [28, 22, 6, 23], [33, 16, 4, 17]], [[8, 122, 4, 123], [22, 45, 3, 46], [8, 23, 26, 24], [12, 15, 28, 16]], [[3, 117, 10, 118], [3, 45, 23, 46], [4, 24, 31, 25], [11, 15, 31, 16]], [[7, 116, 7, 117], [21, 45, 7, 46], [1, 23, 37, 24], [19, 15, 26, 16]], [[5, 115, 10, 116], [19, 47, 10, 48], [15, 24, 25, 25], [23, 15, 25, 16]], [[13, 115, 3, 116], [2, 46, 29, 47], [42, 24, 1, 25], [23, 15, 28, 16]], [[17, 115, 0, 0], [10, 46, 23, 47], [10, 24, 35, 25], [19, 15, 35, 16]], [[17, 115, 1, 116], [14, 46, 21, 47], [29, 24, 19, 25], [11, 15, 46, 16]], [[13, 115, 6, 116], [14, 46, 23, 47], [44, 24, 7, 25], [59, 16, 1, 17]], [[12, 121, 7, 122], [12, 47, 26, 48], [39, 24, 14, 25], [22, 15, 41, 16]], [[6, 121, 14, 122], [6, 47, 34, 48], [46, 24, 10, 25], [2, 15, 64, 16]], [[17, 122, 4, 123], [29, 46, 14, 47], [49, 24, 10, 25], [24, 15, 46, 16]], [[4, 122, 18, 123], [13, 46, 32, 47], [48, 24, 14, 25], [42, 15, 32, 16]], [[20, 117, 4, 118], [40, 47, 7, 48], [43, 24, 22, 25], [10, 15, 67, 16]], [[19, 118, 6, 119], [18, 47, 31, 48], [34, 24, 34, 25], [20, 15, 61, 16]]];
const ALINHAMENTO = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118], [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170]];
const FORMATO = [
  [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976],
  [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0],
  [0x355f, 0x3068, 0x3f31, 0x3a06, 0x24b4, 0x2183, 0x2eda, 0x2bed],
  [0x1689, 0x13be, 0x1ce7, 0x19d0, 0x0762, 0x0255, 0x0d0c, 0x083b],
];
const VERSAO_INFO = [0, 0, 0, 0, 0, 0, 0, 0x07c94, 0x085bc, 0x09a99, 0x0a4d3, 0x0bbf6, 0x0c762, 0x0d847, 0x0e60d, 0x0f928, 0x10b78, 0x1145d, 0x12a17, 0x13532, 0x149a6, 0x15683, 0x168c9, 0x177ec, 0x18ec4, 0x191e1, 0x1afab, 0x1b08e, 0x1cc1a, 0x1d33f, 0x1ed75, 0x1f250, 0x209d5, 0x216f0, 0x228ba, 0x2379f, 0x24b0b, 0x2542e, 0x26a64, 0x27541, 0x28c69];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x >= 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

function charCountBits(modo, v) {
  if (modo === MODO_NUM) return v <= 9 ? 10 : v <= 26 ? 12 : 14;
  if (modo === MODO_ALNUM) return v <= 9 ? 9 : v <= 26 ? 11 : 13;
  return v <= 9 ? 8 : 16;
}

function capacidade(v, nivel, modo, eci) {
  let bits = DATA_CW[v][nivel] * 8 - 4 - charCountBits(modo, v);
  if (eci) bits -= 12;
  if (modo === MODO_NUM) {
    const resto = bits % 10;
    return Math.trunc(bits / 10) * 3 + (resto >= 7 ? 2 : resto >= 4 ? 1 : 0);
  }
  if (modo === MODO_ALNUM) return Math.trunc(bits / 11) * 2 + (bits % 11 >= 6 ? 1 : 0);
  return Math.trunc(bits / 8);
}

const anexarBits = (bits, val, n) => { for (let i = n - 1; i >= 0; i--) bits.push(((val >> i) & 1) === 1); };

function codificar(dados, v, nivel, modo, eci) {
  const bits = [];
  if (modo === MODO_NUM) {
    bits.push(false, false, false, true);
    anexarBits(bits, dados.length, charCountBits(modo, v));
    let i = 0;
    for (; i + 2 < dados.length; i += 3) anexarBits(bits, (dados[i] - 48) * 100 + (dados[i + 1] - 48) * 10 + (dados[i + 2] - 48), 10);
    const resto = dados.length - i;
    if (resto === 2) anexarBits(bits, (dados[i] - 48) * 10 + (dados[i + 1] - 48), 7);
    else if (resto === 1) anexarBits(bits, dados[i] - 48, 4);
  } else if (modo === MODO_ALNUM) {
    bits.push(false, false, true, false);
    anexarBits(bits, dados.length, charCountBits(modo, v));
    const val = (b) => ALNUM.indexOf(String.fromCharCode(b));
    let i = 0;
    for (; i + 1 < dados.length; i += 2) anexarBits(bits, val(dados[i]) * 45 + val(dados[i + 1]), 11);
    if (i < dados.length) anexarBits(bits, val(dados[i]), 6);
  } else {
    if (eci) {
      bits.push(false, true, true, true);
      anexarBits(bits, 26, 8);
    }
    bits.push(false, true, false, false);
    anexarBits(bits, dados.length, charCountBits(modo, v));
    for (const b of dados) anexarBits(bits, b, 8);
  }
  const total = DATA_CW[v][nivel] * 8;
  for (let k = 0; k < 4 && bits.length < total; k++) bits.push(false);
  while (bits.length % 8 !== 0) bits.push(false);
  for (let p = 0; bits.length < total; p++) anexarBits(bits, p % 2 === 0 ? 0xec : 0x11, 8);
  bits.length = Math.min(bits.length, total);
  return intercalarECC(bits, v, nivel);
}

function geradorRS(n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const ng = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      ng[j] ^= g[j];
      ng[j + 1] ^= gfMul(g[j], GF_EXP[i]);
    }
    g = ng;
  }
  return g;
}

function codificarRS(dados, gerador, n) {
  const msg = new Array(dados.length + n).fill(0);
  for (let i = 0; i < dados.length; i++) msg[i] = dados[i];
  for (let i = 0; i < dados.length; i++) {
    const coef = msg[i];
    if (coef === 0) continue;
    for (let j = 0; j < gerador.length; j++) msg[i + j] ^= gfMul(gerador[j], coef);
  }
  return msg.slice(dados.length);
}

function intercalarECC(bits, v, nivel) {
  const bytes = [];
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) if (bits[i * 8 + j]) b |= 1 << (7 - j);
    bytes.push(b);
  }
  const [g1, d1, g2, d2] = BLOCOS[v][nivel];
  const ecc = ECC_BLOCO[v][nivel];
  const blocos = [];
  let off = 0;
  for (let i = 0; i < g1; i++) { blocos.push(bytes.slice(off, off + d1)); off += d1; }
  for (let i = 0; i < g2; i++) { blocos.push(bytes.slice(off, off + d2)); off += d2; }
  const gerador = geradorRS(ecc);
  const eccs = blocos.map((b) => codificarRS(b, gerador, ecc));
  const inter = [];
  const maxD = g2 > 0 && d2 > d1 ? d2 : d1;
  for (let j = 0; j < maxD; j++) for (const b of blocos) if (j < b.length) inter.push(b[j]);
  for (let j = 0; j < ecc; j++) for (const e of eccs) if (j < e.length) inter.push(e[j]);
  const out = [];
  for (const b of inter) anexarBits(out, b, 8);
  return out;
}

function mascara(m, r, c) {
  switch (m) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.trunc(r / 2) + Math.trunc(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r * c) % 3) + ((r + c) % 2)) % 2 === 0;
    default: return false;
  }
}

function penalidade(mod, n) {
  let p = 0;
  for (let r = 0; r < n; r++) {
    let cnt = 1;
    for (let c = 1; c < n; c++) {
      if (mod[r][c] === mod[r][c - 1]) cnt++;
      else { if (cnt >= 5) p += 3 + (cnt - 5); cnt = 1; }
    }
    if (cnt >= 5) p += 3 + (cnt - 5);
  }
  for (let c = 0; c < n; c++) {
    let cnt = 1;
    for (let r = 1; r < n; r++) {
      if (mod[r][c] === mod[r - 1][c]) cnt++;
      else { if (cnt >= 5) p += 3 + (cnt - 5); cnt = 1; }
    }
    if (cnt >= 5) p += 3 + (cnt - 5);
  }
  let blocos = 0;
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = mod[r][c];
      if (mod[r][c + 1] === v && mod[r + 1][c] === v && mod[r + 1][c + 1] === v) blocos++;
    }
  }
  p += 3 * blocos;
  const p1 = [true, false, true, true, true, false, true, false, false, false, false];
  const p2 = [false, false, false, false, true, false, true, true, true, false, true];
  let achados = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n - 11; c++) {
      let m1 = true; let m2 = true;
      for (let k = 0; k < 11; k++) {
        if (mod[r][c + k] !== p1[k]) m1 = false;
        if (mod[r][c + k] !== p2[k]) m2 = false;
        if (!m1 && !m2) break;
      }
      if (m1 || m2) achados++;
    }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r <= n - 11; r++) {
      let m1 = true; let m2 = true;
      for (let k = 0; k < 11; k++) {
        if (mod[r + k][c] !== p1[k]) m1 = false;
        if (mod[r + k][c] !== p2[k]) m2 = false;
        if (!m1 && !m2) break;
      }
      if (m1 || m2) achados++;
    }
  }
  p += 40 * achados;
  let escuros = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (mod[r][c]) escuros++;
  const pct = Math.trunc(escuros * 100 / (n * n));
  const diff = Math.abs(pct - 50);
  p += 10 * (Math.trunc(diff / 5) * 2);
  return p;
}

/** barcode.NewQR (ECC level M): matrix of booleans (true = dark module). */
export function gerarQR(texto) {
  const dados = Buffer.from(texto, 'utf8');
  if (dados.length === 0) throw new Error('barcode: empty data');
  const nivel = M;
  let modo = MODO_BYTE;
  if ([...dados].every((b) => b >= 48 && b <= 57)) modo = MODO_NUM;
  else if ([...dados].every((b) => ALNUM.includes(String.fromCharCode(b)) && b < 128)) modo = MODO_ALNUM;
  const eci = modo === MODO_BYTE && [...dados].some((b) => b >= 0x80);
  let v = 0;
  for (let k = 1; k <= 40; k++) if (dados.length <= capacidade(k, nivel, modo, eci)) { v = k; break; }
  if (v === 0) throw new Error(`barcode: data too long for QR version 1-40 at ECC level ${nivel}`);
  const n = 17 + v * 4;
  const mod = Array.from({ length: n }, () => new Array(n).fill(false));
  const res = Array.from({ length: n }, () => new Array(n).fill(false));
  const finder = (row, col) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r; const cc = col + c;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        let escuro = false;
        if (r >= 0 && r <= 6 && c >= 0 && c <= 6) escuro = r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        mod[rr][cc] = escuro;
        res[rr][cc] = true;
      }
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);
  if (v >= 2) {
    const pos = ALINHAMENTO[v];
    for (const r of pos) {
      for (const c of pos) {
        if (res[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const rr = r + dr; const cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
            mod[rr][cc] = dr === -2 || dr === 2 || dc === -2 || dc === 2 || (dr === 0 && dc === 0);
            res[rr][cc] = true;
          }
        }
      }
    }
  }
  for (let i = 8; i < n - 8; i++) {
    mod[6][i] = i % 2 === 0; res[6][i] = true;
    mod[i][6] = i % 2 === 0; res[i][6] = true;
  }
  mod[n - 8][8] = true; res[n - 8][8] = true;
  for (let i = 0; i < 9; i++) { res[8][i] = true; res[i][8] = true; }
  for (let i = 0; i < 8; i++) { res[8][n - 1 - i] = true; res[n - 1 - i][8] = true; }
  if (v >= 7) {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { res[n - 11 + j][i] = true; res[i][n - 11 + j] = true; }
  }
  const bits = codificar(dados, v, nivel, modo, eci);
  // zigzag placement
  let idx = 0;
  let subindo = true;
  for (let col = n - 1; col >= 0; col -= 2) {
    if (col === 6) col--;
    if (col < 0) break;
    for (let k = 0; k < n; k++) {
      const row = subindo ? n - 1 - k : k;
      for (let c = col; c >= Math.max(col - 1, 0); c--) {
        if (res[row][c]) continue;
        if (idx < bits.length) mod[row][c] = bits[idx++];
      }
    }
    subindo = !subindo;
  }
  let melhor = null;
  let melhorMask = 0;
  let melhorPen = Number.MAX_SAFE_INTEGER;
  for (let m = 0; m < 8; m++) {
    const masc = mod.map((linha, r) => linha.map((x, c) => (!res[r][c] && mascara(m, r, c) ? !x : x)));
    const p = penalidade(masc, n);
    if (p < melhorPen) { melhorPen = p; melhorMask = m; melhor = masc; }
  }
  const info = FORMATO[nivel][melhorMask];
  const fb = [];
  for (let i = 0; i < 15; i++) fb.push(((info >> (14 - i)) & 1) === 1);
  const posicoes = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  posicoes.forEach(([r, c], i) => { melhor[r][c] = fb[14 - i]; });
  for (let i = 0; i < 7; i++) melhor[n - 1 - i][8] = fb[i];
  for (let i = 0; i < 8; i++) melhor[8][n - 8 + i] = fb[7 + i];
  if (v >= 7) {
    const vi = VERSAO_INFO[v];
    for (let i = 0; i < 18; i++) {
      const bit = ((vi >> i) & 1) === 1;
      const r = Math.trunc(i / 3); const c = i % 3;
      melhor[n - 11 + c][r] = bit;
      melhor[r][n - 11 + c] = bit;
    }
  }
  return melhor;
}

/** Barcode.Draw: one `re` per dark module and a single fill. */
export function desenharQR(stream, matriz, x, y, w, h) {
  const n = matriz.length;
  if (n === 0) return;
  const modW = w / n;
  const modH = h / n;
  stream.saveState();
  stream.setFillColorRGB(0, 0, 0);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (matriz[row][col]) stream.rectangle(x + col * modW, y + h - (row + 1) * modH, modW, modH);
    }
  }
  stream.fill();
  stream.restoreState();
}

export const NIVEL_QR = { L, M };
