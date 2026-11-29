// DANFSe generator route, with the HTTP contract of the official service (cmd/danfse, Echo v5):
//   POST /api/danfse?stc=0|1|2&canhoto=true|false[&modo=fiel|corrigido]   body: raw NFS-e XML
//   200 application/pdf, Content-Disposition: attachment; filename="danfse.pdf"
//   errors {"sucesso":false,"mensagem":"..."} — 400 (validation/XML), 413 (Content-Length > 5 MiB),
//   500 "Internal Server Error" (a panic in the official code, e.g. NaN/Inf amounts).
// `modo` is our extension (default 'fiel' = byte-identical to the official PDF). Nothing is stored.
import { ErroHttp } from '../http/roteador.js';
import { ErroGo, gerarDanfse, MAX_XML } from './index.js';
import { atoi, decodeGo, toLower, trimSpace } from './gostr.js';

/** Echo's c.JSON: encoding/json with HTML escaping, followed by a newline. */
function jsonGo(obj) {
  return `${JSON.stringify(obj)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}\n`;
}

const erro = (status, mensagem) => ({ status, body: jsonGo({ sucesso: false, mensagem }), tipo: 'application/json' });

/** controller.resolverSituacao */
function situacao(q) {
  const stc = q.get('stc') ?? '';
  if (stc === '') return 0;
  const v = atoi(stc);
  if (v === null || ![0, 1, 2].includes(v)) throw new ErroGo('parâmetro stc inválido: deve ser 0, 1 ou 2');
  return v;
}

/** controller.resolverCanhoto */
function canhoto(q) {
  const v = q.get('canhoto') ?? '';
  if (v === '') return true;
  const m = toLower(v);
  if (m === 'true') return true;
  if (m === 'false') return false;
  throw new ErroGo('parâmetro canhoto inválido: deve ser true ou false');
}

function modo(q) {
  const v = q.get('modo') ?? '';
  if (v === '' || v === 'fiel') return 'fiel';
  if (v === 'corrigido') return 'corrigido';
  throw new ErroGo('parâmetro modo inválido: deve ser fiel ou corrigido');
}

export async function tratarDanfse(ctx) {
  // BodyLimit middleware: declared size checked before the handler runs
  if (Number(ctx.req.headers['content-length'] ?? 0) > MAX_XML) {
    ctx.req.resume?.();
    return erro(413, 'Request Entity Too Large');
  }
  let opcoes;
  try {
    opcoes = { stc: situacao(ctx.query), canhoto: canhoto(ctx.query), modo: modo(ctx.query) };
  } catch (e) {
    ctx.req.resume?.();
    if (e instanceof ErroGo) return erro(400, e.message);
    throw e;
  }
  let xml;
  try {
    xml = await ctx.corpo(MAX_XML);
  } catch (e) {
    // body longer than the limit without Content-Length: io.ReadAll fails inside the handler → 400
    if (e instanceof ErroHttp && e.status === 413) return erro(400, 'Request Entity Too Large');
    throw e;
  }
  if (trimSpace(decodeGo(xml)) === '') return erro(400, 'Xml não informado.');
  try {
    const pdf = gerarDanfse(xml, opcoes);
    return { status: 200, body: pdf, tipo: 'application/pdf', headers: { 'content-disposition': 'attachment; filename="danfse.pdf"' } };
  } catch (e) {
    if (e instanceof ErroGo) return erro(400, e.message);
    return erro(500, 'Internal Server Error');
  }
}

export function moduloDanfse() {
  return {
    id: 'danfse',
    registrar(r) {
      r.post('/api/danfse', tratarDanfse);
    },
  };
}

/** Same as moduloDanfse().registrar(roteador). */
export function registrar(roteador) {
  moduloDanfse().registrar(roteador);
}
