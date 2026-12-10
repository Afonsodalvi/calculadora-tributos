// XML reading with the semantics of Go 1.27 encoding/xml (Strict decoder, standard entities only)
// unmarshalling into the official generator's model (internal/domain/models/models.go):
// elements matched by local name, last occurrence wins for scalars, repeated structs merge,
// numbers via strconv with TrimSpace (empty → 0), CRLF → LF, same error messages.
// Go source: src/encoding/xml/{xml.go,read.go} (BSD-style license, https://go.dev/LICENSE).
import { readFileSync } from 'node:fs';
import { ErroGo, parseFloat64, parseInt64, quote, trimSpace } from './gostr.js';

const U = JSON.parse(readFileSync(new URL('../../data/danfse/unicode-go.json', import.meta.url), 'utf8'));
const emTabela = (tab, cp) => {
  for (const [lo, hi, stride] of tab) {
    if (cp < lo) return false;
    if (cp <= hi) return (cp - lo) % stride === 0;
  }
  return false;
};

const EOF = Symbol('EOF');

class Erro extends ErroGo {}

class Buf {
  constructor() { this.a = new Uint8Array(256); this.n = 0; }
  reset() { this.n = 0; }
  push(b) {
    if (this.n === this.a.length) { const na = new Uint8Array(this.a.length * 2); na.set(this.a); this.a = na; }
    this.a[this.n++] = b;
  }
  pushStr(bytes) { for (const b of bytes) this.push(b); }
  truncate(n) { this.n = n; }
  bytes(ini = 0, fim = this.n) { return Buffer.from(this.a.subarray(ini, fim)); }
}

const isNameByte = (c) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c === 0x5f || c === 0x3a || c === 0x2e || c === 0x2d;

/** utf8.DecodeRune: [rune, size]; invalid → [0xFFFD, 1] with flag. */
function decodeRune(b, i) {
  const c = b[i];
  if (c < 0x80) return [c, 1, true];
  let need; let cp; let min;
  if (c >= 0xc2 && c <= 0xdf) { need = 1; cp = c & 0x1f; min = 0x80; } else if (c >= 0xe0 && c <= 0xef) { need = 2; cp = c & 0x0f; min = 0x800; } else if (c >= 0xf0 && c <= 0xf4) { need = 3; cp = c & 0x07; min = 0x10000; } else return [0xfffd, 1, false];
  for (let k = 1; k <= need; k++) {
    const x = b[i + k];
    if (x === undefined || (x & 0xc0) !== 0x80) return [0xfffd, 1, false];
    cp = (cp << 6) | (x & 0x3f);
  }
  if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return [0xfffd, 1, false];
  return [cp, need + 1, true];
}

function isName(b) {
  if (b.length === 0) return false;
  let [c, n, ok] = decodeRune(b, 0);
  if (!ok) return false;
  if (!emTabela(U.xmlFirst, c)) return false;
  let i = n;
  while (i < b.length) {
    [c, n, ok] = decodeRune(b, i);
    if (!ok) return false;
    if (!emTabela(U.xmlFirst, c) && !emTabela(U.xmlSecond, c)) return false;
    i += n;
  }
  return true;
}

const isInCharacterRange = (r) => r === 0x09 || r === 0x0a || r === 0x0d || (r >= 0x20 && r <= 0xd7ff) || (r >= 0xe000 && r <= 0xfffd) || (r >= 0x10000 && r <= 0x10ffff);

const fmtU = (r) => `U+${r.toString(16).toUpperCase().padStart(4, '0')}`;

/** encoding/xml procInst */
function procInst(param, s) {
  param += '=';
  const lenp = param.length;
  let i = 0;
  let sep = '';
  while (i < s.length) {
    const sub = s.slice(i);
    const k = sub.indexOf(param);
    if (k < 0 || lenp + k >= sub.length) return '';
    i += lenp + k + 1;
    const c = sub[lenp + k];
    if (c === "'" || c === '"') { sep = c; break; }
  }
  if (sep === '') return '';
  const j = s.slice(i).indexOf(sep);
  if (j < 0) return '';
  return s.slice(i, i + j);
}

/** Port of encoding/xml.Decoder (Strict, no CharsetReader, no namespace translation needed). */
export class Decodificador {
  constructor(bytes) {
    this.b = bytes;
    this.pos = 0;
    this.nextByte = -1;
    this.line = 1;
    this.err = null;
    this.buf = new Buf();
    this.needClose = false;
    this.toClose = null;
    this.pilha = []; // open element names (raw)
  }

