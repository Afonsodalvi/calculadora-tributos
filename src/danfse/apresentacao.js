// Port of internal/service/danfse_presenter.go (ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0,
// MIT): maps the prepared model to the printable document. With `corrigido`, the deviations listed
// in src/danfse/CORRECOES.md are applied; without it the output is the official one, bugs included.
import { toUpper, trimSpace } from './gostr.js';
import * as F from './formatos.js';

const AMBIENTE_GERADOR_XSD = { 1: 'Prefeitura', 2: 'Sistema Nacional da NFS-e' }; // TSAmbGeradorNFSe
const FINALIDADE_NT009 = ['NFS-e regular', 'NFS-e de crédito', 'NFS-e de débito'];
const REGIME_APURACAO_SN_XSD = {
  ...F.MAPA_REGIME_APURACAO_SN,
  3: '3 - Regime de apuração dos tributos federais e municipal por fora do SN conforme respectivas legislações federal e municipal de cada tributo',
};

function combinarComBarra(...valores) {
  let tem = false;
  const partes = valores.map((v) => {
    const p = F.tracoSeVazio(v);
    if (p !== '-') tem = true;
    return p;
  });
  return tem ? partes.join(' / ') : '-';
}

function combinarValoresComBarra(...valores) {
  let tem = false;
  const partes = valores.map((v) => {
    const t = trimSpace(v);
    if (t === '') return '-';
    if (t !== '-') tem = true;
    return v;
  });
  return tem ? partes.join(' / ') : '-';
}

const codigoPaisOuBR = (s) => {
  s = trimSpace(s);
  return s === '' ? 'BR' : toUpper(s);
};

const ptr = (v) => (v == null ? 0 : v);

function codigoTributacao(nacional, municipal) {
  nacional = trimSpace(nacional);
  municipal = trimSpace(municipal);
  if (nacional === '') return municipal;
  if (municipal === '') return F.formatarCodigoTributacaoNacional(nacional);
  return `${F.formatarCodigoTributacaoNacional(nacional)} / ${municipal}`;
}

/** Município/UF and IBGE/CEP of a DPS address (endNac; with `corrigido`, also endExt). */
function localEndereco(end, corrigido) {
  if (end?.EndNac) return [F.formatarMunicipioUF(end.EndNac.XMun, end.EndNac.UF), F.formatarCodigoIBGECEP(end.EndNac.CMun, end.EndNac.CEP)];
  if (corrigido && end?.EndExt) {
    return [F.formatarMunicipioUF(end.EndExt.XCidade, end.EndExt.XEstProvReg), F.tracoSeVazio(end.EndExt.CEndPost)];
  }
  return ['-', '-'];
}

function montarParte(titulo, p, end, corrigido, extra = {}) {
  const [municipioUF, ibgeCep] = localEndereco(end, corrigido);
  return {
    Titulo: titulo,
    CNPJCPFNIF: F.tracoSeVazio(F.formatarDocumento(F.primeiroNaoVazio(p.CNPJ, p.CPF, p.NIF))),
    InscricaoMunicipal: F.tracoSeVazio(p.IM ?? ''),
    Telefone: F.tracoSeVazio(F.formatarTelefone(p.Fone)),
    Nome: F.tracoSeVazio(p.XNome),
    MunicipioUF: municipioUF,
    CodigoIBGECEP: ibgeCep,
    Endereco: end ? F.tracoSeVazio(F.montarEndereco(end.XLgr, end.Nro, end.XCpl, end.XBairro)) : '-',
    Email: F.tracoSeVazio(p.Email),
    Visivel: true,
    ...extra,
  };
}

const oculta = (msg) => ({ Visivel: false, MensagemSupressao: msg });

function destinatarioEhTomador(dps) {
  const toma = dps.Toma;
  const dest = dps.IBSCBS.Dest;
  if (!toma || !dest) return false;
  return [[toma.CNPJ, dest.CNPJ], [toma.CPF, dest.CPF], [toma.NIF, dest.NIF]].some(([a, b]) => trimSpace(a) !== '' && a === b);
}

