// Page content stream with the exact operator text of folio v0.10.1 (content/stream.go and the
// document.Page helpers AddText/AddLine/AddRect/AddRectFilled/AddImage; Apache-2.0).
// The stream is kept as a "binary string" (char codes 0-255 = WinAnsi bytes).
import { formatNum } from './gostr.js';
import { winAnsi } from './fonte.js';

/** core.EscapeLiteralString over a byte string. */
export function escaparLiteral(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x5c) out += '\\\\';
    else if (c === 0x28) out += '\\(';
    else if (c === 0x29) out += '\\)';
    else if (c === 0x0a) out += '\\n';
    else if (c === 0x0d) out += '\\r';
    else if (c === 0x09) out += '\\t';
    else if (c <= 0x1f) out += `\\${c.toString(8).padStart(3, '0')}`;
    else out += s[i];
  }
  return out;
}

export class Stream {
  constructor() { this.partes = []; this.tamanho = 0; }

  writeln(linha) {
    if (this.tamanho > 0) { this.partes.push('\n'); this.tamanho += 1; }
    this.partes.push(linha);
    this.tamanho += linha.length;
  }

  appendBytes(dados) {
    if (dados.length === 0) return;
    if (this.tamanho > 0) { this.partes.push('\n'); this.tamanho += 1; }
    this.partes.push(dados);
    this.tamanho += dados.length;
  }

  texto() { return this.partes.join(''); }

  bytes() { return Buffer.from(this.texto(), 'latin1'); }

  beginText() { this.writeln('BT'); }
  endText() { this.writeln('ET'); }
  setFont(nome, size) { this.writeln(`/${nome} ${formatNum(size)} Tf`); }
  moveText(tx, ty) { this.writeln(`${formatNum(tx)} ${formatNum(ty)} Td`); }
  showText(bytes) { this.writeln(`(${escaparLiteral(bytes)}) Tj`); }
  saveState() { this.writeln('q'); }
  restoreState() { this.writeln('Q'); }
  concatMatrix(a, b, c, d, e, f) { this.writeln(`${formatNum(a)} ${formatNum(b)} ${formatNum(c)} ${formatNum(d)} ${formatNum(e)} ${formatNum(f)} cm`); }
  setTextMatrix(a, b, c, d, e, f) { this.writeln(`${formatNum(a)} ${formatNum(b)} ${formatNum(c)} ${formatNum(d)} ${formatNum(e)} ${formatNum(f)} Tm`); }
  setLineWidth(w) { this.writeln(`${formatNum(w)} w`); }
  setExtGState(nome) { this.writeln(`/${nome} gs`); }
  moveTo(x, y) { this.writeln(`${formatNum(x)} ${formatNum(y)} m`); }
  lineTo(x, y) { this.writeln(`${formatNum(x)} ${formatNum(y)} l`); }
  rectangle(x, y, w, h) { this.writeln(`${formatNum(x)} ${formatNum(y)} ${formatNum(w)} ${formatNum(h)} re`); }
  stroke() { this.writeln('S'); }
  fill() { this.writeln('f'); }
  setStrokeColorRGB(r, g, b) { this.writeln(`${formatNum(r)} ${formatNum(g)} ${formatNum(b)} RG`); }
  setFillColorRGB(r, g, b) { this.writeln(`${formatNum(r)} ${formatNum(g)} ${formatNum(b)} rg`); }
  doXObject(nome) { this.writeln(`/${nome} Do`); }
}

/** document.Page subset: resource registration order + drawing helpers. */
export class Pagina {
  constructor(largura, altura) {
    this.largura = largura;
    this.altura = altura;
    this.fontes = []; // [{ nome: 'F1', fonte }]
    this.imagens = []; // [{ nome: 'Im1', imagem }]
    this.extGStates = []; // [{ nome: 'GS1', opacidade }]
    this.stream = null;
  }

  garantirStream() { if (!this.stream) this.stream = new Stream(); }

  recursoFonte(fonte) {
    const achada = this.fontes.find((x) => x.fonte.nome === fonte.nome);
    if (achada) return achada.nome;
    const nome = `F${this.fontes.length + 1}`;
    this.fontes.push({ nome, fonte });
    return nome;
  }

  recursoImagem(imagem) {
    const achada = this.imagens.find((x) => x.imagem === imagem);
    if (achada) return achada.nome;
    const nome = `Im${this.imagens.length + 1}`;
    this.imagens.push({ nome, imagem });
    return nome;
  }

  addText(texto, fonte, size, x, y) {
    const nome = this.recursoFonte(fonte);
    this.garantirStream();
    const s = this.stream;
    s.beginText();
    s.setFont(nome, size);
    s.moveText(x, y);
    s.showText(winAnsi(texto));
    s.endText();
  }

  addLine(x1, y1, x2, y2, w, cor) {
    this.garantirStream();
    const s = this.stream;
    s.saveState();
    s.setLineWidth(w);
    s.setStrokeColorRGB(cor[0], cor[1], cor[2]);
    s.moveTo(x1, y1);
    s.lineTo(x2, y2);
    s.stroke();
    s.restoreState();
  }

  addRect(x, y, w, h, espessura, cor) {
    this.garantirStream();
    const s = this.stream;
    s.saveState();
    s.setLineWidth(espessura);
    s.setStrokeColorRGB(cor[0], cor[1], cor[2]);
    s.rectangle(x, y, w, h);
    s.stroke();
    s.restoreState();
  }

  addRectFilled(x, y, w, h, cor) {
    this.garantirStream();
    const s = this.stream;
    s.saveState();
    s.setFillColorRGB(cor[0], cor[1], cor[2]);
    s.rectangle(x, y, w, h);
    s.fill();
    s.restoreState();
  }

  addImage(imagem, x, y, w, h) {
    const nome = this.recursoImagem(imagem);
    this.garantirStream();
    const s = this.stream;
    s.saveState();
    s.concatMatrix(w, 0, 0, h, x, y);
    s.doXObject(nome);
    s.restoreState();
  }
}