  syntaxError(msg) { return new Erro(`XML syntax error on line ${this.line}: ${msg}`); }

  getc() {
    if (this.err) return null;
    let b;
    if (this.nextByte >= 0) { b = this.nextByte; this.nextByte = -1; } else {
      if (this.pos >= this.b.length) { this.err = EOF; return null; }
      b = this.b[this.pos++];
    }
    if (b === 0x0a) this.line++;
    return b;
  }

  mustgetc() {
    const b = this.getc();
    if (b === null && this.err === EOF) this.err = this.syntaxError('unexpected EOF');
    return b;
  }

  ungetc(b) {
    if (b === 0x0a) this.line--;
    this.nextByte = b;
  }

  space() {
    for (;;) {
      const b = this.getc();
      if (b === null) return;
      if (b !== 0x20 && b !== 0x0d && b !== 0x0a && b !== 0x09) { this.ungetc(b); return; }
    }
  }

  readName() {
    let b = this.mustgetc();
    if (b === null) return false;
    if (b < 0x80 && !isNameByte(b)) { this.ungetc(b); return false; }
    this.buf.push(b);
    for (;;) {
      b = this.mustgetc();
      if (b === null) return false;
      if (b < 0x80 && !isNameByte(b)) { this.ungetc(b); break; }
      this.buf.push(b);
    }
    return true;
  }

  name() {
    this.buf.reset();
    if (!this.readName()) return null;
    const b = this.buf.bytes();
    if (!isName(b)) {
      this.err = this.syntaxError(`invalid XML name: ${b.toString('latin1')}`);
      return null;
    }
    return b.toString('utf8');
  }

  nsname() {
    const s = this.name();
    if (s === null) return null;
    if (s.split(':').length - 1 > 1) return null;
    const k = s.indexOf(':');
    if (k < 0 || k === 0 || k === s.length - 1) return { space: '', local: s };
    return { space: s.slice(0, k), local: s.slice(k + 1) };
  }

  text(quoteChar, cdata) {
    let b0 = 0; let b1 = 0;
    let trunc = 0;
    const buf = this.buf;
    buf.reset();
    for (;;) {
      let b = this.getc();
      if (b === null) {
        if (cdata) {
          if (this.err === EOF) this.err = this.syntaxError('unexpected EOF in CDATA section');
          return null;
        }
        break;
      }
      if (quoteChar < 0 && b0 === 0x5d && b1 === 0x5d && b === 0x3e) {
        if (cdata) { trunc = 2; break; }
        this.err = this.syntaxError('unescaped ]]> not in CDATA section');
        return null;
      }
      if (b === 0x3c && !cdata) {
        if (quoteChar >= 0) {
          this.err = this.syntaxError('unescaped < inside quoted string');
          return null;
        }
        this.ungetc(0x3c);
        break;
      }
      if (quoteChar >= 0 && b === quoteChar) break;
      if (b === 0x26 && !cdata) {
        const before = buf.n;
        buf.push(0x26);
        let text = null;
        b = this.mustgetc();
        if (b === null) return null;
        if (b === 0x23) {
          buf.push(b);
          b = this.mustgetc();
          if (b === null) return null;
          let base = 10;
          if (b === 0x78) {
            base = 16;
            buf.push(b);
            b = this.mustgetc();
            if (b === null) return null;
          }
          const start = buf.n;
          while ((b >= 0x30 && b <= 0x39) || (base === 16 && ((b >= 0x61 && b <= 0x66) || (b >= 0x41 && b <= 0x46)))) {
            buf.push(b);
            b = this.mustgetc();
            if (b === null) return null;
          }
          if (b !== 0x3b) this.ungetc(b);
          else {
            const s = buf.bytes(start).toString('latin1');
            buf.push(0x3b);
            if (s.length > 0) {
              const n = BigInt(base === 16 ? `0x${s}` : s);
              if (n <= 0x10ffffn) {
                const cp = Number(n);
                text = cp >= 0xd800 && cp <= 0xdfff ? '�' : String.fromCodePoint(cp);
              }
            }
          }
        } else {
          this.ungetc(b);
          if (!this.readName()) {
            if (this.err) return null;
          }
          b = this.mustgetc();
          if (b === null) return null;
          if (b !== 0x3b) this.ungetc(b);
          else {
            const nome = buf.bytes(before + 1);
            buf.push(0x3b);
            if (isName(nome)) {
              text = { lt: '<', gt: '>', amp: '&', apos: "'", quot: '"' }[nome.toString('utf8')] ?? null;
            }
          }
        }
        if (text !== null) {
          buf.truncate(before);
          buf.pushStr(Buffer.from(text, 'utf8'));
          b0 = 0; b1 = 0;
          continue;
        }
        let ent = buf.bytes(before).toString('utf8');
        if (!ent.endsWith(';')) ent += ' (no semicolon)';
        this.err = this.syntaxError(`invalid character entity ${ent}`);
        return null;
      }
      if (b === 0x0d) buf.push(0x0a);
      else if (b1 === 0x0d && b === 0x0a) { /* skip \r\n */ } else buf.push(b);
      b0 = b1; b1 = b;
    }
    const data = buf.bytes(0, buf.n - trunc);
    for (let i = 0; i < data.length;) {
      const [r, size, ok] = decodeRune(data, i);
      if (!ok) { this.err = this.syntaxError('invalid UTF-8'); return null; }
      i += size;
      if (!isInCharacterRange(r)) { this.err = this.syntaxError(`illegal character code ${fmtU(r)}`); return null; }
    }
    return data;
  }

