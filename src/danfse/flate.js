// Port of Go 1.27 compress/flate (BestCompression = level 9, the "lazy" encoder of levels 7-9)
// and compress/zlib, as used by folio's core.DeflateStreamData. Node's zlib produces different
// bytes, and the DANFSe generator in 'fiel' mode must reproduce the Go output byte for byte.
//
// Source: go1.27.0 src/compress/flate/{deflate.go,huffman_bit_writer.go,huffman_code.go,token.go}
// and src/compress/zlib/writer.go. Copyright 2009 The Go Authors. BSD-style license
// (https://go.dev/LICENSE). Only the code paths reachable from level 9 are ported.
//
// The bit writer emits bytes eagerly instead of Go's 48-bit accumulator; the resulting byte
// stream is identical (DEFLATE is an LSB-first bit stream and every value written fits its width).

const windowSize = 1 << 15;
const windowMask = windowSize - 1;
const minMatchLength = 4;
const maxMatchLength = 258;
const minOffsetSize = 1;
const maxFlateBlockTokens = 1 << 15;
const maxStoreBlockSize = 65535;
const hashBits = 17;
const hashSize = 1 << hashBits;
const hashMask = hashSize - 1;
const maxHashOffset = 1 << 28;
const MAX_INT32 = 2147483647;
const PRIME4 = 2654435761 | 0;

// level 9 parameters
const LAZY = 258;
const NICE = 258;
const CHAIN = 1024;

const lengthShift = 22;
const offsetMask = (1 << lengthShift) - 1;
const matchType = 1 << 30;
const literalCount = 286;
const offsetCodeCount = 30;
const endBlockMarker = 256;
const lengthCodesStart = 257;
const codegenCodeCount = 19;
const badCode = 255;
const maxPredefinedTokens = 250;
const lengthExtraBitsMinCode = 8;
const offsetExtraBitsMinCode = 4;

const lengthExtraBits = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0, 0, 0, 0];
const lengthBase = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 255, 0, 0, 0];
const offsetExtraBits = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14];
const offsetCombined = [
  0x0, 0x0, 0x0, 0x0, 0x401, 0x601, 0x802, 0xc02, 0x1003, 0x1803, 0x2004, 0x3004, 0x4005, 0x6005,
  0x8006, 0xc006, 0x10007, 0x18007, 0x20008, 0x30008, 0x40009, 0x60009, 0x8000a, 0xc000a, 0x10000b, 0x18000b,
  0x20000c, 0x30000c, 0x40000d, 0x60000d, 0x0, 0x0,
];
const codegenOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// lengthCodes[length - 3] and lengthCodes1 (same, starting at 1)
const lengthCodes = new Uint8Array(256);
const lengthCodes1 = new Uint8Array(256);
{
  const base = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  for (let code = 0; code < 29; code++) {
    const ini = base[code] - 3;
    const fim = code < 28 ? base[code + 1] - 3 : 256;
    for (let x = ini; x < fim && x < 256; x++) lengthCodes[x] = code;
  }
  lengthCodes[255] = 28;
  for (let x = 0; x < 256; x++) lengthCodes1[x] = lengthCodes[x] + 1;
}
const offsetCodes = new Uint32Array(256);
const offsetCodes14 = new Uint32Array(256);
{
  const dist = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const code = (off) => { let c = 0; while (c + 1 < 30 && dist[c + 1] - 1 <= off) c++; return c; };
  for (let i = 0; i < 256; i++) { offsetCodes[i] = code(i); offsetCodes14[i] = offsetCodes[i] + 14; }
}
const offsetCode = (off) => (off < 256 ? offsetCodes[off] : offsetCodes14[(off >>> 7) & 255]);

// ---- float32 helpers (tokens.EstimatedBits) ----
const F32 = new Float32Array(1);
const I32 = new Int32Array(F32.buffer);
const fr = Math.fround;
const C1 = fr(-0.34484843);
const C2 = fr(2.02466578);
const C3 = fr(0.67487759);
function mFastLog2(val) {
  F32[0] = val;
  let ux = I32[0];
  let log2 = fr(((ux >> 23) & 255) - 128);
  ux &= -0x7f800001;
  ux = (ux + (127 << 23)) | 0;
  I32[0] = ux;
  const uval = F32[0];
  const a = fr(fr(C1 * uval) + C2);
  const b = fr(fr(a * uval) - C3);
  log2 = fr(log2 + b);
  return log2;
}
const f32min = (a, b) => (a < b ? a : b);
const f32max = (a, b) => (a > b ? a : b);

