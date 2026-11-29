// Port of internal/renderer/{renderer.go,layout.go,text.go,style.go,labels.go}
// (ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0, MIT) on top of the folio page model
// (./conteudo.js) and fonts (./fonte.js).
//
// Floating point: Go evaluates constant expressions exactly and rounds once (e.g. cmPt = 72/2.54,
// 5.41*cmPt, 3*0.65); those are written below as quotients of exact integers, which JS also rounds
// once. Run-time expressions keep Go's operation order (no FMA, as in the WASM build).
import { Pagina } from './conteudo.js';
import { HELVETICA, HELVETICA_BOLD, winAnsi as winAnsiTexto } from './fonte.js';
import { desenharQR, gerarQR } from './qr.js';
import { trimRight, trimSpace } from './gostr.js';
import { IMAGEM_LOGO } from './pdf.js';

// ---- layout.go constants ----
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const CM_PT = 7200 / 254; // 72.0 / 2.54
const cmc = (centesimos) => (centesimos * 72) / 254; // constant expression X.XX*cmPt
const COL_X = [0.30, 5.41, 10.51, 15.62, 20.70];
const QR_LEFT = 17.39; const QR_TOP = 1.58; const QR_SIZE = 1.90;
const QR_TEXT_TOP = 3.53; const QR_TEXT_STEP = 0.21; const QR_TEXT_LEFT = 15.98; // qrLeft + (qrSize - 4.72)/2
const ACCESS_KEY_TOP = 1.48; const ACCESS_KEY_WIDTH = 15.30;
const NFSE_FIELDS_TOP = 2.27; const DPS_FIELDS_TOP = 2.96;
const FIELD_INSET = 0.08;
const SECTION_TITLE_OFFSET = 0.07;
const PARTY_ROW = 0.64; const PARTY_ROW2 = 1.28; const PARTY_ROW3 = 1.92;
const MUN_ROW = 0.65; const MUN_ROW2 = 1.30; const MUN_ROW3 = 1.95;
const FED_ROW = 0.65;
const IBS_ROW = 0.64; const IBS_ROW2 = 1.29; const IBS_ROW3 = 1.94;
const TOTALS_ROW = 0.69;
const SERVICE_TAX_DESC_OFFSET = 0.65; const SERVICE_DESC_OFFSET = 1.05;
const COMPL_CONTENT_OFFSET = 0.41;
const COL1 = 5.11; const COL2 = 5.1; const COL3 = 5.11;
const LINE_STEP = 21336 / 72000; // (7*1.2)/cmPt
const COMPL_LINE_STEP = 19812 / 72000; // (6.5*1.2)/cmPt
const COL_GUTTER = 0.15;
const ELLIPSIS = '...';
const MIN_COMPL_LINES = 12;
const Y_CANHOTO = 28.10; const CANHOTO_BOTTOM = 28.77; const FOLGA_INFO = 0.10;
const NORMAL_SECTION_H = 0.63; const COMPL_SECTION_H = 0.39; const TOTAL_SECTION_H = 0.67;
const SUPPRESSED_PARTY_H = 0.40; const SUPPRESSED_MUN_H = 0.32;
const PARTY_BLOCK_H = 1.94; const MUN_BLOCK_H = 2.59;
const TOMADOR_TOP = 6.92;
const D_SERVICE_MUN = 1.69; const D_FED_IBS = 1.30; const D_IBS_TOTALS = 2.58; const D_TOTALS_COMPL = 1.37;
const LABEL_SIZE = 6; const VALUE_SIZE = 7; const TITLE_SIZE = 7;
const BASELINE_ADJ = 0.19;
const PRETO = [0, 0, 0];
const CINZA = [0.9490196078, 0.9490196078, 0.9490196078];
const VERMELHO = [1, 0, 0];

const topToPDFY = (topCM) => PAGE_H - topCM * CM_PT;
const cm = (v) => v * CM_PT;
const bodyLeft = cmc(30);
const bodyRight = cmc(2070);
const gridX2 = cmc(541);
const gridX3 = cmc(1051);
const gridX4 = cmc(1562);
const colunaX = (i) => (i < 0 || i >= 4 ? 0 : COL_X[i] * CM_PT);
const larguraColunas = (ini, qtd) => (ini < 0 || qtd <= 0 || ini + qtd > 4 ? 0 : (COL_X[ini + qtd] - COL_X[ini]) * CM_PT);
const baselineFromTop = (topCM, size, f) => topToPDFY(topCM) - f.ascent(size) - size * BASELINE_ADJ;

const ESTILO = {
  campo: { rot: LABEL_SIZE, val: VALUE_SIZE, recEsq: FIELD_INSET, recDir: FIELD_INSET, offRot: 0, offVal: 0.30 },
  acesso: { rot: VALUE_SIZE, val: VALUE_SIZE, recEsq: FIELD_INSET, recDir: FIELD_INSET, offRot: 0, offVal: 0.30 },
  ident: { rot: TITLE_SIZE, val: VALUE_SIZE, recEsq: FIELD_INSET, recDir: FIELD_INSET, offRot: 0.06, offVal: 0.36 },
  identSomb: { rot: TITLE_SIZE, val: VALUE_SIZE, recEsq: FIELD_INSET, recDir: FIELD_INSET, offRot: 0.06, offVal: 0.36, somb: true, sombTop: 0.015, sombAlt: 0.675 },
  campoSomb: { rot: LABEL_SIZE, val: VALUE_SIZE, recEsq: FIELD_INSET, recDir: FIELD_INSET, offRot: 0, offVal: 0.30, somb: true, sombTop: 0.015, sombAlt: 0.625 },
};