  rawToken() {
    if (this.err) return null;
    if (this.needClose) {
      this.needClose = false;
      return { tipo: 'end', name: this.toClose };
    }
    let b = this.getc();
    if (b === null) return null;
    if (b !== 0x3c) {
      this.ungetc(b);
      const data = this.text(-1, false);
      if (data === null) return null;
      return { tipo: 'chardata', data };
    }
    b = this.mustgetc();
    if (b === null) return null;
    if (b === 0x2f) {
      const name = this.nsname();
      if (name === null) {
        if (!this.err) this.err = this.syntaxError('expected element name after </');
        return null;
      }
      this.space();
      b = this.mustgetc();
      if (b === null) return null;
      if (b !== 0x3e) {
        this.err = this.syntaxError(`invalid characters between </${name.local} and >`);
        return null;
      }
      return { tipo: 'end', name };
    }
    if (b === 0x3f) {
      const target = this.name();
      if (target === null) {
        if (!this.err) this.err = this.syntaxError('expected target name after <?');
        return null;
      }
      this.space();
      this.buf.reset();
      let b0 = 0;
      for (;;) {
        b = this.mustgetc();
        if (b === null) return null;
        this.buf.push(b);
        if (b0 === 0x3f && b === 0x3e) break;
        b0 = b;
      }
      const data = this.buf.bytes(0, this.buf.n - 2);
      if (target === 'xml') {
        const content = data.toString('latin1');
        const ver = procInst('version', content);
        if (ver !== '' && ver !== '1.0') {
          this.err = new Erro(`xml: unsupported version ${quote(Buffer.from(ver, 'latin1').toString('utf8'))}; only version 1.0 is supported`);
          return null;
        }
        const enc = procInst('encoding', content);
        if (enc !== '' && enc !== 'utf-8' && enc !== 'UTF-8' && enc.toLowerCase() !== 'utf-8') {
          this.err = new Erro(`xml: encoding ${quote(Buffer.from(enc, 'latin1').toString('utf8'))} declared but Decoder.CharsetReader is nil`);
          return null;
        }
      }
      return { tipo: 'procinst', target, data };
    }
    if (b === 0x21) {
      b = this.mustgetc();
      if (b === null) return null;
      if (b === 0x2d) {
        b = this.mustgetc();
        if (b === null) return null;
        if (b !== 0x2d) {
          this.err = this.syntaxError('invalid sequence <!- not part of <!--');
          return null;
        }
        let b0 = 0; let b1 = 0;
        for (;;) {
          b = this.mustgetc();
          if (b === null) return null;
          if (b0 === 0x2d && b1 === 0x2d) {
            if (b !== 0x3e) {
              this.err = this.syntaxError('invalid sequence "--" not allowed in comments');
              return null;
            }
            break;
          }
          b0 = b1; b1 = b;
        }
        return { tipo: 'comment' };
      }
      if (b === 0x5b) {
        for (let i = 0; i < 6; i++) {
          b = this.mustgetc();
          if (b === null) return null;
          if (b !== 'CDATA['.charCodeAt(i)) {
            this.err = this.syntaxError('invalid <![ sequence');
            return null;
          }
        }
        const data = this.text(-1, true);
        if (data === null) return null;
        return { tipo: 'chardata', data };
      }
      // directive
      const buf = this.buf;
      buf.reset();
      buf.push(b);
      let inquote = 0;
      let depth = 0;
      for (;;) {
        b = this.mustgetc();
        if (b === null) return null;
        if (inquote === 0 && b === 0x3e && depth === 0) break;
        let handle = true;
        while (handle) {
          handle = false;
          buf.push(b);
          if (b === inquote) inquote = 0;
          else if (inquote !== 0) { /* nothing */ } else if (b === 0x27 || b === 0x22) inquote = b;
          else if (b === 0x3e && inquote === 0) depth--;
          else if (b === 0x3c && inquote === 0) {
            const s = '!--';
            let i = 0;
            for (; i < s.length; i++) {
              b = this.mustgetc();
              if (b === null) return null;
              if (b !== s.charCodeAt(i)) {
                for (let j = 0; j < i; j++) buf.push(s.charCodeAt(j));
                depth++;
                handle = true;
                break;
              }
            }
            if (handle) continue;
            buf.truncate(buf.n - 1);
            let b0 = 0; let b1 = 0;
            for (;;) {
              b = this.mustgetc();
              if (b === null) return null;
              if (b0 === 0x2d && b1 === 0x2d && b === 0x3e) break;
              b0 = b1; b1 = b;
            }
            buf.push(0x20);
          }
        }
      }
      return { tipo: 'directive', data: buf.bytes() };
    }
    this.ungetc(b);
    const name = this.nsname();
    if (name === null) {
      if (!this.err) this.err = this.syntaxError('expected element name after <');
      return null;
    }
    const attr = [];
    let empty = false;
    for (;;) {
      this.space();
      b = this.mustgetc();
      if (b === null) return null;
      if (b === 0x2f) {
        empty = true;
        b = this.mustgetc();
        if (b === null) return null;
        if (b !== 0x3e) {
          this.err = this.syntaxError('expected /> in element');
          return null;
        }
        break;
      }
      if (b === 0x3e) break;
      this.ungetc(b);
      const an = this.nsname();
      if (an === null) {
        if (!this.err) this.err = this.syntaxError('expected attribute name in element');
        return null;
      }
      this.space();
      b = this.mustgetc();
      if (b === null) return null;
      if (b !== 0x3d) {
        this.err = this.syntaxError('attribute name without = in element');
        return null;
      }
      this.space();
      b = this.mustgetc();
      if (b === null) return null;
      if (b !== 0x22 && b !== 0x27) {
        this.err = this.syntaxError('unquoted or missing attribute value in element');
        return null;
      }
      const data = this.text(b, false);
      if (data === null) return null;
      attr.push({ name: an, value: data.toString('utf8') });
    }
    if (empty) {
      this.needClose = true;
      this.toClose = name;
    }
    return { tipo: 'start', name, attr };
  }