class Tokens {
  constructor() {
    this.extraHist = new Uint16Array(32);
    this.offHist = new Uint16Array(32);
    this.litHist = new Uint16Array(256);
    this.nFilled = 0;
    this.n = 0;
    this.tokens = new Uint32Array(65536);
  }

  reset() {
    if (this.n === 0) return;
    this.n = 0;
    this.nFilled = 0;
    this.litHist.fill(0);
    this.extraHist.fill(0);
    this.offHist.fill(0);
  }

  addLiteral(lit) {
    this.tokens[this.n] = lit;
    this.litHist[lit]++;
    this.n = (this.n + 1) & 0xffff;
  }

  addMatch(xlength, xoffset) {
    const oCode = offsetCode(xoffset);
    xoffset |= oCode << 16;
    this.extraHist[lengthCodes1[xlength & 255]]++;
    this.offHist[oCode & 31]++;
    this.tokens[this.n] = (matchType | (xlength << lengthShift) | xoffset) >>> 0;
    this.n = (this.n + 1) & 0xffff;
  }

  addEOB() {
    this.tokens[this.n] = endBlockMarker;
    this.extraHist[0]++;
    this.n = (this.n + 1) & 0xffff;
  }

  estimatedBits() {
    let shannon = 0;
    let bits = 0;
    let nMatches = 0;
    const total = this.n + this.nFilled;
    if (total > 0) {
      const invTotal = fr(1 / fr(total));
      for (let i = 0; i < 256; i++) {
        const v = this.litHist[i];
        if (v > 0) {
          const n = fr(v);
          shannon = fr(shannon + fr(f32min(15, f32max(1, -mFastLog2(fr(n * invTotal)))) * n));
        }
      }
      shannon = fr(shannon + 15);
      for (let i = 0; i < literalCount - 256 - 1; i++) {
        const v = this.extraHist[1 + i];
        if (v > 0) {
          const n = fr(v);
          shannon = fr(shannon + fr(f32min(15, f32max(1, -mFastLog2(fr(n * invTotal)))) * n));
          bits += lengthExtraBits[i & 31] * v;
          nMatches += v;
        }
      }
    }
    if (nMatches > 0) {
      const invTotal = fr(1 / fr(nMatches));
      for (let i = 0; i < offsetCodeCount; i++) {
        const v = this.offHist[i];
        if (v > 0) {
          const n = fr(v);
          shannon = fr(shannon + fr(f32min(15, f32max(1, -mFastLog2(fr(n * invTotal)))) * n));
          bits += offsetExtraBits[i & 31] * v;
        }
      }
    }
    return Math.trunc(shannon) + bits;
  }
}

// ---- Huffman codes (hcode = len | code << 8) ----
const reverseBits = (x, b) => {
  let v = (x << ((16 - b) & 15)) & 0xffff;
  let r = 0;
  for (let i = 0; i < 16; i++) { r = (r << 1) | (v & 1); v >>>= 1; }
  return r;
};
const newhcode = (code, length) => ((length & 255) | ((code & 0xffff) << 8)) >>> 0;
const hlen = (h) => h & 255;

class HuffmanEncoder {
  constructor(size) {
    this.codes = new Uint32Array(size);
    this.bitCount = new Int32Array(17);
    this.freqLit = new Uint16Array(literalCount + 1);
    this.freqVal = new Uint16Array(literalCount + 1);
  }

  bitLength(freq) {
    let total = 0;
    for (let i = 0; i < freq.length; i++) {
      const f = freq[i];
      if (f !== 0) total += f * hlen(this.codes[i]);
    }
    return total;
  }

  bitLengthRaw(buf, ini, n) {
    let total = 0;
    for (let k = ini; k < ini + n; k++) {
      const l = hlen(this.codes[buf[k]]);
      total += l > 1 ? l : 1;
    }
    return total;
  }

  generate(freq, maxBits) {
    const codes = this.codes;
    let count = 0;
    const list = [];
    for (let i = 0; i < freq.length; i++) {
      const f = freq[i];
      if (f !== 0) { list.push({ literal: i, freq: f }); count++; } else codes[i] = 0;
    }
    if (count <= 2) {
      for (let i = 0; i < list.length; i++) codes[list[i].literal] = newhcode(i, 1);
      return;
    }
    list.sort((a, b) => (a.freq * 1024 + a.literal) - (b.freq * 1024 + b.literal));
    const bitCount = this.bitCounts(list, maxBits);
    this.assignEncodingAndSize(bitCount, list);
  }