const L = {
  danfseVersao: 'DANFSe v2.0', docAuxiliar: 'Documento Auxiliar da NFS-e', semValidade: 'NFS-e SEM VALIDADE JURÍDICA',
  chave: 'CHAVE DE ACESSO DA NFS-E', numeroNFSe: 'NÚMERO DA NFS-E', competencia: 'COMPETÊNCIA DA NFS-E',
  dhNFSe: 'DATA E HORA DA EMISSÃO DA NFS-E', numeroDPS: 'NÚMERO DA DPS', serieDPS: 'SÉRIE DA DPS', dhDPS: 'DATA E HORA DA EMISSÃO DA DPS',
  qr: ['A autenticidade desta NFS-e pode ser verificada', 'pela leitura deste código QR ou pela consulta da', 'chave de acesso no portal nacional da NFS-e'],
  emitente: 'EMITENTE DA NFS-e', situacao: 'SITUAÇÃO DA NFS-e', finalidade: 'FINALIDADE',
  prestador: 'PRESTADOR / FORNECEDOR', tomador: 'TOMADOR / ADQUIRENTE', destinatario: 'DESTINATÁRIO DA OPERAÇÃO', intermediario: 'INTERMEDIÁRIO DA OPERAÇÃO',
  servico: 'SERVIÇO PRESTADO', codTrib: 'Código de Tributação Nacional / Municipal', nbs: 'Código da NBS', localPrest: 'Local da Prestação / Sigla UF / País', descServ: 'Descrição do Serviço',
  tribMun: 'TRIBUTAÇÃO MUNICIPAL (ISSQN)', tipoTrib: 'Tipo de Tributação do ISSQN', munIncid: 'Município / Sigla UF / País de Incidência do ISSQN',
  regEsp: 'Regime Especial de Tributação do ISSQN', imunidade: 'Tipo de Imunidade do ISSQN', suspensao: 'Suspensão da Exigibilidade do ISSQN',
  processo: 'Número Processo Suspensão', bm: 'Benefício Municipal', calcBM: 'Cálculo do BM', deducoes: 'Total Deduções/Reduções',
  descIncond: 'Desconto Incondicionado', bcIss: 'BC ISSQN', aliq: 'Alíquota Aplicada', retIss: 'Retenção do ISSQN', issApurado: 'ISSQN Apurado',
  tribFed: 'TRIBUTAÇÃO FEDERAL (EXCETO CBS)', irrf: 'IRRF', cp: 'Contribuição Previdenciária - Retida', csll: 'Contribuições Sociais - Retidas',
  pis: 'PIS - Débito Apuração Própria', cofins: 'COFINS - Débito Apuração Própria', descContrib: 'Descrição Contrib. Sociais - Retidas',
  tribIBS: 'TRIBUTAÇÃO IBS / CBS', cst: 'CST / cClassTrib', indOp: 'Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF',
  exclusoes: 'Exclusões e Reduções da Base de Cálculo', bcPos: 'Base de Cálculo Após Exclusões e Reduções', redAliq: 'Red. Alíquota IBS / Red. Alíquota CBS',
  aliqIBS: 'Alíquota IBS UF / IBS Mun', efetMun: 'Alíq. Efetiva Municipal - IBS', valMun: 'Valor Apurado Municipal - IBS', efetEst: 'Alíq. Efetiva Estadual - IBS',
  valEst: 'Valor Apurado Estadual - IBS', valIBS: 'Valor Total Apurado - IBS', aliqCBS: 'Alíquota - CBS', efetCBS: 'Alíquota Efetiva - CBS', valCBS: 'Valor Total Apurado - CBS',
  totalNFSe: 'VALOR TOTAL DA NFS-E', valOper: 'VALOR DA OPERAÇÃO / SERVIÇO', descCond: 'Desconto Condicionado', retencoes: 'Total das Retenções (ISSQN / Federais)',
  liquido: 'VALOR LÍQUIDO DA NFS-e', totalIBSCBS: 'Total do IBS/CBS', liquidoIBSCBS: 'VALOR LÍQUIDO DA NFS-e + IBS/CBS',
  infCompl: 'INFORMAÇÕES COMPLEMENTARES', dataCient: 'DATA CIENTIFICAÇÃO:', identAss: 'IDENTIFICAÇÃO E ASSINATURA', numChave: 'Nº NFS-e / CHAVE NFS-e',
  doc: 'CNPJ / CPF / NIF', im: 'Indicador Municipal (Inscrição)', fone: 'Telefone', nome: 'Nome / Nome Empresarial', munUF: 'Município / Sigla UF',
  ibgeCep: 'Código IBGE / CEP', endereco: 'Endereço', email: 'E-mail', simples: 'Simples Nacional na Data de Competência', regApur: 'Regime de Apuração Tributária pelo SN',
};

/** strings.LastIndexAny(s, " \n") */
const lastIndexEspacoOuLF = (s) => Math.max(s.lastIndexOf(' '), s.lastIndexOf('\n'));

