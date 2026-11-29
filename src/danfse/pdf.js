// Minimal PDF writer reproducing folio v0.10.1 document.Writer output for the DANFSe page
// (WriteOptions{Deterministic: true}): PDF 1.7, classic xref, no /Info, /ID = MD5 of the
// serialized objects, streams compressed with Go's zlib level 9 (./flate.js).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { zlibGo } from './flate.js';
import { formatReal } from './gostr.js';

const asset = (f) => readFileSync(new URL(`../../data/danfse/${f}`, import.meta.url));
// Logo NFS-e (internal/renderer/assets/logo-nfse.png of the official generator, 1920x389 RGBA):
// the exact zlib streams folio writes for its RGB pixels and its alpha channel (SMask).
const LOGO = { largura: 1920, altura: 389, rgb: asset('logo-rgb.flate'), smask: asset('logo-smask.flate') };
export const IMAGEM_LOGO = LOGO;

const latin1 = (s) => Buffer.from(s, 'latin1');

function objetoStream(dict, dados) {
  return Buffer.concat([latin1(`<< ${dict} /Length ${dados.length} >>\nstream\n`), dados, latin1('\nendstream')]);
}

/**
 * Serializes the single-page document.
 * pagina: { largura, altura, fontes: [{nome, fonte}], imagens: [{nome, imagem}], extGStates: [{nome, opacidade}] }
 * conteudo: Buffer with the uncompressed content stream.
 */
export function serializarPdf(pagina, conteudo) {
  const corpos = []; // index = object number - 1
  const add = (b) => { corpos.push(b); return corpos.length; };
  const ref = (n) => `${n} 0 R`;

  const catalogo = add(null);
  const paginas = add(null);
  const recFontes = pagina.fontes.map((f) => `/${f.nome} ${ref(add(latin1(`<< /Type /Font /Subtype /Type1 /BaseFont /${f.fonte.nome} /Encoding /WinAnsiEncoding >>`)))}`);
  const recImagens = pagina.imagens.map((im) => {
    const img = im.imagem;
    const smask = add(objetoStream(`/Type /XObject /Subtype /Image /Width ${img.largura} /Height ${img.altura} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, img.smask));
    const n = add(objetoStream(`/Type /XObject /Subtype /Image /Width ${img.largura} /Height ${img.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${ref(smask)} /Filter /FlateDecode`, img.rgb));
    return `/${im.nome} ${ref(n)}`;
  });
  const recGS = pagina.extGStates.map((gs) => `/${gs.nome} ${ref(add(latin1(`<< /Type /ExtGState /ca ${formatReal(gs.opacidade)} /CA ${formatReal(gs.opacidade)} >>`)))}`);
  let recursos = '';
  if (recFontes.length) recursos += ` /Font << ${recFontes.join(' ')} >>`;
  if (recImagens.length) recursos += ` /XObject << ${recImagens.join(' ')} >>`;
  if (recGS.length) recursos += ` /ExtGState << ${recGS.join(' ')} >>`;
  const contents = add(objetoStream('/Filter /FlateDecode', zlibGo(conteudo)));
  const page = add(latin1(`<< /Type /Page /Parent ${ref(paginas)} /MediaBox [0 0 ${formatReal(pagina.largura)} ${formatReal(pagina.altura)}] /Resources <<${recursos} >> /Contents ${ref(contents)} >>`));
  corpos[catalogo - 1] = latin1(`<< /Type /Catalog /Pages ${ref(paginas)} >>`);
  corpos[paginas - 1] = latin1(`<< /Type /Pages /Count 1 /Kids [${ref(page)}] >>`);

  const cabecalho = latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
  const partes = [];
  const offsets = [];
  let pos = cabecalho.length;
  corpos.forEach((corpo, i) => {
    const b = Buffer.concat([latin1(`${i + 1} 0 obj\n`), corpo, latin1('\nendobj\n')]);
    offsets.push(pos);
    partes.push(b);
    pos += b.length;
  });
  const objetos = Buffer.concat(partes);
  const id = createHash('md5').update(objetos).digest('hex').toUpperCase();
  let xref = `xref\n0 ${corpos.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) xref += `${String(o).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Root ${ref(catalogo)} /ID [<${id}> <${id}>] /Size ${corpos.length + 1} >>\nstartxref\n${pos}\n%%EOF\n`;
  return Buffer.concat([cabecalho, objetos, latin1(xref)]);
}