  /** Decoder.Token: rawToken + element nesting checks. Throws ErroGo; returns null at EOF. */
  token() {
    const t = this.rawToken();
    if (t === null) {
      if (this.err === EOF) {
        if (this.pilha.length > 0) throw this.syntaxError('unexpected EOF');
        return null;
      }
      throw this.err;
    }
    if (t.tipo === 'start') this.pilha.push(t.name);
    else if (t.tipo === 'end') {
      const s = this.pilha.pop();
      const name = t.name;
      if (s === undefined) { this.err = this.syntaxError(`unexpected end element </${name.local}>`); throw this.err; }
      if (s.local !== name.local) { this.err = this.syntaxError(`element <${s.local}> closed by </${name.local}>`); throw this.err; }
      if (s.space !== name.space) {
        this.err = this.syntaxError(`element <${s.local}> in space ${s.space} closed by </${name.local}> in space ${name.space === '' ? '""' : name.space}`);
        throw this.err;
      }
    }
    return t;
  }

  skip() {
    let depth = 0;
    for (;;) {
      const t = this.token();
      if (t === null) throw new Erro('EOF');
      if (t.tipo === 'start') depth++;
      else if (t.tipo === 'end') {
        if (depth === 0) return;
        depth--;
      }
    }
  }
}

/** service.RejectDTDAndEntities: tokenizes everything, refusing DOCTYPE/ENTITY directives. */
export function rejeitarDTD(bytes) {
  const d = new Decodificador(bytes);
  for (;;) {
    const t = d.token();
    if (t === null) return;
    if (t.tipo === 'directive') {
      const dir = t.data.toString('utf8').toUpperCase();
      if (dir.includes('DOCTYPE') || dir.includes('ENTITY')) throw new ErroGo('XML contains DTD or entity declaration');
    }
  }
}