/** Text measuring and wrapping (text.go); `corrigido` makes "\n" a forced line break. */
class Texto {
  constructor(corrigido) { this.corrigido = corrigido; }

  /** PrefixFit; with `corrigido`, a line never goes past the first "\n". */
  prefixo(texto, fonte, size, width) {
    const fit = fonte.prefixo(texto, size, width);
    if (!this.corrigido) return [fit, false];
    const lf = texto.indexOf('\n');
    if (lf >= 0 && lf < fit) return [lf, true];
    return [fit, false];
  }

  /** One line of countLines / truncateLines / splitText: [part, rest] or null. */
  linha(remaining, fonte, size, width) {
    const [fitBytes, quebra] = this.prefixo(remaining, fonte, size, width);
    if (fitBytes <= 0) return null;
    let part = trimSpace(remaining.slice(0, fitBytes));
    if (fitBytes < remaining.length && !quebra) {
      const n = lastIndexEspacoOuLF(part);
      if (n > 0) part = trimSpace(part.slice(0, n));
    }
    if (part === '') return null;
    return part;
  }

  countLines(text, width, size) {
    let lines = 0;
    let remaining = trimSpace(text);
    while (remaining !== '') {
      const part = this.linha(remaining, HELVETICA, size, width);
      if (part === null) break;
      remaining = trimSpace(remaining.slice(part.length));
      lines++;
    }
    return lines;
  }

  truncateLines(text, width, size, maxLines) {
    let remaining = trimSpace(text);
    const lines = [];
    while (lines.length < maxLines && remaining !== '') {
      const part = this.linha(remaining, HELVETICA, size, width);
      if (part === null) break;
      lines.push(part);
      remaining = trimSpace(remaining.slice(part.length));
    }
    let result = lines.join('\n');
    if (remaining !== '') result = `${trimRight(result, ' \n')}...`;
    return result;
  }

  nextTextLine(text, fonte, size, width) {
    const [fitBytes, quebra] = this.prefixo(text, fonte, size, width);
    if (fitBytes <= 0) return ['', 0];
    let part = trimSpace(text.slice(0, fitBytes));
    let consumed = fitBytes;
    if (fitBytes < text.length && !quebra) {
      const lastSpace = lastIndexEspacoOuLF(part);
      if (lastSpace > 0) {
        part = trimSpace(part.slice(0, lastSpace));
        consumed = trimRight(text.slice(0, lastSpace), ' \n').length;
      }
    }
    return [part, consumed];
  }

  /** ajustarInformacoesComplementares */
  ajustarCompl(texto, linhaTributos, width, size, maxLines) {
    if (this.countLines(texto, width, size) <= maxLines) return texto;
    if (linhaTributos !== '' && texto.endsWith(linhaTributos)) {
      const prefixo = texto.slice(0, texto.length - linhaTributos.length);
      const sufixo = ` | ${linhaTributos}`;
      const runes = [...prefixo];
      let lo = 0; let hi = runes.length - 1; let melhor = '';
      while (lo <= hi) {
        const meio = Math.trunc((lo + hi) / 2);
        const cand = trimRight(runes.slice(0, meio).join(''), ' ') + ELLIPSIS + sufixo;
        if (this.countLines(cand, width, size) <= maxLines) { melhor = cand; lo = meio + 1; } else hi = meio - 1;
      }
      return melhor !== '' ? melhor : linhaTributos;
    }
    return this.truncateLines(texto, width, size, maxLines);
  }
}

/** truncateText: longest rune prefix (right-trimmed) + "..." that fits; "" if only "..." fits. */
export function truncateText(text, fonte, size, maxWidth) {
  if (text === '') return text;
  if (fonte.medir(text, size) <= maxWidth) return text;
  const runes = [...text];
  let lo = 0; let hi = runes.length - 1; let melhor = '';
  while (lo <= hi) {
    const meio = Math.trunc((lo + hi) / 2);
    const cand = trimRight(runes.slice(0, meio).join(''), ' ') + ELLIPSIS;
    if (fonte.medir(cand, size) <= maxWidth) { melhor = cand; lo = meio + 1; } else hi = meio - 1;
  }
  return melhor === ELLIPSIS ? '' : melhor;
}

export const fit = (value, fonte, size, width) => (fonte.medir(value, size) <= width ? value : truncateText(value, fonte, size, width));
const fallbackTraco = (s) => (trimSpace(s) === '' ? '-' : s);

/** montarLayoutPagina */
function montarLayout(doc) {
  const h = (visivel) => (visivel ? PARTY_BLOCK_H : SUPPRESSED_PARTY_H);
  const l = { alturaTomador: TOMADOR_TOP };
  l.alturaDestinatario = l.alturaTomador + h(doc.Partes.Tomador.Visivel);
  l.alturaIntermediario = l.alturaDestinatario + h(doc.Partes.Destinatario.Visivel);
  l.serviceTop = l.alturaIntermediario + h(doc.Partes.Intermediario.Visivel);
  l.municipalTop = l.serviceTop + D_SERVICE_MUN;
  l.federalTop = l.municipalTop + (doc.Tributacoes.Municipal.Visivel ? MUN_BLOCK_H : SUPPRESSED_MUN_H);
  l.ibsTop = l.federalTop + D_FED_IBS;
  l.totalsTop = l.ibsTop + D_IBS_TOTALS;
  l.complementaryTop = l.totalsTop + D_TOTALS_COMPL;
  return l;
}