  bitCounts(list, maxBits) {
    const n = list.length;
    const lst = list.concat([{ literal: 0xffff, freq: 0xffff }]);
    if (maxBits > n - 1) maxBits = n - 1;
    const levels = [];
    for (let i = 0; i < 16; i++) levels.push({ level: 0, lastFreq: 0, nextCharFreq: 0, nextPairFreq: 0, needed: 0 });
    const leafCounts = [];
    for (let i = 0; i < 16; i++) leafCounts.push(new Int32Array(16));
    for (let level = 1; level <= maxBits; level++) {
      levels[level] = {
        level,
        lastFreq: lst[1].freq,
        nextCharFreq: lst[2].freq,
        nextPairFreq: lst[0].freq + lst[1].freq,
        needed: 0,
      };
      leafCounts[level][level] = 2;
      if (level === 1) levels[level].nextPairFreq = MAX_INT32;
    }
    levels[maxBits].needed = 2 * n - 4;
    let level = maxBits;
    while (level < 16) {
      const l = levels[level];
      if (l.nextPairFreq === MAX_INT32 && l.nextCharFreq === MAX_INT32) {
        l.needed = 0;
        levels[level + 1].nextPairFreq = MAX_INT32;
        level++;
        continue;
      }
      const prevFreq = l.lastFreq;
      if (l.nextCharFreq < l.nextPairFreq) {
        const nn = leafCounts[level][level] + 1;
        l.lastFreq = l.nextCharFreq;
        leafCounts[level][level] = nn;
        const e = lst[nn];
        l.nextCharFreq = e.literal < 0xffff ? e.freq : MAX_INT32;
      } else {
        l.lastFreq = l.nextPairFreq;
        const save = leafCounts[level][level];
        leafCounts[level] = leafCounts[level - 1].slice();
        leafCounts[level][level] = save;
        levels[l.level - 1].needed = 2;
      }
      l.needed--;
      if (l.needed === 0) {
        if (l.level === maxBits) break;
        levels[l.level + 1].nextPairFreq = prevFreq + l.lastFreq;
        level++;
      } else {
        while (levels[level - 1].needed > 0) level--;
      }
    }
    if (leafCounts[maxBits][maxBits] !== n) throw new Error('flate: leafCounts[maxBits][maxBits] != n');
    const bitCount = this.bitCount;
    let bits = 1;
    const counts = leafCounts[maxBits];
    for (let lv = maxBits; lv > 0; lv--) {
      bitCount[bits] = counts[lv] - counts[lv - 1];
      bits++;
    }
    return bitCount.subarray(0, maxBits + 1);
  }

  assignEncodingAndSize(bitCount, list) {
    let code = 0;
    let lst = list;
    for (let n = 0; n < bitCount.length; n++) {
      const bits = bitCount[n];
      code = (code << 1) & 0xffff;
      if (n === 0 || bits === 0) continue;
      const chunk = lst.slice(lst.length - bits).sort((a, b) => a.literal - b.literal);
      for (const node of chunk) {
        this.codes[node.literal] = newhcode(reverseBits(code, n), n);
        code = (code + 1) & 0xffff;
      }
      lst = lst.slice(0, lst.length - bits);
    }
  }
}

function fixedLiteral() {
  const h = new HuffmanEncoder(literalCount);
  for (let ch = 0; ch < literalCount; ch++) {
    let bits; let size;
    if (ch < 144) { bits = ch + 48; size = 8; } else if (ch < 256) { bits = ch + 400 - 144; size = 9; } else if (ch < 280) { bits = ch - 256; size = 7; } else { bits = ch + 192 - 280; size = 8; }
    h.codes[ch] = newhcode(reverseBits(bits, size), size);
  }
  return h;
}
function fixedOffset() {
  const h = new HuffmanEncoder(30);
  for (let ch = 0; ch < 30; ch++) h.codes[ch] = newhcode(reverseBits(ch, 5), 5);
  return h;
}
const FIXED_LIT = fixedLiteral();
const FIXED_OFF = fixedOffset();

class Saida {
  constructor() { this.buf = Buffer.allocUnsafe(1 << 16); this.n = 0; }
  byte(b) {
    if (this.n === this.buf.length) { const nb = Buffer.allocUnsafe(this.buf.length * 2); this.buf.copy(nb, 0, 0, this.n); this.buf = nb; }
    this.buf[this.n++] = b;
  }
  bytes(src) { for (let i = 0; i < src.length; i++) this.byte(src[i]); }
  result() { return Buffer.from(this.buf.subarray(0, this.n)); }
}