// ---- model (internal/domain/models/models.go) ----
// field kinds: s string, i int, f float64, pf *float64, pi *int; { t: 'st'|'ptr'|'slice', s: schema }
const st = (s) => ({ t: 'st', s });
const ptr = (s) => ({ t: 'ptr', s });
const slice = (s) => ({ t: 'slice', s });
const S = (campos, attrs = {}, extensoes) => ({
  campos, attrs, camposCorrigidos: extensoes ? { ...campos, ...extensoes } : campos,
});

// xEstProvReg is not in the Go model; it is read only for mode 'corrigido' (strings never fail).
const EndExt = S({ xCidade: ['XCidade', 's'], cPais: ['CPais', 's'], cEndPost: ['CEndPost', 's'], xEstProvReg: ['XEstProvReg', 's'] });
const Endereco = S({ xLgr: ['XLgr', 's'], nro: ['Nro', 's'], xCpl: ['XCpl', 's'], xBairro: ['XBairro', 's'], xMun: ['XMun', 's'], cMun: ['CMun', 's'], UF: ['UF', 's'], CEP: ['CEP', 's'] });
const EndNac = S({ xLgr: ['XLgr', 's'], nro: ['Nro', 's'], xCpl: ['XCpl', 's'], xBairro: ['XBairro', 's'], cMun: ['CMun', 's'], xMun: ['XMun', 's'], UF: ['UF', 's'], CEP: ['CEP', 's'] });
const EnderecoTomador = S({ xLgr: ['XLgr', 's'], nro: ['Nro', 's'], xCpl: ['XCpl', 's'], xBairro: ['XBairro', 's'], endNac: ['EndNac', ptr(EndNac)], endExt: ['EndExt', ptr(EndExt)] });
const EnderecoDPS = S({ xLgr: ['XLgr', 's'], nro: ['Nro', 's'], xCpl: ['XCpl', 's'], xBairro: ['XBairro', 's'], endNac: ['EndNac', ptr(Endereco)], endExt: ['EndExt', ptr(EndExt)] });
const Emitente = S({ CNPJ: ['CNPJ', 's'], CPF: ['CPF', 's'], NIF: ['NIF', 's'], cNaoNIF: ['CNaoNIF', 'i'], IM: ['IM', 's'], xNome: ['XNome', 's'], xFant: ['XFant', 's'], fone: ['Fone', 's'], email: ['Email', 's'], enderNac: ['EnderNac', st(Endereco)], enderExt: ['EnderExt', ptr(EndExt)] });
const Tomador = S({ CNPJ: ['CNPJ', 's'], CPF: ['CPF', 's'], NIF: ['NIF', 's'], cNaoNIF: ['CNaoNIF', 'i'], IM: ['IM', 's'], xNome: ['XNome', 's'], fone: ['Fone', 's'], email: ['Email', 's'], end: ['End', ptr(EnderecoTomador)] });
const Interm = S({ CNPJ: ['CNPJ', 's'], CPF: ['CPF', 's'], NIF: ['NIF', 's'], cNaoNIF: ['CNaoNIF', 'i'], IM: ['IM', 's'], xNome: ['XNome', 's'], fone: ['Fone', 's'], email: ['Email', 's'], end: ['End', st(EnderecoDPS)] });
const Destinatario = S({ CNPJ: ['CNPJ', 's'], CPF: ['CPF', 's'], NIF: ['NIF', 's'], xNome: ['XNome', 's'], fone: ['Fone', 's'], email: ['Email', 's'], end: ['End', ptr(EnderecoTomador)] });
const RegTrib = S({ opSimpNac: ['OpSimpNac', 'i'], regApTribSN: ['RegApTribSN', 'i'], regEspTrib: ['RegEspTrib', 'i'] });
const Prestador = S({ regTrib: ['RegTrib', st(RegTrib)] });
const LocPrest = S({ cLocPrestacao: ['CLocPrestacao', 's'], cPaisPrestacao: ['CPaisPrestacao', 's'], UF: ['UF', 's'], pais: ['Pais', 's'] });
const CServ = S({ cTribNac: ['CTribNac', 's'], cTribMun: ['CTribMun', 's'], xDescServ: ['XDescServ', 's'], cNBS: ['CNBS', 's'] });
const Obra = S({ cObra: ['CObra', 's'], inscImobFisc: ['InscImobFisc', 's'] });
const ItemPed = S({ xItemPed: ['XItemPed', 's'] });
const InfoCompl = S({ xInfComp: ['XInfComp', 's'], idDocTec: ['IdDocTec', 's'], docRef: ['DocRef', 's'], xPed: ['XPed', 's'], xOutInf: ['XOutInf', 's'], gItemPed: ['GItemPed', slice(ItemPed)] });
const AtvEvento = S({ idAtvEvt: ['IdAtvEvt', 's'] });
const Servico = S({ cServ: ['CServ', st(CServ)], obra: ['Obra', st(Obra)], infoCompl: ['InfoCompl', st(InfoCompl)], locPrest: ['LocPrest', st(LocPrest)], atvEvento: ['AtvEvento', st(AtvEvento)] });
const Subst = S({ chSubstda: ['ChSubstda', 's'] });
const Valores = S({ vLiq: ['VLiq', 'f'], vBC: ['VBC', 'f'], vISSQN: ['VISSQN', 'f'], pAliqAplic: ['PAliqAplic', 'pf'], vCalcBM: ['VCalcBM', 'f'], tpBM: ['TpBM', 'i'], vCalcDR: ['VCalcDR', 'f'], vTotalRet: ['VTotalRet', 'f'] }, {}, {
  vCalcAjusteBCISSQN: ['VCalcAjusteBCISSQN', 'pf'],
});
const ExigSusp = S({ tpSusp: ['TpSusp', 'i'], nProcesso: ['NProcesso', 's'] });
// pRedBCBM is not in the Go model (read for mode 'corrigido'); kept as text so that 'fiel' can never fail on it.
const BM = S({ nBM: ['NBM', 's'], vRedBCBM: ['VRedBCBM', 'f'], pRedBCBM: ['PRedBCBMTexto', 's'] });
const TribMun = S({ tribISSQN: ['TribISSQN', 'i'], tpRetISSQN: ['TpRetISSQN', 'i'], cPaisResult: ['CPaisResult', 's'], tpImunidade: ['TpImunidade', 'i'], exigSusp: ['ExigSusp', st(ExigSusp)], BM: ['BM', st(BM)] });
const PisCofins = S({ vBCPisCofins: ['VBCPisCofins', 'f'], vCofins: ['VCofins', 'f'], vPis: ['VPis', 'f'], tpRetPisCofins: ['TpRetPisCofins', 'i'] });
const TribFed = S({ vRetIRRF: ['VRetIRRF', 'f'], vRetCSLL: ['VRetCSLL', 'f'], vRetCP: ['VRetCP', 'f'], piscofins: ['PisCofins', ptr(PisCofins)] });
const VTotTrib = S({ vTotTribFed: ['VTotTribFed', 'f'], vTotTribEst: ['VTotTribEst', 'f'], vTotTribMun: ['VTotTribMun', 'f'] });
const PTotTrib = S({ pTotTribFed: ['PTotTribFed', 'f'], pTotTribEst: ['PTotTribEst', 'f'], pTotTribMun: ['PTotTribMun', 'f'] });
const TotTrib = S({ vTotTrib: ['VTotTrib', st(VTotTrib)], pTotTrib: ['PTotTrib', st(PTotTrib)] });
const Trib = S({ tribMun: ['TribMun', ptr(TribMun)], tribFed: ['TribFed', ptr(TribFed)], totTrib: ['TotTrib', st(TotTrib)] });
const ValoresDPS = S({
  vServPrest: ['VServPrest', st(S({ vServ: ['VServ', 'f'] }))],
  vDescCondIncond: ['VDescCondIncond', st(S({ vDescCond: ['VDescCond', 'f'], vDescIncond: ['VDescIncond', 'f'] }))],
  vDedRed: ['VDedRed', st(S({ pDR: ['PDR', 'f'], vDR: ['VDR', 'f'] }))],
  trib: ['Trib', st(Trib)],
}, {}, {
  vAjusteBC: ['VAjusteBC', ptr(S({ vAjusteBCISSQN: ['VAjusteBCISSQN', 'pf'] }))],
});
const GIBSCBS = S({ CST: ['CST', 's'], cClassTrib: ['CClassTrib', 's'] });
const TribIBSCBS = S({ gIBSCBS: ['GIBSCBS', st(GIBSCBS)] }, {}, GIBSCBS.campos);
const ValoresIBSCBS = S({ trib: ['Trib', st(TribIBSCBS)] });
const Imovel = S({ inscImobFisc: ['InscImobFisc', 's'] });
const IBSCBSDPS = S({ finNFSe: ['FinNFSe', 'pi'], cIndOp: ['CIndOp', 's'], imovel: ['Imovel', ptr(Imovel)], dest: ['Dest', ptr(Destinatario)], valores: ['Valores', st(ValoresIBSCBS)] });
const AliqIBSUF = S({ pIBSUF: ['PIBSUF', 'pf'], pAliqEfetUF: ['PAliqEfetUF', 'pf'], pRedAliqUF: ['PRedAliqUF', 'pf'] });
const AliqIBSMun = S({ pIBSMun: ['PIBSMun', 'pf'], pAliqEfetMun: ['PAliqEfetMun', 'pf'], pRedAliqMun: ['PRedAliqMun', 'pf'] });
const AliqCBS = S({ pCBS: ['PCBS', 'pf'], pAliqEfetCBS: ['PAliqEfetCBS', 'pf'], pRedAliqCBS: ['PRedAliqCBS', 'pf'] });
const ValoresIBSCBSResp = S({ vBC: ['VBC', 'f'], vCalcReeRepRes: ['VCalcReeRepRes', 'f'], uf: ['UF', st(AliqIBSUF)], mun: ['Mun', st(AliqIBSMun)], fed: ['Fed', st(AliqCBS)] }, {}, {
  vCalcAjusteBCIBSCBS: ['VCalcAjusteBCIBSCBS', 'pf'],
  vCalcAjusteBCLocImoveis: ['VCalcAjusteBCLocImoveis', 'pf'],
});
const GIBSTot = S({ vIBSTot: ['VIBSTot', 'f'], gIBSMunTot: ['GIBSMunTot', st(S({ vIBSMun: ['VIBSMun', 'pf'] }))], gIBSUFTot: ['GIBSUFTot', st(S({ vIBSUF: ['VIBSUF', 'pf'] }))] });
const TotCIBS = S({ gIBS: ['GIBS', st(GIBSTot)], gCBS: ['GCBS', st(S({ vCBS: ['VCBS', 'f'] }))], vTotNF: ['VTotNF', 'f'] });
const IBSCBS = S({ xLocalidadeIncid: ['XLocalidadeIncid', 's'], uf: ['UF', 's'], cLocalidadeIncid: ['CLocalidadeIncid', 's'], valores: ['Valores', st(ValoresIBSCBSResp)], totCIBS: ['TotCIBS', st(TotCIBS)] });
const InfDPS = S({
  nDPS: ['NDPS', 's'], serie: ['Serie', 's'], dhEmi: ['DhEmi', 's'], dCompet: ['DCompet', 's'], cLocEmi: ['CLocEmi', 's'], xUFEmi: ['XUFEmi', 's'],
  tpEmit: ['TpEmit', 'i'], tpAmb: ['TpAmb', 'i'], prest: ['Prest', ptr(Prestador)], toma: ['Toma', ptr(Tomador)], interm: ['Interm', ptr(Interm)],
  serv: ['Serv', st(Servico)], valores: ['Valores', st(ValoresDPS)], subst: ['Subst', st(Subst)], IBSCBS: ['IBSCBS', ptr(IBSCBSDPS)],
}, { Id: 'Id' }, { finNFSe: ['FinNFSe', 'pi'] });
const DPS = S({ infDPS: ['InfDPS', st(InfDPS)] });
const InfNFSe = S({
  dhProc: ['DhProc', 's'], nNFSe: ['NNFSe', 's'], ambGer: ['AmbGer', 's'], cStat: ['CStat', 's'], xLocEmi: ['XLocEmi', 's'], cLocIncid: ['CLocIncid', 's'],
  xLocIncid: ['XLocIncid', 's'], xUFIncid: ['XUFIncid', 's'], xPaisIncid: ['XPaisIncid', 's'], xTribNac: ['XTribNac', 's'], xTribMun: ['XTribMun', 's'],
  xLocPrestacao: ['XLocPrestacao', 's'], cPaisPrestacao: ['CPaisPrestacao', 's'], DPS: ['DPS', st(DPS)], emit: ['Emit', st(Emitente)],
  valores: ['Valores', st(Valores)], IBSCBS: ['IBSCBS', ptr(IBSCBS)],
}, { Id: 'Id', situacao: 'Situacao', qrcode: 'Qrcode' });
// NFSe: untagged fields are matched by their Go field name (encoding/xml default).
const NFSe = S({
  MarcaDagua: ['MarcaDagua', 's'], ExibicaoDescServ: ['ExibicaoDescServ', 's'], ExibicaoCompl: ['ExibicaoCompl', 's'],
  ExibicaoLinhaTributos: ['ExibicaoLinhaTributos', 's'], VExclusoesReducoesBC: ['VExclusoesReducoesBC', 'f'],
  TextoDescServOriginal: ['TextoDescServOriginal', 's'], TextoComplOriginal: ['TextoComplOriginal', 's'], infNFSe: ['InfNFSe', st(InfNFSe)],
}, { versao: 'Versao' });