function contarLinhasCompl(contentTop, taxLineTop) {
  const lines = Math.floor((taxLineTop - contentTop - FOLGA_INFO) / COMPL_LINE_STEP + 1e-9);
  return lines < 1 ? 1 : lines;
}

/** calcularAlocacaoTexto */
function alocarTexto(layout, doc, descLinhas, complLinhas) {
  if (descLinhas < 1) descLinhas = 1;
  if (complLinhas < 1) complLinhas = 1;
  const reserva = Math.min(complLinhas, MIN_COMPL_LINES);
  const taxLineTop = doc.Canhoto.Visivel ? Y_CANHOTO : CANHOTO_BOTTOM;
  const baseTop = layout.complementaryTop + COMPL_CONTENT_OFFSET;
  let disponivel = taxLineTop - baseTop - FOLGA_INFO;
  if (disponivel < 0) disponivel = 0;
  const extra = (descLinhas - 1) * LINE_STEP;
  const pedido = reserva * COMPL_LINE_STEP;
  if (extra + pedido > disponivel) {
    let maxExtra = disponivel - pedido;
    if (maxExtra < 0) maxExtra = 0;
    const maxDesc = 1 + Math.floor(maxExtra / LINE_STEP + 1e-9);
    if (descLinhas > maxDesc) descLinhas = maxDesc;
  }
  if (descLinhas < 1) descLinhas = 1;
  const shift = (descLinhas - 1) * LINE_STEP;
  return { descLinhas, complLinhas: contarLinhasCompl(baseTop + shift, taxLineTop), shift };
}

class Renderizador {
  constructor(doc, { corrigido }) {
    this.doc = doc;
    this.corrigido = corrigido;
    this.t = new Texto(corrigido);
    this.p = new Pagina(PAGE_W, PAGE_H);
  }

  text(value, x, y, size, fonte, cor = PRETO) {
    if (trimSpace(value) === '') return;
    this.p.garantirStream();
    this.p.stream.setFillColorRGB(cor[0], cor[1], cor[2]);
    this.p.addText(value, fonte, size, x, y);
    this.p.stream.setFillColorRGB(0, 0, 0);
  }

  textTop(value, x, topCM, size, fonte, cor) { this.text(value, x, baselineFromTop(topCM, size, fonte), size, fonte, cor); }

  centerText(value, x, top, width, size, fonte, cor = PRETO) {
    const w = fonte.medir(value, size);
    const xc = x + (width - w) / 2;
    const y = baselineFromTop(top, size, fonte);
    this.p.garantirStream();
    this.p.stream.setFillColorRGB(cor[0], cor[1], cor[2]);
    this.p.addText(value, fonte, size, xc, y);
    this.p.stream.setFillColorRGB(0, 0, 0);
  }

  wrapText(value, x, top, width, size, fonte, maxLines) {
    if (maxLines <= 0) return;
    const lineHeight = size * 1.2;
    let remaining = trimSpace(value);
    for (let line = 0; line < maxLines && remaining !== ''; line++) {
      let [part, consumed] = this.t.nextTextLine(remaining, fonte, size, width);
      if (part === '' || consumed === 0) break;
      if (line === maxLines - 1 && consumed < remaining.length) part = truncateText(part + ELLIPSIS, fonte, size, width);
      this.textTop(part, x, top + (lineHeight * line) / CM_PT, size, fonte);
      remaining = trimSpace(remaining.slice(consumed));
    }
  }

  celula(x, topCM, widthCM, rotulo, valor, e) {
    const recEsq = cm(e.recEsq);
    const recDir = cm(e.recDir);
    const largura = widthCM * CM_PT - recEsq - recDir;
    if (e.somb) this.p.addRectFilled(x, topToPDFY(topCM + e.sombTop + e.sombAlt), widthCM * CM_PT, e.sombAlt * CM_PT, CINZA);
    if (rotulo !== '') this.textTop(fit(rotulo, HELVETICA_BOLD, e.rot, largura), x + recEsq, topCM + e.offRot, e.rot, HELVETICA_BOLD);
    this.textTop(fit(fallbackTraco(valor), HELVETICA, e.val, largura), x + recEsq, topCM + e.offVal, e.val, HELVETICA);
  }

  campo(x, topCM, widthCM, rotulo, valor, sombreado) { this.celula(x, topCM, widthCM, rotulo, valor, sombreado ? ESTILO.campoSomb : ESTILO.campo); }

  multiplasLinhas(x, topCM, width, height, rotulo, valor, size) {
    const recuo = cm(FIELD_INSET);
    if (rotulo !== '') this.textTop(rotulo, x + recuo, topCM, LABEL_SIZE, HELVETICA_BOLD);
    this.wrapText(valor, x + recuo, topCM + 0.30, width - 2 * recuo, size, HELVETICA, Math.trunc(Math.max(1, Math.floor(height / (size * 1.2)))));
  }

  tituloSecao(topCM, titulo, alturaCM, sombreado) {
    const y = topToPDFY(topCM);
    const h = alturaCM * CM_PT;
    if (sombreado) this.p.addRectFilled(bodyLeft, y - h, cmc(511), h, CINZA);
    this.textTop(titulo, bodyLeft + cm(FIELD_INSET), topCM + SECTION_TITLE_OFFSET, TITLE_SIZE, HELVETICA_BOLD);
    this.p.addLine(bodyLeft, y, bodyRight, y, 0.5, PRETO);
  }

