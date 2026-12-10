// Port of internal/service/{danfse_preparation.go,danfse_tax_totals.go,xml_security.go} and
// internal/domain/utils/utils_string (ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0, MIT):
// input limits, ampersand repair, DTD/ENTITY refusal, XML unmarshal, QR URL, municipality
// enrichment, "Exclusões e Reduções da BC" and the texts of the description / complementary block.
import { atoi, decodeGo, ErroGo, queryEscape, runeCount, runePrefix, trimRight, trimSpace } from './gostr.js';
import { formatarMoeda, formatarPercentual } from './formatos.js';
import { rejeitarDTD, unmarshalNFSe } from './xml.js';

export const MAX_XML = 5 * 1024 * 1024;
export const MAX_XML_TETO = 32 * 1024 * 1024; // MaxXMLInputSizeLimit
const MAX_DESCRICAO = 1300;
const MAX_INFO_COMPL = 2000;
const CONSULTA_PUBLICA = 'https://www.nfse.gov.br';

export const MARCA_DAGUA = { 0: '', 1: 'SUBSTITUÍDA', 2: 'CANCELADA' };

/** utils_strings.SanitizarAmpersand (byte level). */
export function sanitizarAmpersand(bytes) {
  if (!bytes.includes(0x26)) return bytes;
  const s = bytes.toString('latin1');
  const re = /&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);/y;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) === 0x26) {
      re.lastIndex = i;
      if (!re.test(s)) { out += '&amp;'; continue; }
    }
    out += s[i];
  }
  return Buffer.from(out, 'latin1');
}

/** utils_strings.TruncarComReticencias */
export function truncarComReticencias(texto, maxConteudo) {
  if (runeCount(texto) <= maxConteudo) return texto;
  return `${trimRight(runePrefix(texto, Math.max(maxConteudo, 0)), ' \n')}...`;
}

function truncarTextoComplPreservandoTotais(textoBase, linhaTributos, limite) {
  if (textoBase === '') return linhaTributos;
  if (runeCount(textoBase) <= limite - 3) return linhaTributos === '' ? textoBase : `${textoBase} | ${linhaTributos}`;
  const descricao = `${trimRight(runePrefix(textoBase, Math.max(limite - 3, 0)), ' \n')}...`;
  return linhaTributos === '' ? descricao : `${descricao} | ${linhaTributos}`;
}

function montarTextoCompl(nota) {
  const dps = nota.InfNFSe.DPS.InfDPS;
  let inscImob = trimSpace(dps.Serv.Obra.InscImobFisc);
  if (inscImob === '' && dps.IBSCBS?.Imovel) inscImob = trimSpace(dps.IBSCBS.Imovel.InscImobFisc);
  const itens = dps.Serv.InfoCompl.GItemPed.map((x) => trimSpace(x.XItemPed)).filter((v) => v !== '');
  const grupos = [
    [['Inf. Cont.:', trimSpace(dps.Serv.InfoCompl.XInfComp)]],
    [['NFS-e Subst.:', trimSpace(dps.Subst.ChSubstda)]],
    [['Doc. Ref.:', trimSpace(dps.Serv.InfoCompl.DocRef)]],
    [['Cod. Obra:', trimSpace(dps.Serv.Obra.CObra)], ['Insc. Imob.:', inscImob]],
    [['Cod. Evt.:', trimSpace(dps.Serv.AtvEvento.IdAtvEvt)]],
    [['Doc. Tec.:', trimSpace(dps.Serv.InfoCompl.IdDocTec)]],
    [['Núm. Ped.:', trimSpace(dps.Serv.InfoCompl.XPed)], ['Item Ped.:', itens.join(', ')], ['Inf. A. T. Mun.:', trimSpace(dps.Serv.InfoCompl.XOutInf)]],
  ];
  const partes = [];
  for (const grupo of grupos) for (const [rotulo, valor] of grupo) if (valor !== '') partes.push(`${rotulo} ${valor}`);
  return partes.join(' | ');
}

/** montarLinhaTotaisTributos (Lei 12.741/2012). */
export function montarLinhaTotaisTributos(nota) {
  const t = nota.InfNFSe.DPS.InfDPS.Valores.Trib.TotTrib;
  const v = t.VTotTrib;
  const cab = 'Totais aproximados dos Tributos cfe. Lei nº 12.741/2012: ';
  if (v.VTotTribFed > 0 || v.VTotTribEst > 0 || v.VTotTribMun > 0) {
    return `${cab}Federais: ${formatarMoeda(v.VTotTribFed)}; Estaduais: ${formatarMoeda(v.VTotTribEst)}; Municipais: ${formatarMoeda(v.VTotTribMun)};`;
  }
  const p = t.PTotTrib;
  if (p.PTotTribFed > 0 || p.PTotTribEst > 0 || p.PTotTribMun > 0) {
    return `${cab}Federais: ${formatarPercentual(p.PTotTribFed)}; Estaduais: ${formatarPercentual(p.PTotTribEst)}; Municipais: ${formatarPercentual(p.PTotTribMun)};`;
  }
  return `${cab}Federais: R$ 0,00; Estaduais: R$ 0,00; Municipais: R$ 0,00;`;
}