class HuffmanBitWriter {
  constructor(out) {
    this.out = out;
    this.bits = 0;
    this.nbits = 0;
    this.wroteHuffman = false;
    this.literalEncoding = new HuffmanEncoder(literalCount);
    this.tmpLitEncoding = new HuffmanEncoder(literalCount);
    this.offsetEncoding = new HuffmanEncoder(offsetCodeCount);
    this.codegenEncoding = new HuffmanEncoder(codegenCodeCount);
    this.prevHeader = 0;
    this.logNewTablePenalty = 8;
    this.literalFreq = new Uint16Array(lengthCodesStart + 32);
    this.offsetFreq = new Uint16Array(32);
    this.codegenFreq = new Uint16Array(codegenCodeCount);
    this.codegen = new Uint8Array(literalCount + offsetCodeCount + 1);
  }

  writeBits(v, nb) {
    this.bits |= v << this.nbits;
    this.nbits += nb;
    while (this.nbits >= 8) {
      this.out.byte(this.bits & 255);
      this.bits >>>= 8;
      this.nbits -= 8;
    }
  }

  writeCode(c) { this.writeBits(c >>> 8, c & 255); }

  flush() {
    if (this.prevHeader > 0) {
      this.writeCode(this.literalEncoding.codes[endBlockMarker]);
      this.prevHeader = 0;
    }
    if (this.nbits > 0) this.out.byte(this.bits & 255);
    this.bits = 0;
    this.nbits = 0;
  }

  writeBytes(bytes) {
    if (this.nbits !== 0) throw new Error('flate: writeBytes with unfinished bits');
    this.out.bytes(bytes);
  }

  canReuse(t) {
    for (let i = 0; i < offsetCodeCount; i++) if (t.offHist[i] !== 0 && this.offsetEncoding.codes[i] === 0) return false;
    for (let i = 0; i < literalCount - 256; i++) if (t.extraHist[i] !== 0 && this.literalEncoding.codes[256 + i] === 0) return false;
    for (let i = 0; i < 256; i++) if (t.litHist[i] !== 0 && this.literalEncoding.codes[i] === 0) return false;
    return true;
  }

  generateCodegen(numLiterals, numOffsets, litEnc, offEnc) {
    this.codegenFreq.fill(0);
    const codegen = this.codegen;
    for (let i = 0; i < numLiterals; i++) codegen[i] = hlen(litEnc.codes[i]);
    for (let i = 0; i < numOffsets; i++) codegen[numLiterals + i] = hlen(offEnc.codes[i]);
    codegen[numLiterals + numOffsets] = badCode;
    let size = codegen[0];
    let count = 1;
    let outIndex = 0;
    for (let inIndex = 1; size !== badCode; inIndex++) {
      const nextSize = codegen[inIndex];
      if (nextSize === size) { count++; continue; }
      if (size !== 0) {
        codegen[outIndex++] = size;
        this.codegenFreq[size]++;
        count--;
        while (count >= 3) {
          const n = Math.min(6, count);
          codegen[outIndex++] = 16;
          codegen[outIndex++] = n - 3;
          this.codegenFreq[16]++;
          count -= n;
        }
      } else {
        while (count >= 11) {
          const n = Math.min(138, count);
          codegen[outIndex++] = 18;
          codegen[outIndex++] = n - 11;
          this.codegenFreq[18]++;
          count -= n;
        }
        if (count >= 3) {
          codegen[outIndex++] = 17;
          codegen[outIndex++] = count - 3;
          this.codegenFreq[17]++;
          count = 0;
        }
      }
      count--;
      for (; count >= 0; count--) {
        codegen[outIndex++] = size;
        this.codegenFreq[size]++;
      }
      size = nextSize;
      count = 1;
    }
    codegen[outIndex] = badCode;
  }

  codegens() {
    let numCodegens = this.codegenFreq.length;
    while (numCodegens > 4 && this.codegenFreq[codegenOrder[numCodegens - 1]] === 0) numCodegens--;
    return numCodegens;
  }

  headerSize() {
    const numCodegens = this.codegens();
    const size = 3 + 5 + 5 + 4 + 3 * numCodegens + this.codegenEncoding.bitLength(this.codegenFreq)
      + this.codegenFreq[16] * 2 + this.codegenFreq[17] * 3 + this.codegenFreq[18] * 7;
    return [size, numCodegens];
  }

  dynamicReuseSize(litEnc, offEnc) {
    return litEnc.bitLength(this.literalFreq) + offEnc.bitLength(this.offsetFreq);
  }

  dynamicSize(litEnc, offEnc, extraBits) {
    const [header, numCodegens] = this.headerSize();
    return [header + litEnc.bitLength(this.literalFreq) + offEnc.bitLength(this.offsetFreq) + extraBits, numCodegens];
  }

  extraBitSize() {
    let total = 0;
    for (let i = 0; i < literalCount - 257; i++) total += this.literalFreq[257 + i] * lengthExtraBits[i & 31];
    for (let i = 0; i < offsetCodeCount; i++) total += this.offsetFreq[i] * offsetExtraBits[i & 31];
    return total;
  }