  secao(topCM, titulo, alturaCM = NORMAL_SECTION_H) { this.tituloSecao(topCM, titulo, alturaCM, true); }

  blocoSuprimido(topCM, valor, alturaCM) {
    const bottom = topCM + alturaCM;
    this.p.addLine(bodyLeft, topToPDFY(topCM), bodyRight, topToPDFY(topCM), 0.5, PRETO);
    this.p.addLine(bodyLeft, topToPDFY(bottom), bodyRight, topToPDFY(bottom), 0.5, PRETO);
    const size = 7.5;
    const width = bodyRight - bodyLeft - 2;
    const text = fit(valor, HELVETICA, size, width);
    const textTop = topCM + (alturaCM - size / CM_PT) / 2;
    this.centerText(text, bodyLeft + 1, textTop, width, size, HELVETICA);
  }

  secaoParte(topCM, titulo, p, variante) {
    this.secao(topCM, titulo);
    const dest = variante === 'destinatario';
    this.campo(colunaX(1), topCM, larguraColunas(1, dest ? 2 : 1) / CM_PT, L.doc, p.CNPJCPFNIF, false);
    if (!dest) this.campo(colunaX(2), topCM, larguraColunas(2, 1) / CM_PT, L.im, p.InscricaoMunicipal, false);
    this.campo(colunaX(3), topCM, larguraColunas(3, 1) / CM_PT, L.fone, p.Telefone, false);
    this.campo(colunaX(0), topCM + PARTY_ROW, larguraColunas(0, 2) / CM_PT, L.nome, p.Nome, false);
    this.campo(colunaX(2), topCM + PARTY_ROW, larguraColunas(2, 1) / CM_PT, L.munUF, p.MunicipioUF, false);
    this.campo(colunaX(3), topCM + PARTY_ROW, larguraColunas(3, 1) / CM_PT, L.ibgeCep, p.CodigoIBGECEP, false);
    this.campo(colunaX(0), topCM + PARTY_ROW2, larguraColunas(0, 2) / CM_PT, L.endereco, p.Endereco, false);
    this.campo(colunaX(2), topCM + PARTY_ROW2, larguraColunas(2, 2) / CM_PT, L.email, p.Email, false);
    if (variante === 'prestador') {
      this.campo(colunaX(0), topCM + PARTY_ROW3, larguraColunas(0, 2) / CM_PT, L.simples, p.SimplesNacional, false);
      this.campo(colunaX(2), topCM + PARTY_ROW3, larguraColunas(2, 2) / CM_PT, L.regApur, p.RegimeApuracaoSN, false);
    }
  }

  cabecalho() {
    const d = this.doc;
    this.p.addRectFilled(bodyLeft, topToPDFY(1.46), cm(20.40), cm(1.16), CINZA);
    this.p.addImage(IMAGEM_LOGO, cm(0.49), topToPDFY(1.29), cm(4.00), cm(0.85));
    this.centerText(L.danfseVersao, cmc(541), 0.35, cmc(1019), TITLE_SIZE + 2, HELVETICA_BOLD);
    this.centerText(L.docAuxiliar, cmc(541), 0.65, cmc(1019), TITLE_SIZE + 2, HELVETICA_BOLD);
    if (d.Cabecalho.TipoAmbiente === 'Homologação') this.centerText(L.semValidade, cmc(541), 0.95, cmc(1019), 9, HELVETICA_BOLD, VERMELHO);
    let municipio = `Município: ${d.Cabecalho.Municipio} - ${d.Cabecalho.UF}`;
    let ambGer = `Ambiente Gerador: ${d.Cabecalho.AmbienteGerador}`;
    let tpAmb = `Tipo de Ambiente: ${d.Cabecalho.TipoAmbiente}`;
    if (this.corrigido) {
      // keep the header texts inside the frame (the official generator lets them overflow)
      const largura = bodyRight - gridX4 - cm(FIELD_INSET);
      if (HELVETICA.medir(municipio, 8) > largura) {
        // shorten the name, keep the UF
        const fixo = HELVETICA.medir(`Município:  - ${d.Cabecalho.UF}`, 8);
        municipio = `Município: ${truncateText(d.Cabecalho.Municipio, HELVETICA, 8, largura - fixo)} - ${d.Cabecalho.UF}`;
      }
      ambGer = fit(ambGer, HELVETICA, 6, largura);
      tpAmb = fit(tpAmb, HELVETICA, 6, largura);
    }
    this.textTop(municipio, gridX4, 0.45, 8, HELVETICA);
    this.textTop(ambGer, gridX4, 0.97, 6, HELVETICA);
    this.textTop(tpAmb, gridX4, 1.22, 6, HELVETICA);
    this.p.addLine(bodyLeft, topToPDFY(1.48), bodyRight, topToPDFY(1.48), 0.5, PRETO);
  }