/** tpBM description: placeholders (fiel) or the XML values they stand for (corrigido). */
function beneficioMunicipal(nota, tribMun, corrigido) {
  const tp = nota.InfNFSe.Valores.TpBM;
  if (!corrigido) return F.mapearTipoBeneficioMunicipal(tp);
  const bm = tribMun.BM;
  switch (tp) {
    case 1: return 'Isenção';
    case 2: {
      const txt = trimSpace(bm.PRedBCBMTexto);
      const p = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(txt) ? Number(txt) : 0;
      return p > 0 ? `Redução da BC em ${F.formatarNumeroPercentual(p)} %` : 'Redução da BC em percentual';
    }
    case 3: return bm.VRedBCBM > 0 ? `Redução da BC em ${F.formatarValorMonetario(bm.VRedBCBM)}` : 'Redução da BC em valor';
    case 4: {
      const p = ptr(nota.InfNFSe.Valores.PAliqAplic);
      return p > 0 ? `Alíquota Diferenciada de ${F.formatarNumeroPercentual(p)} %` : 'Alíquota Diferenciada';
    }
    default: return '-';
  }
}

function temDadosTributacaoMunicipal(nota, trib, regEsp, calculoBM) {
  const inf = nota.InfNFSe;
  const vd = inf.DPS.InfDPS.Valores;
  return trib.TribISSQN !== 0 || trimSpace(inf.XLocIncid) !== '' || trimSpace(inf.XUFIncid) !== '' || trimSpace(trib.CPaisResult) !== ''
    || regEsp !== 0 || trib.TpImunidade !== 0 || trib.ExigSusp.TpSusp !== 0 || trimSpace(trib.ExigSusp.NProcesso) !== ''
    || inf.Valores.TpBM !== 0 || calculoBM !== 0 || vd.VDedRed.VDR !== 0 || vd.VDescCondIncond.VDescIncond !== 0
    || inf.Valores.VBC !== 0 || inf.Valores.PAliqAplic !== null || trib.TpRetISSQN !== 0 || inf.Valores.VISSQN !== 0;
}

const TRIB_MUN_VAZIA = { TribISSQN: 0, TpRetISSQN: 0, CPaisResult: '', TpImunidade: 0, ExigSusp: { TpSusp: 0, NProcesso: '' }, BM: { NBM: '', VRedBCBM: 0, PRedBCBMTexto: '' } };

function ajusteMunicipalNT009(inf, valoresDps) {
  const direto = valoresDps.VAjusteBC?.VAjusteBCISSQN;
  const calculado = inf.Valores.VCalcAjusteBCISSQN;
  // NT-009 §2.3: the two ISSQN components are additive and independent of the IBS/CBS adjustment.
  return direto == null && calculado == null ? null : (direto ?? 0) + (calculado ?? 0);
}

function tributacaoMunicipal(nota, corrigido) {
  const inf = nota.InfNFSe;
  const dps = inf.DPS.InfDPS;
  const trib = dps.Valores.Trib.TribMun ?? TRIB_MUN_VAZIA;
  let calculoBM = inf.Valores.VCalcBM;
  if (calculoBM === 0) calculoBM = trib.BM.VRedBCBM;
  const regEsp = dps.Prest ? dps.Prest.RegTrib.RegEspTrib : 0;
  const ajusteNT009 = corrigido ? ajusteMunicipalNT009(inf, dps.Valores) : null;
  // NT-008: "Total Deduções/Reduções" = vDR ou vCalcDR + vCalcReeRepRes.
  let deducoes = ajusteNT009 ?? dps.Valores.VDedRed.VDR;
  if (corrigido && ajusteNT009 === null && deducoes === 0) {
    deducoes = inf.Valores.VCalcDR + (inf.IBSCBS?.Valores.VCalcReeRepRes ?? 0);
  }
  const exibirOpcionais = inf.Valores.TpBM > 0 || inf.Valores.VCalcBM > 0 || dps.Valores.VDedRed.VDR > 0
    || dps.Valores.VDescCondIncond.VDescIncond > 0 || (corrigido && (deducoes > 0 || trib.BM.VRedBCBM > 0));
  const r = {
    TribISSQN: F.mapearTributacaoISSQN(trib.TribISSQN),
    MunicipioUFPAISIncid: combinarComBarra(inf.XLocIncid, inf.XUFIncid, codigoPaisOuBR(trib.CPaisResult)),
    RegEspTrib: F.mapearRegimeEspecialTributacao(regEsp),
    TpImunidade: F.mapearTipoImunidade(trib.TpImunidade),
    SuspensaoExig: F.mapearSuspensaoExigibilidade(trib.ExigSusp.TpSusp),
    NProcessoSusp: F.tracoSeVazio(trib.ExigSusp.NProcesso),
    BeneficioMunicipal: beneficioMunicipal(nota, trib, corrigido),
    CalculoBM: F.formatarValorMonetarioOuTraco(calculoBM),
    TotalDeducoes: F.formatarValorMonetarioOuTraco(deducoes),
    DescontoIncond: F.formatarValorMonetarioOuTraco(dps.Valores.VDescCondIncond.VDescIncond),
    BCISSQN: F.formatarValorMonetarioOuTraco(inf.Valores.VBC),
    AliqAplic: F.formatarNumeroPercentualOuTraco(ptr(inf.Valores.PAliqAplic)),
    RetISSQN: F.mapearTipoRetencaoISSQN(trib.TpRetISSQN),
    ISSQNApurado: F.formatarValorMonetarioOuTraco(inf.Valores.VISSQN),
    Visivel: true,
  };
  if (!exibirOpcionais) {
    r.BeneficioMunicipal = '-';
    r.CalculoBM = '-';
    r.TotalDeducoes = '-';
    r.DescontoIncond = '-';
  }
  if (!ajusteNT009 && !temDadosTributacaoMunicipal(nota, trib, regEsp, calculoBM)) {
    r.Visivel = false;
    r.MensagemSupressao = 'TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN';
  }
  return r;
}