  fixedSize(extraBits) {
    return 3 + FIXED_LIT.bitLength(this.literalFreq) + FIXED_OFF.bitLength(this.offsetFreq) + extraBits;
  }

  storedSize(input) {
    if (input == null) return [0, false];
    if (input.length <= maxStoreBlockSize) return [(input.length + 5) * 8, true];
    return [0, false];
  }

  writeDynamicHeader(numLiterals, numOffsets, numCodegens, isEof) {
    this.writeBits(isEof ? 5 : 4, 3);
    this.writeBits(numLiterals - 257, 5);
    this.writeBits(numOffsets - 1, 5);
    this.writeBits(numCodegens - 4, 4);
    for (let i = 0; i < numCodegens; i++) this.writeBits(hlen(this.codegenEncoding.codes[codegenOrder[i]]), 3);
    let i = 0;
    for (;;) {
      const codeWord = this.codegen[i++];
      if (codeWord === badCode) break;
      this.writeCode(this.codegenEncoding.codes[codeWord]);
      if (codeWord === 16) this.writeBits(this.codegen[i++], 2);
      else if (codeWord === 17) this.writeBits(this.codegen[i++], 3);
      else if (codeWord === 18) this.writeBits(this.codegen[i++], 7);
    }
  }

  writeStoredHeader(length, isEof) {
    if (this.prevHeader > 0) {
      this.writeCode(this.literalEncoding.codes[endBlockMarker]);
      this.prevHeader = 0;
    }
    if (length === 0 && isEof) {
      this.writeFixedHeader(isEof);
      this.writeBits(0, 7);
      this.flush();
      return;
    }
    this.writeBits(isEof ? 1 : 0, 3);
    this.flush();
    this.writeBits(length, 16);
    this.writeBits(~length & 0xffff, 16);
  }

  writeFixedHeader(isEof) {
    if (this.prevHeader > 0) {
      this.writeCode(this.literalEncoding.codes[endBlockMarker]);
      this.prevHeader = 0;
    }
    this.writeBits(isEof ? 3 : 2, 3);
  }

  writeBlockDynamic(tokens, eof, input, sync) {
    sync = sync || eof;
    if (sync) tokens.addEOB();
    else tokens.extraHist[0] = 1;

    if ((this.wroteHuffman || eof) && this.prevHeader > 0) {
      this.writeCode(this.literalEncoding.codes[endBlockMarker]);
      this.prevHeader = 0;
      this.wroteHuffman = false;
    }
    if (this.prevHeader > 0 && !this.canReuse(tokens)) {
      this.writeCode(this.literalEncoding.codes[endBlockMarker]);
      this.prevHeader = 0;
    }

    const [numLiterals, numOffsets] = this.indexTokens(tokens);
    let extraBits = 0;
    const [ssize, storable] = this.storedSize(input);
    if (storable || this.prevHeader > 0) extraBits = this.extraBitSize();

    let size = 0;
    if (this.prevHeader > 0) {
      let newSize = this.prevHeader + tokens.estimatedBits();
      newSize += hlen(this.literalEncoding.codes[endBlockMarker]) + (newSize >> this.logNewTablePenalty);
      const reuseSize = this.dynamicReuseSize(this.literalEncoding, this.offsetEncoding) + extraBits;
      if (newSize < reuseSize) {
        this.writeCode(this.literalEncoding.codes[endBlockMarker]);
        size = newSize;
        this.prevHeader = 0;
      } else {
        size = reuseSize;
      }
      if (tokens.n < maxPredefinedTokens) {
        const preSize = this.fixedSize(extraBits) + 7;
        if (preSize < size) {
          if (storable && ssize <= size) {
            this.writeStoredHeader(input.length, eof);
            this.writeBytes(input);
            return;
          }
          this.writeFixedHeader(eof);
          if (!sync) tokens.addEOB();
          this.writeTokens(tokens, FIXED_LIT.codes, FIXED_OFF.codes);
          return;
        }
      }
      if (storable && ssize <= size) {
        this.writeStoredHeader(input.length, eof);
        this.writeBytes(input);
        return;
      }
    }

    if (this.prevHeader === 0) {
      this.literalFreq[endBlockMarker] = 1;
      this.generate();
      this.generateCodegen(numLiterals, numOffsets, this.literalEncoding, this.offsetEncoding);
      this.codegenEncoding.generate(this.codegenFreq, 7);
      let numCodegens;
      [size, numCodegens] = this.dynamicSize(this.literalEncoding, this.offsetEncoding, extraBits);
      if (tokens.n < maxPredefinedTokens) {
        const preSize = this.fixedSize(extraBits);
        if (preSize <= size) {
          if (storable && ssize <= preSize) {
            this.writeStoredHeader(input.length, eof);
            this.writeBytes(input);
            return;
          }
          this.writeFixedHeader(eof);
          if (!sync) tokens.addEOB();
          this.writeTokens(tokens, FIXED_LIT.codes, FIXED_OFF.codes);
          return;
        }
      }
      if (storable && ssize <= size) {
        this.writeStoredHeader(input.length, eof);
        this.writeBytes(input);
        return;
      }
      this.writeDynamicHeader(numLiterals, numOffsets, numCodegens, eof);
      if (!sync) [this.prevHeader] = this.headerSize();
      this.wroteHuffman = false;
    }
    if (sync) this.prevHeader = 0;
    this.writeTokens(tokens, this.literalEncoding.codes, this.offsetEncoding.codes);
  }