  infoNfse() {
    const a = this.doc.Acesso;
    this.celula(bodyLeft, ACCESS_KEY_TOP, ACCESS_KEY_WIDTH, L.chave, a.ChaveAcesso, ESTILO.acesso);
    let matriz = null;
    try { matriz = gerarQR(a.CodigoQR); } catch { matriz = null; }
    if (matriz) desenharQR(this.p.stream, matriz, cm(QR_LEFT), topToPDFY(3.48), cm(QR_SIZE), cm(QR_SIZE));
    L.qr.forEach((linha, i) => this.textTop(linha, cm(QR_TEXT_LEFT), QR_TEXT_TOP + i * QR_TEXT_STEP, 6, HELVETICA));
    this.celula(colunaX(0), NFSE_FIELDS_TOP, larguraColunas(0, 1) / CM_PT, L.numeroNFSe, a.NumeroNFSe, ESTILO.acesso);
    this.celula(colunaX(1), NFSE_FIELDS_TOP, larguraColunas(1, 1) / CM_PT, L.competencia, a.Competencia, ESTILO.acesso);
    this.celula(colunaX(2), NFSE_FIELDS_TOP, larguraColunas(2, 1) / CM_PT, L.dhNFSe, a.DataHoraEmissaoNFSe, ESTILO.acesso);
    this.celula(colunaX(0), DPS_FIELDS_TOP, larguraColunas(0, 1) / CM_PT, L.numeroDPS, a.NumeroDPS, ESTILO.acesso);
    this.celula(colunaX(1), DPS_FIELDS_TOP, larguraColunas(1, 1) / CM_PT, L.serieDPS, a.SerieDPS, ESTILO.acesso);
    this.celula(colunaX(2), DPS_FIELDS_TOP, larguraColunas(2, 1) / CM_PT, L.dhDPS, a.DataHoraEmissaoDPS, ESTILO.acesso);
  }

  partes(layout) {
    const d = this.doc;
    this.celula(bodyLeft, 3.65, COL1, L.emitente, d.Acesso.TipoEmitente, ESTILO.identSomb);
    this.celula(gridX2, 3.65, COL2, L.situacao, d.Acesso.Situacao, ESTILO.ident);
    this.celula(gridX3, 3.65, COL3, L.finalidade, d.Acesso.Finalidade, ESTILO.ident);
    this.secaoParte(4.34, L.prestador, d.Partes.Emitente, 'prestador');
    const pares = [
      [layout.alturaTomador, L.tomador, d.Partes.Tomador, 'tomador'],
      [layout.alturaDestinatario, L.destinatario, d.Partes.Destinatario, 'destinatario'],
      [layout.alturaIntermediario, L.intermediario, d.Partes.Intermediario, 'intermediario'],
    ];
    for (const [top, titulo, p, v] of pares) {
      if (p.Visivel) this.secaoParte(top, titulo, p, v);
      else this.blocoSuprimido(top, p.MensagemSupressao, SUPPRESSED_PARTY_H);
    }
  }

  servico(descLines, layout) {
    const s = this.doc.Servico;
    const y = layout.serviceTop;
    const desc = s.DescServ === '' ? s.DescServOriginal : s.DescServ;
    this.secao(y, L.servico);
    this.campo(colunaX(1), y, larguraColunas(1, 1) / CM_PT, L.codTrib, s.CodigoTribNacMun, false);
    this.campo(colunaX(2), y, larguraColunas(2, 1) / CM_PT, L.nbs, s.CodigoNBS, false);
    this.campo(colunaX(3), y, larguraColunas(3, 1) / CM_PT, L.localPrest, s.LocalPrestacaoUF, false);
    this.textTop(truncateText(s.XTribNac, HELVETICA, VALUE_SIZE, bodyRight - bodyLeft - cm(COL_GUTTER)), bodyLeft + cm(FIELD_INSET), y + SERVICE_TAX_DESC_OFFSET, VALUE_SIZE, HELVETICA);
    this.multiplasLinhas(bodyLeft, y + SERVICE_DESC_OFFSET, bodyRight - bodyLeft, descLines * LINE_STEP * CM_PT, L.descServ, desc, VALUE_SIZE);
  }