/** Zero value of a struct schema. */
function zero(schema, corrigido = false) {
  const o = {};
  for (const [campo, tipo] of Object.values(corrigido ? schema.camposCorrigidos : schema.campos)) {
    if (tipo === 's') o[campo] = '';
    else if (tipo === 'i' || tipo === 'f') o[campo] = 0;
    else if (tipo === 'pf' || tipo === 'pi') o[campo] = null;
    else if (tipo.t === 'st') o[campo] = zero(tipo.s, corrigido);
    else if (tipo.t === 'ptr') o[campo] = null;
    else o[campo] = [];
  }
  for (const campo of Object.values(schema.attrs)) o[campo] = '';
  return o;
}

function lerEscalar(d) {
  const partes = [];
  for (;;) {
    const t = d.token();
    if (t === null) throw new Erro('EOF');
    if (t.tipo === 'start') d.skip();
    else if (t.tipo === 'end') break;
    else if (t.tipo === 'chardata') partes.push(t.data);
  }
  return Buffer.concat(partes);
}

/** reflect copyValue for the scalar kinds of the model. */
function converter(tipo, dados) {
  const s = dados.toString('utf8');
  if (tipo === 's') return s;
  if (dados.length === 0) return 0;
  const limpo = trimSpace(s);
  return tipo === 'i' || tipo === 'pi' ? parseInt64(limpo) : parseFloat64(limpo);
}