  indexTokens(t) {
    this.literalFreq.set(t.litHist, 0);
    this.literalFreq.set(t.extraHist, 256);
    this.offsetFreq.set(t.offHist);
    if (t.n === 0) return [0, 0];
    let numLiterals = this.literalFreq.length;
    while (this.literalFreq[numLiterals - 1] === 0) numLiterals--;
    let numOffsets = this.offsetFreq.length;
    while (numOffsets > 0 && this.offsetFreq[numOffsets - 1] === 0) numOffsets--;
    if (numOffsets === 0) {
      this.offsetFreq[0] = 1;
      numOffsets = 1;
    }
    return [numLiterals, numOffsets];
  }

  generate() {
    this.literalEncoding.generate(this.literalFreq.subarray(0, literalCount), 15);
    this.offsetEncoding.generate(this.offsetFreq.subarray(0, offsetCodeCount), 15);
  }

  writeTokens(t, lenCodes, offCodes) {
    let n = t.n;
    if (n === 0) return;
    const toks = t.tokens;
    let deferEOB = false;
    if (toks[n - 1] === endBlockMarker) { n--; deferEOB = true; }
    for (let k = 0; k < n; k++) {
      const tk = toks[k];
      if (tk < 256) { this.writeCode(lenCodes[tk]); continue; }
      const length = (tk >>> lengthShift) & 255;
      const lenCode = lengthCodes[length] & 31;
      this.writeCode(lenCodes[lengthCodesStart + lenCode]);
      if (lenCode >= lengthExtraBitsMinCode) this.writeBits(length - lengthBase[lenCode], lengthExtraBits[lenCode]);
      const offset = tk & offsetMask;
      const offCode = (offset >>> 16) & 31;
      this.writeCode(offCodes[offCode]);
      if (offCode >= offsetExtraBitsMinCode) {
        const comb = offsetCombined[offCode];
        this.writeBits((offset - (comb >>> 8)) & 0xffff, comb & 255);
      }
    }
    if (deferEOB) this.writeCode(lenCodes[endBlockMarker]);
  }
}

const hash4At = (w, i) => (Math.imul(w[i] | (w[i + 1] << 8) | (w[i + 2] << 16) | (w[i + 3] << 24), PRIME4) >>> (32 - hashBits));

function matchLen(w, a, b, n) {
  let k = 0;
  while (k < n && w[a + k] === w[b + k]) k++;
  return k;
}

/** Go compress/flate compressor at level 9 (deflateLazy). */
class Compressor {
  constructor(out) {
    this.w = new HuffmanBitWriter(out);
    this.window = new Uint8Array(2 * windowSize);
    this.windowEnd = 0;
    this.blockStart = 0;
    this.tokens = new Tokens();
    this.h = null;
    this.sync = false;
    this.byteAvailable = false;
    // advancedState
    this.length = minMatchLength - 1;
    this.offset = 0;
    this.maxInsertIndex = 0;
    this.chainHead = -1;
    this.hashOffset = 1;
    this.literalCounter = 0;
    this.index = 0;
    this.hashMatch = new Uint32Array(maxMatchLength + minMatchLength);
    this.hashHead = new Int32Array(hashSize);
    this.hashPrev = new Int32Array(windowSize);
  }