  tributacoes(layout, shift) {
    const T = this.doc.Tributacoes;
    const mun = T.Municipal;
    const mt = layout.municipalTop;
    if (!mun.Visivel) this.blocoSuprimido(mt + shift, mun.MensagemSupressao, SUPPRESSED_MUN_H);
    else {
      this.secao(mt + shift, L.tribMun);
      this.campo(colunaX(1), mt + shift, larguraColunas(1, 1) / CM_PT, L.tipoTrib, mun.TribISSQN, false);
      this.campo(colunaX(2), mt + shift, larguraColunas(2, 2) / CM_PT, L.munIncid, mun.MunicipioUFPAISIncid, false);
      const r1 = mt + MUN_ROW + shift;
      this.campo(colunaX(0), r1, larguraColunas(0, 1) / CM_PT, L.regEsp, mun.RegEspTrib, false);
      this.campo(colunaX(1), r1, larguraColunas(1, 1) / CM_PT, L.imunidade, mun.TpImunidade, false);
      this.campo(colunaX(2), r1, larguraColunas(2, 1) / CM_PT, L.suspensao, mun.SuspensaoExig, false);
      this.campo(colunaX(3), r1, larguraColunas(3, 1) / CM_PT, L.processo, mun.NProcessoSusp, false);
      const r2 = mt + MUN_ROW2 + shift;
      this.campo(colunaX(0), r2, larguraColunas(0, 1) / CM_PT, L.bm, mun.BeneficioMunicipal, false);
      this.campo(colunaX(1), r2, larguraColunas(1, 1) / CM_PT, L.calcBM, mun.CalculoBM, false);
      this.campo(colunaX(2), r2, larguraColunas(2, 1) / CM_PT, L.deducoes, mun.TotalDeducoes, false);
      this.campo(colunaX(3), r2, larguraColunas(3, 1) / CM_PT, L.descIncond, mun.DescontoIncond, false);
      const r3 = mt + MUN_ROW3 + shift;
      this.campo(colunaX(0), r3, larguraColunas(0, 1) / CM_PT, L.bcIss, mun.BCISSQN, false);
      this.campo(colunaX(1), r3, larguraColunas(1, 1) / CM_PT, L.aliq, mun.AliqAplic, false);
      this.campo(colunaX(2), r3, larguraColunas(2, 1) / CM_PT, L.retIss, mun.RetISSQN, false);
      this.campo(colunaX(3), r3, larguraColunas(3, 1) / CM_PT, L.issApurado, mun.ISSQNApurado, false);
    }

    const fed = T.Federal;
    const ft = layout.federalTop;
    this.secao(ft + shift, L.tribFed);
    this.campo(colunaX(1), ft + shift, larguraColunas(1, 1) / CM_PT, L.irrf, fed.IRRF, false);
    this.campo(colunaX(2), ft + shift, larguraColunas(2, 1) / CM_PT, L.cp, fed.ContribPrevidRet, false);
    this.campo(colunaX(3), ft + shift, larguraColunas(3, 1) / CM_PT, L.csll, fed.ContribSocRet, false);
    if (fed.ExibirPisCofins) {
      const r = ft + FED_ROW + shift;
      this.campo(colunaX(0), r, larguraColunas(0, 1) / CM_PT, L.pis, fed.PISDebito, false);
      this.campo(colunaX(1), r, larguraColunas(1, 1) / CM_PT, L.cofins, fed.COFINSDebito, false);
      this.campo(colunaX(2), r, larguraColunas(2, 2) / CM_PT, L.descContrib, fed.DescContribRet, false);
    }

    const ibs = T.IBSCBS;
    const it = layout.ibsTop;
    this.secao(it + shift, L.tribIBS);
    this.campo(colunaX(1), it + shift, larguraColunas(1, 1) / CM_PT, L.cst, ibs.CSTcClassTrib, false);
    this.campo(colunaX(2), it + shift, larguraColunas(2, 2) / CM_PT, L.indOp, ibs.IndOpCodIBGELocalidadeUF, false);
    const i1 = it + IBS_ROW + shift;
    this.campo(colunaX(0), i1, larguraColunas(0, 1) / CM_PT, L.exclusoes, ibs.ExclusoesReducoesBC, false);
    this.campo(colunaX(1), i1, larguraColunas(1, 1) / CM_PT, L.bcPos, ibs.BCPosExclusoes, false);
    this.campo(colunaX(2), i1, larguraColunas(2, 1) / CM_PT, L.redAliq, ibs.RedAliqIBSRedAliqCBS, false);
    this.campo(colunaX(3), i1, larguraColunas(3, 1) / CM_PT, L.aliqIBS, ibs.AliqIBSUFIBSMun, false);
    const i2 = it + IBS_ROW2 + shift;
    this.campo(colunaX(0), i2, larguraColunas(0, 1) / CM_PT, L.efetMun, ibs.AliqEfetMunIBS, false);
    this.campo(colunaX(1), i2, larguraColunas(1, 1) / CM_PT, L.valMun, ibs.ValorMunIBS, false);
    this.campo(colunaX(2), i2, larguraColunas(2, 1) / CM_PT, L.efetEst, ibs.AliqEfetEstIBS, false);
    this.campo(colunaX(3), i2, larguraColunas(3, 1) / CM_PT, L.valEst, ibs.ValorEstIBS, false);
    const i3 = it + IBS_ROW3 + shift;
    this.campo(colunaX(0), i3, larguraColunas(0, 1) / CM_PT, L.valIBS, ibs.ValorTotalIBS, false);
    this.campo(colunaX(1), i3, larguraColunas(1, 1) / CM_PT, L.aliqCBS, ibs.AliqCBS, false);
    this.campo(colunaX(2), i3, larguraColunas(2, 1) / CM_PT, L.efetCBS, ibs.AliqEfetCBS, false);
    this.campo(colunaX(3), i3, larguraColunas(3, 1) / CM_PT, L.valCBS, ibs.ValorTotalCBS, false);
  }

  totais(layout, shift) {
    const t = this.doc.Totais;
    const top = layout.totalsTop + shift;
    this.secao(top, L.totalNFSe, TOTAL_SECTION_H);
    this.campo(colunaX(1), top, larguraColunas(1, 1) / CM_PT, L.valOper, t.ValorOperacaoServico, false);
    this.campo(colunaX(2), top, larguraColunas(2, 1) / CM_PT, L.descIncond, t.DescontoIncond, false);
    this.campo(colunaX(3), top, larguraColunas(3, 1) / CM_PT, L.descCond, t.DescontoCond, false);
    const r = top + TOTALS_ROW;
    this.campo(colunaX(0), r, larguraColunas(0, 1) / CM_PT, L.retencoes, t.TotalRetencoes, false);
    this.campo(colunaX(1), r, larguraColunas(1, 1) / CM_PT, L.liquido, t.ValorLiquido, false);
    this.campo(colunaX(2), r, larguraColunas(2, 1) / CM_PT, L.totalIBSCBS, t.TotalIBSCBS, false);
    this.campo(colunaX(3), r, larguraColunas(3, 1) / CM_PT, L.liquidoIBSCBS, t.ValorLiquidoIBSCBS, true);
  }