/** exibirPisCofins: dCompet <= 2026-12-31 (empty or invalid → true). */
function exibirPisCofins(dCompet) {
  if (dCompet === '') return true;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dCompet);
  if (!m) return true;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dias = [31, (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (mes < 1 || mes > 12 || dia < 1 || dia > dias[mes - 1]) return true; // time.Parse error
  return dCompet <= '2026-12-31';
}

function tributacaoFederal(nota) {
  const dps = nota.InfNFSe.DPS.InfDPS;
  const fed = dps.Valores.Trib.TribFed ?? { VRetIRRF: 0, VRetCSLL: 0, VRetCP: 0, PisCofins: null };
  const r = {
    IRRF: F.formatarValorMonetarioOuTraco(fed.VRetIRRF),
    ContribPrevidRet: F.formatarValorMonetarioOuTraco(fed.VRetCP),
    ContribSocRet: F.formatarValorMonetarioOuTraco(fed.VRetCSLL),
    PISDebito: '-',
    COFINSDebito: '-',
    DescContribRet: '-',
    ExibirPisCofins: exibirPisCofins(dps.DCompet),
    Visivel: true,
  };
  if (fed.PisCofins) {
    const tp = fed.PisCofins.TpRetPisCofins;
    if (tp === 1) {
      r.PISDebito = F.formatarValorMonetario(0);
      r.COFINSDebito = F.formatarValorMonetario(0);
      r.ContribSocRet = F.formatarValorMonetario(fed.VRetCSLL + fed.PisCofins.VPis + fed.PisCofins.VCofins);
    } else {
      r.PISDebito = F.formatarValorMonetarioOuTraco(fed.PisCofins.VPis);
      r.COFINSDebito = F.formatarValorMonetarioOuTraco(fed.PisCofins.VCofins);
    }
    r.DescContribRet = F.mapearTipoRetencaoPISCOFINS(tp);
  }
  return r;
}

function tributacaoIBSCBS(nota, corrigido) {
  const dps = nota.InfNFSe.DPS.InfDPS;
  const t = nota.InfNFSe.IBSCBS ?? {
    XLocalidadeIncid: '', UF: '', CLocalidadeIncid: '',
    Valores: { VBC: 0, VCalcReeRepRes: 0, UF: {}, Mun: {}, Fed: {} },
    TotCIBS: { GIBS: { VIBSTot: 0, GIBSMunTot: {}, GIBSUFTot: {} }, GCBS: { VCBS: 0 }, VTotNF: 0 },
  };
  let cst = '-'; let cClassTrib = '-'; let cIndOp = '-';
  if (dps.IBSCBS && (nota.InfNFSe.IBSCBS || corrigido)) {
    const trib = dps.IBSCBS.Valores.Trib;
    cst = F.tracoSeVazio(F.primeiroNaoVazio(trib.CST ?? '', trib.GIBSCBS.CST));
    cClassTrib = F.tracoSeVazio(F.primeiroNaoVazio(trib.CClassTrib ?? '', trib.GIBSCBS.CClassTrib));
    cIndOp = F.tracoSeVazio(dps.IBSCBS.CIndOp);
  }
  const v = t.Valores;
  const pct = (x) => F.formatarPercentualOuTraco(ptr(x));
  return {
    CSTcClassTrib: combinarValoresComBarra(cst, cClassTrib),
    IndOpCodIBGELocalidadeUF: combinarValoresComBarra(cIndOp, F.tracoSeVazio(t.CLocalidadeIncid), F.tracoSeVazio(t.XLocalidadeIncid), F.tracoSeVazio(t.UF)),
    ExclusoesReducoesBC: F.formatarValorMonetarioOuTraco(nota.VExclusoesReducoesBC),
    BCPosExclusoes: F.formatarValorMonetarioOuTraco(v.VBC),
    RedAliqIBSRedAliqCBS: combinarValoresComBarra(pct(v.UF.PRedAliqUF), pct(v.Mun.PRedAliqMun), pct(v.Fed.PRedAliqCBS)),
    AliqIBSUFIBSMun: combinarValoresComBarra(pct(v.UF.PIBSUF), pct(v.Mun.PIBSMun)),
    AliqEfetMunIBS: pct(v.Mun.PAliqEfetMun),
    ValorMunIBS: F.formatarValorMonetarioOuTraco(ptr(t.TotCIBS.GIBS.GIBSMunTot.VIBSMun)),
    AliqEfetEstIBS: pct(v.UF.PAliqEfetUF),
    ValorEstIBS: F.formatarValorMonetarioOuTraco(ptr(t.TotCIBS.GIBS.GIBSUFTot.VIBSUF)),
    ValorTotalIBS: F.formatarValorMonetarioOuTraco(t.TotCIBS.GIBS.VIBSTot),
    AliqCBS: pct(v.Fed.PCBS),
    AliqEfetCBS: pct(v.Fed.PAliqEfetCBS),
    ValorTotalCBS: F.formatarValorMonetarioOuTraco(t.TotCIBS.GCBS.VCBS),
    Visivel: true,
  };
}

function finalidadeNFSe(dps, corrigido) {
  if (corrigido && dps.FinNFSe != null) return FINALIDADE_NT009[dps.FinNFSe] ?? '-';
  const legado = dps.IBSCBS?.FinNFSe;
  return legado == null ? '-' : F.mapearFinalidadeNFSe(legado);
}

function totais(nota) {
  const dps = nota.InfNFSe.DPS.InfDPS;
  const ib = nota.InfNFSe.IBSCBS;
  let totalIBSCBS = '-';
  if (ib) {
    const soma = ib.TotCIBS.GIBS.VIBSTot + ib.TotCIBS.GCBS.VCBS;
    totalIBSCBS = soma === 0 ? '-' : F.formatarValorMonetarioOuTraco(soma);
  }
  return {
    ValorOperacaoServico: F.formatarValorMonetario(dps.Valores.VServPrest.VServ),
    DescontoIncond: F.formatarValorMonetarioOuTraco(dps.Valores.VDescCondIncond.VDescIncond),
    DescontoCond: F.formatarValorMonetarioOuTraco(dps.Valores.VDescCondIncond.VDescCond),
    TotalRetencoes: F.formatarValorMonetarioOuTraco(nota.InfNFSe.Valores.VTotalRet),
    ValorLiquido: F.formatarValorMonetario(nota.InfNFSe.Valores.VLiq),
    TotalIBSCBS: totalIBSCBS,
    ValorLiquidoIBSCBS: !ib || ib.TotCIBS.VTotNF === 0 ? '-' : F.formatarValorMonetarioOuTraco(ib.TotCIBS.VTotNF),
  };
}

/** ServicoApresentacaoDanfse.Apresentar */
export function apresentar(nota, { corrigido = false } = {}) {
  const inf = nota.InfNFSe;
  const dps = inf.DPS.InfDPS;
  const e = inf.Emit;

  const marcaDagua = { Texto: nota.MarcaDagua, TamanhoFonte: 60, ColorR: 0.35, ColorG: 0.35, ColorB: 0.35, Angulo: 45, Opacidade: 0.35 };
  const cabecalho = {
    Municipio: e.EnderNac.XMun,
    UF: e.EnderNac.UF,
    AmbienteGerador: corrigido
      ? (inf.AmbGer === '1' || inf.AmbGer === '2' ? AMBIENTE_GERADOR_XSD[inf.AmbGer] : '-')
      : F.mapearAmbienteGerador(inf.AmbGer),
    TipoAmbiente: F.mapearTipoAmbiente(dps.TpAmb),
  };
  const acesso = {
    ChaveAcesso: F.tracoSeVazio(inf.Id.replaceAll('NFS', '')),
    CodigoQR: inf.Qrcode,
    NumeroNFSe: F.tracoSeVazio(inf.NNFSe),
    Competencia: F.formatarData(dps.DCompet),
    DataHoraEmissaoNFSe: F.formatarDataHora(inf.DhProc),
    NumeroDPS: F.tracoSeVazio(dps.NDPS),
    SerieDPS: F.tracoSeVazio(dps.Serie),
    DataHoraEmissaoDPS: F.formatarDataHora(dps.DhEmi),
    TipoEmitente: F.mapearTipoEmitente(dps.TpEmit),
    Situacao: F.mapearCStat(inf.CStat),
    Finalidade: finalidadeNFSe(dps, corrigido),
  };

  let simples = '-';
  let regime = '-';
  if (dps.Prest) {
    simples = F.mapearOpcaoSimplesNacional(dps.Prest.RegTrib.OpSimpNac);
    const tab = corrigido ? REGIME_APURACAO_SN_XSD : F.MAPA_REGIME_APURACAO_SN;
    regime = Object.prototype.hasOwnProperty.call(tab, dps.Prest.RegTrib.RegApTribSN) ? tab[dps.Prest.RegTrib.RegApTribSN] : '-';
  }
  const emitente = {
    Titulo: 'PRESTADOR / FORNECEDOR',
    CNPJCPFNIF: F.tracoSeVazio(F.formatarDocumento(F.primeiroNaoVazio(e.CNPJ, e.CPF, e.NIF))),
    InscricaoMunicipal: F.tracoSeVazio(e.IM),
    Telefone: F.tracoSeVazio(F.formatarTelefone(e.Fone)),
    Nome: F.tracoSeVazio(e.XNome),
    MunicipioUF: F.formatarMunicipioUF(e.EnderNac.XMun, e.EnderNac.UF),
    CodigoIBGECEP: F.formatarCodigoIBGECEP(e.EnderNac.CMun, e.EnderNac.CEP),
    Endereco: F.tracoSeVazio(F.montarEndereco(e.EnderNac.XLgr, e.EnderNac.Nro, e.EnderNac.XCpl, e.EnderNac.XBairro)),
    Email: F.tracoSeVazio(e.Email),
    Visivel: true,
    SimplesNacional: simples,
    RegimeApuracaoSN: regime,
  };

  const tomador = dps.Toma
    ? montarParte('TOMADOR / ADQUIRENTE', dps.Toma, dps.Toma.End, corrigido)
    : oculta('TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');
  let destinatario;
  if (dps.IBSCBS?.Dest) {
    destinatario = destinatarioEhTomador(dps)
      ? oculta('O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO')
      : { ...montarParte('DESTINATÁRIO DA OPERAÇÃO', { ...dps.IBSCBS.Dest, IM: '' }, dps.IBSCBS.Dest.End, corrigido), InscricaoMunicipal: '' };
  } else destinatario = oculta('DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');
  const intermediario = dps.Interm
    ? montarParte('INTERMEDIÁRIO DA OPERAÇÃO', dps.Interm, dps.Interm.End, corrigido)
    : oculta('INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');

  const cs = dps.Serv.CServ;
  const servico = {
    CodigoTribNacMun: codigoTributacao(cs.CTribNac, cs.CTribMun),
    CodigoNBS: F.tracoSeVazio(F.formatarNBS(cs.CNBS)),
    LocalPrestacaoUF: combinarComBarra(inf.XLocPrestacao, dps.Serv.LocPrest.UF, codigoPaisOuBR(dps.Serv.LocPrest.CPaisPrestacao)),
    XTribNac: F.tracoSeVazio(F.primeiroNaoVazio(inf.XTribMun, inf.XTribNac)),
    DescServ: nota.ExibicaoDescServ,
    DescServOriginal: nota.TextoDescServOriginal,
  };

  return {
    MarcaDagua: marcaDagua,
    Cabecalho: cabecalho,
    Acesso: acesso,
    Partes: { Emitente: emitente, Tomador: tomador, Destinatario: destinatario, Intermediario: intermediario },
    Servico: servico,
    Tributacoes: { Municipal: tributacaoMunicipal(nota, corrigido), Federal: tributacaoFederal(nota), IBSCBS: tributacaoIBSCBS(nota, corrigido) },
    Totais: totais(nota),
    InformacoesComplementares: {
      Conteudo: nota.ExibicaoCompl,
      ConteudoOriginal: nota.TextoComplOriginal,
      LinhaTributos: nota.ExibicaoLinhaTributos,
      Visivel: true,
    },
    Canhoto: { Visivel: true },
  };
}