  fillDeflate(b, ini) {
    if (this.index >= 2 * windowSize - (minMatchLength + maxMatchLength)) {
      this.window.copyWithin(0, windowSize, 2 * windowSize);
      this.index -= windowSize;
      this.windowEnd -= windowSize;
      this.blockStart = this.blockStart >= windowSize ? this.blockStart - windowSize : MAX_INT32;
      this.hashOffset += windowSize;
      if (this.hashOffset > maxHashOffset) {
        const delta = this.hashOffset - 1;
        this.hashOffset -= delta;
        this.chainHead -= delta;
        for (let i = 0; i < this.hashPrev.length; i++) this.hashPrev[i] = Math.max(this.hashPrev[i] - delta, 0);
        for (let i = 0; i < this.hashHead.length; i++) this.hashHead[i] = Math.max(this.hashHead[i] - delta, 0);
      }
    }
    const n = Math.min(this.window.length - this.windowEnd, b.length - ini);
    this.window.set(b.subarray(ini, ini + n), this.windowEnd);
    this.windowEnd += n;
    return n;
  }

  writeBlock(index, eof) {
    if (index > 0 || eof) {
      const win = this.blockStart <= index ? this.window.subarray(this.blockStart, index) : null;
      this.blockStart = index;
      this.w.writeBlockDynamic(this.tokens, eof, win, this.sync);
    }
  }

  insertHash(at) {
    const h = hash4At(this.window, at);
    const ch = this.hashHead[h];
    this.chainHead = ch;
    this.hashPrev[at & windowMask] = ch;
    this.hashHead[h] = at + this.hashOffset;
  }

  findMatch(pos, prevHead, lookahead) {
    const w = this.window;
    const minMatchLook = Math.min(lookahead, maxMatchLength);
    const nice = Math.min(NICE, minMatchLook);
    let tries = CHAIN;
    let length = minMatchLength - 1;
    let wEnd = w[pos + length];
    const minIndex = Math.max(pos - windowSize, 0);
    let offset = 0;
    let ok = false;
    let cGain = 4;
    for (let i = prevHead; tries > 0; tries--) {
      if (wEnd === w[i + length]) {
        const n = matchLen(w, i, pos, minMatchLook);
        if (n > length) {
          const newGain = this.h.bitLengthRaw(w, pos, n) - offsetExtraBits[offsetCode(pos - i)] - 3 - lengthExtraBits[lengthCodes[(n - 3) & 255]];
          if (newGain > cGain) {
            cGain = newGain;
            length = n;
            offset = pos - i;
            ok = true;
            if (n >= nice) break;
            wEnd = w[pos + n];
          }
        }
      }
      if (i <= minIndex) break;
      i = this.hashPrev[i & windowMask] - this.hashOffset;
      if (i < minIndex) break;
    }
    return [length, offset, ok];
  }

  tryBetterMatchAtEnd(prevLength, prevOffset, lookahead) {
    const checkOff = 2;
    const w = this.window;
    if (prevLength >= maxMatchLength - checkOff) return [prevLength, prevOffset];
    const prevIndex = this.index - 1;
    if (prevIndex + prevLength >= this.maxInsertIndex) return [prevLength, prevOffset];
    const end = Math.min(lookahead, maxMatchLength + checkOff) + prevIndex;
    const minIndex = Math.max(this.index - windowSize, 0);
    const h = hash4At(w, prevIndex + prevLength);
    const ch2 = this.hashHead[h] - this.hashOffset - prevLength;
    if (prevIndex - ch2 === prevOffset || ch2 <= minIndex + checkOff) return [prevLength, prevOffset];
    const length = matchLen(w, prevIndex + checkOff, ch2 + checkOff, end - prevIndex - checkOff);
    if (length <= prevLength) return [prevLength, prevOffset];
    prevLength = length;
    prevOffset = prevIndex - ch2;
    for (let i = checkOff - 1; i >= 0; i--) {
      if (prevLength >= maxMatchLength || w[prevIndex + i] !== w[ch2 + i]) {
        for (let j = 0; j < i + 1; j++) {
          this.tokens.addLiteral(w[prevIndex + j]);
          if (this.tokens.n === maxFlateBlockTokens) {
            this.writeBlock(this.index, false);
            this.tokens.reset();
          }
          this.index++;
          if (this.index < this.maxInsertIndex) this.insertHash(this.index);
        }
        break;
      }
      prevLength++;
    }
    return [prevLength, prevOffset];
  }

  skipLiterals() {
    let n = this.literalCounter - CHAIN;
    if (n <= 0) return;
    n = 1 + (n >> 6);
    const w = this.window;
    for (let k = 0; k < n; k++) {
      if (this.index >= this.windowEnd - 1) break;
      this.tokens.addLiteral(w[this.index - 1]);
      if (this.tokens.n === maxFlateBlockTokens) {
        this.writeBlock(this.index, false);
        this.tokens.reset();
      }
      if (this.index < this.maxInsertIndex) this.insertHash(this.index);
      this.index++;
    }
    this.tokens.addLiteral(w[this.index - 1]);
    this.byteAvailable = false;
    if (this.tokens.n === maxFlateBlockTokens) {
      this.writeBlock(this.index, false);
      this.tokens.reset();
    }
  }