function unmarshalStruct(d, obj, schema, start, corrigido) {
  const campos = corrigido ? schema.camposCorrigidos : schema.campos;
  for (const a of start.attr) {
    const campo = schema.attrs[a.name.local];
    if (campo) obj[campo] = a.value;
  }
  for (;;) {
    const t = d.token();
    if (t === null) throw new Erro('EOF');
    if (t.tipo === 'end') return;
    if (t.tipo !== 'start') continue;
    const def = campos[t.name.local];
    if (!def) { d.skip(); continue; }
    const [campo, tipo] = def;
    if (typeof tipo === 'string') {
      obj[campo] = converter(tipo, lerEscalar(d));
    } else if (tipo.t === 'st') {
      unmarshalStruct(d, obj[campo], tipo.s, t, corrigido);
    } else if (tipo.t === 'ptr') {
      if (obj[campo] === null) obj[campo] = zero(tipo.s, corrigido);
      unmarshalStruct(d, obj[campo], tipo.s, t, corrigido);
    } else {
      const novo = zero(tipo.s, corrigido);
      unmarshalStruct(d, novo, tipo.s, t, corrigido);
      obj[campo].push(novo);
    }
  }
}

/** xml.Unmarshal(data, &models.NFSe{MarcaDagua: marcaDagua}) */
export function unmarshalNFSe(bytes, marcaDagua, { corrigido = false } = {}) {
  const d = new Decodificador(bytes);
  let start;
  for (;;) {
    const t = d.token();
    if (t === null) throw new Erro('EOF');
    if (t.tipo === 'start') { start = t; break; }
  }
  if (start.name.local !== 'NFSe') throw new Erro(`expected element type <NFSe> but have <${start.name.local}>`);
  const nota = zero(NFSe, corrigido);
  nota.MarcaDagua = marcaDagua;
  nota.XMLName = { space: start.name.space, local: start.name.local };
  unmarshalStruct(d, nota, NFSe, start, corrigido);
  return nota;
}

export const MODELO = { NFSe, zero };