function resolver(catalogo, codigo) {
  if (codigo === '') return null;
  const cod = atoi(codigo);
  if (cod === null) return null;
  return catalogo.buscar(cod);
}

function enriquecerMunicipios(nota, catalogo) {
  const inf = nota.InfNFSe;
  let r = resolver(catalogo, inf.CLocIncid);
  if (r) { inf.XLocIncid = r.nome; inf.XUFIncid = r.uf; }
  r = resolver(catalogo, inf.Emit.EnderNac.CMun);
  if (r) { inf.Emit.EnderNac.XMun = r.nome; inf.Emit.EnderNac.UF = r.uf; }
  const dps = inf.DPS.InfDPS;
  const enderecos = [dps.Toma?.End?.EndNac, dps.IBSCBS?.Dest?.End?.EndNac, dps.Interm?.End.EndNac];
  for (const e of enderecos) {
    if (!e) continue;
    r = resolver(catalogo, e.CMun);
    if (r) { e.XMun = r.nome; e.UF = r.uf; }
  }
  if (inf.IBSCBS) {
    r = resolver(catalogo, inf.IBSCBS.CLocalidadeIncid);
    if (r) { inf.IBSCBS.XLocalidadeIncid = r.nome; inf.IBSCBS.UF = r.uf; }
  }
  r = resolver(catalogo, dps.Serv.LocPrest.CLocPrestacao);
  if (r) dps.Serv.LocPrest.UF = r.uf;
}

/**
 * calcularExclusoesReducoesBC. 'fiel' adds vCalcDR as the generator does; 'corrigido' follows
 * NT-008 v1.02 §2.4.5. NT-009 v1.01 §2.3 replaces the IBS/CBS adjustment field.
 */
function calcularExclusoes(nota, corrigido) {
  const vd = nota.InfNFSe.DPS.InfDPS.Valores;
  let total = corrigido
    ? vd.VDescCondIncond.VDescIncond + nota.InfNFSe.Valores.VISSQN
    : vd.VDescCondIncond.VDescIncond + nota.InfNFSe.Valores.VISSQN + nota.InfNFSe.Valores.VCalcDR;
  const ibs = nota.InfNFSe.IBSCBS?.Valores;
  if (ibs) {
    total += corrigido
      ? (ibs.VCalcAjusteBCIBSCBS ?? ibs.VCalcAjusteBCLocImoveis ?? ibs.VCalcReeRepRes)
      : ibs.VCalcReeRepRes;
  }
  if (vd.Trib.TribFed?.PisCofins) total += vd.Trib.TribFed.PisCofins.VPis + vd.Trib.TribFed.PisCofins.VCofins;
  nota.VExclusoesReducoesBC = total;
}

function calcularLinhas(nota) {
  const desc = trimSpace(nota.InfNFSe.DPS.InfDPS.Serv.CServ.XDescServ);
  const base = montarTextoCompl(nota);
  const linha = montarLinhaTotaisTributos(nota);
  nota.TextoDescServOriginal = desc;
  nota.TextoComplOriginal = base === '' ? linha : `${base} | ${linha}`;
  nota.ExibicaoDescServ = truncarComReticencias(desc, MAX_DESCRICAO - 3);
  nota.ExibicaoLinhaTributos = linha;
  nota.ExibicaoCompl = truncarTextoComplPreservandoTotais(base, linha, MAX_INFO_COMPL);
}

/** ServicoPreparacaoDanfse.Executar */
export function preparar(xml, { stc = 0, catalogo, corrigido = false, maxInput = MAX_XML } = {}) {
  if (!(maxInput > 0 && maxInput <= MAX_XML_TETO)) throw new ErroGo(`invalid XML max input size ${maxInput} bytes`);
  let bytes = Buffer.isBuffer(xml) ? xml : Buffer.from(String(xml), 'utf8');
  if (trimSpace(decodeGo(bytes)) === '') throw new ErroGo('input XML is empty');
  if (bytes.length > maxInput) throw new ErroGo(`input exceeds maximum size of ${maxInput} bytes`);
  bytes = sanitizarAmpersand(bytes);
  if (bytes.length > maxInput) throw new ErroGo(`sanitized input exceeds maximum size of ${maxInput} bytes`);
  rejeitarDTD(bytes);
  const nota = unmarshalNFSe(bytes, MARCA_DAGUA[stc] ?? '', { corrigido });
  if (nota.XMLName.local !== 'NFSe') throw new ErroGo(`XML root element is ${JSON.stringify(nota.XMLName.local)}, expected NFSe`);
  if (trimSpace(nota.InfNFSe.Id) === '') throw new ErroGo('infNFSe Id is empty');
  nota.InfNFSe.Qrcode = `${CONSULTA_PUBLICA}/ConsultaPublica/?tpc=1&chave=${queryEscape(nota.InfNFSe.Id.replaceAll('NFS', ''))}`;
  enriquecerMunicipios(nota, catalogo);
  calcularExclusoes(nota, corrigido);
  calcularLinhas(nota);
  return nota;
}