  conteudoComplementar() {
    const ic = this.doc.InformacoesComplementares;
    const src = ic.Conteudo === '' ? ic.ConteudoOriginal : ic.Conteudo;
    const linha = ic.LinhaTributos;
    if (src === '') return linha;
    if (src.includes(linha)) return src;
    return linha !== '' ? `${src} | ${linha}` : src;
  }

  complementares(layout, shift, lines) {
    this.tituloSecao(layout.complementaryTop + shift, L.infCompl, COMPL_SECTION_H, false);
    const contentTop = layout.complementaryTop + COMPL_CONTENT_OFFSET + shift;
    let content = this.conteudoComplementar();
    content = this.t.ajustarCompl(content, this.doc.InformacoesComplementares.LinhaTributos, bodyRight - bodyLeft - 3, 6.5, lines);
    this.multiplasLinhas(bodyLeft, contentTop, bodyRight - bodyLeft, lines * COMPL_LINE_STEP * CM_PT, '', content, 6.5);
  }

  canhoto() {
    if (!this.doc.Canhoto.Visivel) return;
    const lh = (top) => this.p.addLine(bodyLeft, topToPDFY(top), bodyRight, topToPDFY(top), 0.5, PRETO);
    const lv = (xCM) => this.p.addLine(xCM * CM_PT, topToPDFY(Y_CANHOTO), xCM * CM_PT, topToPDFY(CANHOTO_BOTTOM), 0.5, PRETO);
    lh(Y_CANHOTO);
    lh(CANHOTO_BOTTOM);
    lv(0.30);
    lv(5.41);
    lv(10.51);
    lv(20.70);
    this.textTop(L.dataCient, bodyLeft + 2, 28.17, 6, HELVETICA_BOLD);
    this.textTop(L.identAss, gridX2 + 2, 28.17, 6, HELVETICA_BOLD);
    this.textTop(L.numChave, gridX3 + 2, 28.17, 6, HELVETICA_BOLD);
    const a = this.doc.Acesso;
    this.wrapText(`${a.NumeroNFSe} / ${a.ChaveAcesso}`, gridX3 + 2, 28.47, bodyRight - gridX3, 6.5, HELVETICA, 2);
  }

  moldura() {
    const left = cmc(15); const top = cmc(15); const right = cmc(2085); const bottom = cmc(2955);
    this.p.addRect(left, PAGE_H - bottom, right - left, bottom - top, 1, PRETO);
  }

  /** document.applyWatermark (drawn last, on top of the content). */
  marcaDagua() {
    const wm = this.doc.MarcaDagua;
    if (wm.Texto === '') return;
    const nomeFonte = this.p.recursoFonte(HELVETICA);
    const gs = `GS${this.p.extGStates.length + 1}`;
    this.p.extGStates.push({ nome: gs, opacidade: wm.Opacidade });
    const s = this.p.stream;
    s.saveState();
    s.setExtGState(gs);
    s.beginText();
    s.setFont(nomeFonte, wm.TamanhoFonte);
    s.setFillColorRGB(wm.ColorR, wm.ColorG, wm.ColorB);
    const rad = (wm.Angulo * Math.PI) / 180.0;
    const cosA = Math.cos(rad); // = Go math.Cos for 45° (0.7071067811865476)
    const sinA = Math.sin(rad); // = Go math.Sin for 45° (0.7071067811865475)
    const tw = HELVETICA.medir(wm.Texto, wm.TamanhoFonte);
    const cx = PAGE_W / 2 - (tw / 2) * cosA;
    const cy = PAGE_H / 2 - (tw / 2) * sinA;
    s.setTextMatrix(cosA, sinA, -sinA, cosA, cx, cy);
    s.showText(winAnsiTexto(wm.Texto));
    s.endText();
    s.restoreState();
  }

  desenhar() {
    const d = this.doc;
    const layout = montarLayout(d);
    const desc = d.Servico.DescServ === '' ? d.Servico.DescServOriginal : d.Servico.DescServ;
    const descLines = this.t.countLines(desc, bodyRight - bodyLeft - 3, VALUE_SIZE);
    const content = this.conteudoComplementar();
    const contentLines = this.t.countLines(content, bodyRight - bodyLeft - 3, 6.5);
    const aloc = alocarTexto(layout, d, descLines, contentLines);
    this.cabecalho();
    this.infoNfse();
    this.partes(layout);
    this.servico(aloc.descLinhas, layout);
    this.tributacoes(layout, aloc.shift);
    this.totais(layout, aloc.shift);
    this.complementares(layout, aloc.shift, aloc.complLinhas);
    this.canhoto();
    this.moldura();
    this.marcaDagua();
    return this.p;
  }
}

/** Draws the document; returns the page (resources + content stream). */
export function renderizar(doc, { corrigido = false } = {}) {
  return new Renderizador(doc, { corrigido }).desenhar();
}

export const _interno = { Texto, montarLayout, alocarTexto, contarLinhasCompl, CM_PT, LINE_STEP, COMPL_LINE_STEP, cmc };
