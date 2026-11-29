// DANFSe generator: Node port of ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0 (Go, MIT),
// which turns an NFS-e (padrão nacional) XML into the DANFSe PDF defined by NT-008 v1.02.
//   modo 'fiel'      → byte-for-byte the PDF of the official generator (bugs included);
//   modo 'corrigido' → same layout with the deviations documented in src/danfse/CORRECOES.md.
// No dependencies: the PDF objects, Go's zlib (level 9), folio's text metrics/QR encoder and
// Go's encoding/xml semantics are reimplemented in this folder.
import { apresentar } from './apresentacao.js';
import { catalogoCorrigido, catalogoFiel } from './catalogo.js';
import { ErroGo } from './gostr.js';
import { serializarPdf } from './pdf.js';
import { MAX_XML, preparar } from './preparacao.js';
import { renderizar } from './renderizador.js';

export { ErroGo, MAX_XML };
export const MODOS = ['fiel', 'corrigido'];
/** Version of the official generator this port follows (tag 1.0.0 in NOTICE §1.3). */
export const VERSAO_GERADOR_DANFSE = '1.0.0';

/**
 * gerarDanfse(xml, { stc = 0, canhoto = true, modo = 'fiel' }) → Buffer (application/pdf)
 *   xml: Buffer or string with the NFS-e XML (root element NFSe);
 *   stc: 0 válida, 1 substituída (marca d'água "SUBSTITUÍDA"), 2 cancelada ("CANCELADA").
 * Invalid input throws ErroGo with the official generator's message (err.status = 400).
 */
export function gerarDanfse(xml, { stc = 0, canhoto = true, modo = 'fiel' } = {}) {
  if (![0, 1, 2].includes(stc)) throw new ErroGo('parâmetro stc inválido: deve ser 0, 1 ou 2');
  if (!MODOS.includes(modo)) throw new ErroGo("modo inválido: deve ser 'fiel' ou 'corrigido'");
  const corrigido = modo === 'corrigido';
  const nota = preparar(xml, { stc, catalogo: corrigido ? catalogoCorrigido() : catalogoFiel(), corrigido });
  const doc = apresentar(nota, { corrigido });
  doc.Canhoto.Visivel = canhoto !== false;
  const pagina = renderizar(doc, { corrigido });
  return serializarPdf(pagina, pagina.stream.bytes());
}