  deflateLazy() {
    const w = this.window;
    if (this.windowEnd - this.index < minMatchLength + maxMatchLength && !this.sync) return;
    if (this.windowEnd !== this.index && CHAIN > 100) {
      if (this.h == null) this.h = new HuffmanEncoder(maxFlateBlockTokens);
      const tmp = new Uint16Array(256);
      const fim = this.index + Math.min(this.windowEnd - this.index, maxFlateBlockTokens);
      for (let k = this.index; k < fim; k++) tmp[w[k]]++;
      this.h.generate(tmp, 15);
    }
    this.maxInsertIndex = this.windowEnd - (minMatchLength - 1);

    for (;;) {
      const lookahead = this.windowEnd - this.index;
      if (lookahead < minMatchLength + maxMatchLength) {
        if (!this.sync) return;
        if (lookahead === 0) {
          if (this.byteAvailable) {
            this.tokens.addLiteral(w[this.index - 1]);
            this.byteAvailable = false;
          }
          if (this.tokens.n > 0) {
            this.writeBlock(this.index, false);
            this.tokens.reset();
          }
          return;
        }
      }
      if (this.index < this.maxInsertIndex) this.insertHash(this.index);
      let prevLength = this.length;
      let prevOffset = this.offset;
      this.length = minMatchLength - 1;
      this.offset = 0;
      const minIndex = Math.max(this.index - windowSize, 0);

      if (this.chainHead - this.hashOffset >= minIndex && lookahead > prevLength && prevLength < LAZY) {
        const [newLength, newOffset, ok] = this.findMatch(this.index, this.chainHead - this.hashOffset, lookahead);
        if (ok) {
          this.length = newLength;
          this.offset = newOffset;
        }
      }

      if (prevLength >= minMatchLength && this.length <= prevLength) {
        [prevLength, prevOffset] = this.tryBetterMatchAtEnd(prevLength, prevOffset, lookahead);
        this.tokens.addMatch(prevLength - 3, prevOffset - minOffsetSize);

        const newIndex = this.index + prevLength - 1;
        let end = Math.min(newIndex, this.maxInsertIndex);
        end += minMatchLength - 1;
        const startindex = Math.min(this.index + 1, this.maxInsertIndex);
        const dstSize = end - startindex - minMatchLength + 1;
        if (dstSize > 0) {
          for (let i = 0; i < dstSize; i++) {
            const di = i + startindex;
            const newH = hash4At(w, di) & hashMask;
            this.hashPrev[di & windowMask] = this.hashHead[newH];
            this.hashHead[newH] = di + this.hashOffset;
          }
        }
        this.index = newIndex;
        this.byteAvailable = false;
        this.length = minMatchLength - 1;
        if (this.tokens.n === maxFlateBlockTokens) {
          this.writeBlock(this.index, false);
          this.tokens.reset();
        }
        this.literalCounter = 0;
        continue;
      }
      if (this.length >= minMatchLength) this.literalCounter = 0;
      if (this.byteAvailable) {
        this.literalCounter = (this.literalCounter + 1) & 0xffff;
        this.tokens.addLiteral(w[this.index - 1]);
        if (this.tokens.n === maxFlateBlockTokens) {
          this.writeBlock(this.index, false);
          this.tokens.reset();
        }
        this.index++;
        this.skipLiterals();
      } else {
        this.index++;
        this.byteAvailable = true;
      }
    }
  }

  write(b) {
    let ini = 0;
    while (ini < b.length) {
      if (this.windowEnd === this.window.length || this.sync) this.deflateLazy();
      ini += this.fillDeflate(b, ini);
    }
  }

  close() {
    this.sync = true;
    this.deflateLazy();
    this.w.writeStoredHeader(0, true);
    this.w.flush();
  }
}

function adler32(buf) {
  let a = 1;
  let b = 0;
  const NMAX = 5552;
  for (let i = 0; i < buf.length;) {
    const fim = Math.min(i + NMAX, buf.length);
    for (; i < fim; i++) { a += buf[i]; b += a; }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** zlib (RFC 1950) at BestCompression, byte-identical to Go's zlib.NewWriterLevel(w, 9). */
export function zlibGo(data) {
  const out = new Saida();
  out.byte(0x78);
  out.byte(0xda);
  const c = new Compressor(out);
  if (data.length > 0) c.write(data);
  c.close();
  const s = adler32(data);
  out.byte((s >>> 24) & 255);
  out.byte((s >>> 16) & 255);
  out.byte((s >>> 8) & 255);
  out.byte(s & 255);
  return out.result();
}
