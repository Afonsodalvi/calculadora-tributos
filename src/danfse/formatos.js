// Port of internal/domain/presentation/danfse_format.go (ReceitaFederal/calculadora-rtc-gerador-danfse
// 1.0.0, MIT): description tables and pure formatting helpers. Numbers use Go's %.2f (exact value,
// ties to even) and byte-indexed slicing where the Go code slices strings.
import { byteAt, byteSlice, fixed, trimSpace, utf8Len } from './gostr.js';

export const MAPA_TRIBUTACAO_ISSQN = { 1: 'Operação Tributável', 2: 'Imunidade', 3: 'Exportação de Serviço', 4: 'Não Incidência' };
export const MAPA_OPCAO_SN = { 1: '1 - Não Optante', 2: '2 - Optante - MEI', 3: '3 - Optante - ME/EPP' };
export const MAPA_SUSPENSAO = { 1: 'Exigibilidade Suspensa por Decisão Judicial', 2: 'Exigibilidade Suspensa por Processo Administrativo' };
export const MAPA_BENEFICIO_MUNICIPAL = { 1: 'Isenção', 2: "Redução da BC em 'ppBM' %'", 3: "Redução da BC em R$ 'vInfoBM'", 4: "Alíquota Diferenciada de 'aliqDifBM' %" };
export const MAPA_RETENCAO_ISSQN = { 1: 'Não Retido', 2: 'Retido pelo Tomador', 3: 'Retido pelo Intermediário' };
export const MAPA_RETENCAO_PISCOFINS = {
  0: 'PIS/COFINS/CSLL Não Retidos', 1: 'PIS/COFINS Retidos', 2: 'PIS/COFINS Não Retidos', 3: 'PIS/COFINS/CSLL Retidos',
  4: 'PIS/COFINS Retidos, CSLL Não Retido', 5: 'PIS Retido, COFINS/CSLL Não Retido', 6: 'COFINS Retido, PIS/CSLL Não Retido',
  7: 'PIS Não Retido, COFINS/CSLL Retidos', 8: 'PIS/COFINS Não Retidos, CSLL Retido', 9: 'COFINS Não Retido, PIS/CSLL Retidos',
};
export const MAPA_IMUNIDADE = {
  0: '',
  1: 'Patrimônio, renda ou serviços, uns dos outros (CF88, Art 150, VI, a)',
  2: 'Templos de qualquer culto (CF88, Art 150, VI, b)',
  3: 'Patrimônio, renda ou serviços dos partidos políticos, inclusive suas fundações, das entidades sindicais dos trabalhadores, das instituições de educação e de assistência social, sem fins lucrativos, atendidos os requisitos da lei (CF88, Art 150, VI, c)',
  4: 'Livros, jornais, periódicos e o papel destinado a sua impressão (CF88, Art 150, VI, d)',
  5: 'Fonogramas e videofonogramas musicais produzidos no Brasil contendo obras musicais ou literomusicais de autores brasileiros e/ou obras em geral interpretadas por artistas brasileiros bem como os suportes materiais ou arquivos digitais que os contenham, salvo na etapa de replicação industrial de mídias ópticas de leitura a laser.   (CF88, Art 150, VI, e)',
};
export const MAPA_REGIME_ESPECIAL = {
  0: 'Nenhum', 1: 'Ato Cooperado (Cooperativa)', 2: 'Estimativa', 3: 'Microempresa Municipal', 4: 'Notário ou Registrador',
  5: 'Profissional Autônomo', 6: 'Sociedade de Profissionais', 9: 'Outros',
};
export const MAPA_REGIME_APURACAO_SN = {
  1: '1 - Regime de apuração dos tributos federais e municipal pelo SN',
  2: '2 - Regime de apuração dos tributos federais pelo SN e ISSQN por fora do SN',
};
export const MAPA_TIPO_EMITENTE = { 1: 'Prestador', 2: 'Tomador', 3: 'Intermediário' };
export const MAPA_CSTAT = {
  100: 'NFS-e Regular', 101: 'NFS-e Cancelada', 102: 'NFS-e Substituída', 103: 'NFS-e de Decisão Judicial ou Administrativa',
  104: 'NFS-e Emitida em Contingência', 105: 'NFS-e de Ajuste',
};
export const MAPA_FINALIDADE = { 0: 'NFS-e regular', 1: 'NFS-e de substituição', 2: 'NFS-e de ajuste' };
export const MAPA_AMBIENTE_GERADOR = { 1: 'Ambiente de Produção', 2: 'Ambiente de Homologação' };
export const MAPA_TIPO_AMBIENTE = { 1: 'Produção', 2: 'Homologação' };

const own = (mapa, k) => Object.prototype.hasOwnProperty.call(mapa, k);
const mapear = (mapa, i) => (own(mapa, i) ? mapa[i] : '-');

export const mapearTributacaoISSQN = (i) => mapear(MAPA_TRIBUTACAO_ISSQN, i);
export const mapearOpcaoSimplesNacional = (i) => mapear(MAPA_OPCAO_SN, i);
export const mapearSuspensaoExigibilidade = (i) => mapear(MAPA_SUSPENSAO, i);
export const mapearTipoBeneficioMunicipal = (i) => mapear(MAPA_BENEFICIO_MUNICIPAL, i);
export const mapearTipoRetencaoISSQN = (i) => mapear(MAPA_RETENCAO_ISSQN, i);
export const mapearTipoRetencaoPISCOFINS = (i) => mapear(MAPA_RETENCAO_PISCOFINS, i);
export const mapearRegimeEspecialTributacao = (i) => mapear(MAPA_REGIME_ESPECIAL, i);
export const mapearRegimeApuracaoSN = (i) => mapear(MAPA_REGIME_APURACAO_SN, i);
export const mapearTipoEmitente = (i) => mapear(MAPA_TIPO_EMITENTE, i);
export const mapearFinalidadeNFSe = (i) => mapear(MAPA_FINALIDADE, i);
export const mapearTipoAmbiente = (i) => mapear(MAPA_TIPO_AMBIENTE, i);
/** map[string]string: only the exact keys "1" and "2". */
export const mapearAmbienteGerador = (s) => (s === '1' || s === '2' ? MAPA_AMBIENTE_GERADOR[s] : '-');
export function mapearTipoImunidade(i) {
  if (!own(MAPA_IMUNIDADE, i)) return '-';
  return MAPA_IMUNIDADE[i] === '' ? '-' : MAPA_IMUNIDADE[i];
}
export function mapearCStat(s) {
  s = trimSpace(s);
  if (s === '') return '-';
  return ['100', '101', '102', '103', '104', '105'].includes(s) ? MAPA_CSTAT[s] : s;
}

/** FormatarDocumento: masks 11 (CPF) or 14 (CNPJ) bytes. */
export function formatarDocumento(s) {
  s = trimSpace(s);
  const n = utf8Len(s);
  const b = (a, z) => byteSlice(s, a, z);
  if (n === 11) return `${b(0, 3)}.${b(3, 6)}.${b(6, 9)}-${b(9, 11)}`;
  if (n === 14) return `${b(0, 2)}.${b(2, 5)}.${b(5, 8)}/${b(8, 12)}-${b(12, 14)}`;
  return s;
}

/** FormatarCEP (8 bytes → XX.XXX-XXX); not used by the presenter, kept for parity. */
export function formatarCEP(s) {
  return utf8Len(s) === 8 ? `${byteSlice(s, 0, 2)}.${byteSlice(s, 2, 5)}-${byteSlice(s, 5, 8)}` : s;
}

/** MapearCodigoNaoNIF (map exists upstream but is not used by the presenter). */
export const mapearCodigoNaoNIF = (i) => mapear({ 1: 'Não informado na nota de origem', 2: 'Dispensado do NIF', 3: 'Não exigência do NIF' }, i);

/** FormatarTelefone */
export function formatarTelefone(s) {
  s = s.replace(/[^0-9]/g, '');
  if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
  if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
  return s;
}

function agrupar(intPart) {
  let out = '';
  let count = 0;
  for (let i = intPart.length - 1; i >= 0; i--) {
    if (count > 0 && count % 3 === 0) out = `.${out}`;
    out = intPart[i] + out;
    count++;
  }
  return out;
}

/** strings.Split(%.2f, ".")[1]: a value without "." (NaN/Inf) panics in Go → HTTP 500. */
function partes2(v) {
  const str = fixed(v, 2);
  const partes = str.split('.');
  if (partes.length < 2) {
    const e = new Error(`runtime error: index out of range [1] with length ${partes.length}`);
    e.panico = true;
    throw e;
  }
  return partes;
}

/** FormatarMoeda: "R$ " or "R$ -" + grouped absolute value. */
export function formatarMoeda(v) {
  const [intPart, dec] = partes2(Math.abs(v));
  return `${v < 0 ? 'R$ -' : 'R$ '}${agrupar(intPart)},${dec}`;
}

const formatarMoedaAgrupada = (v) => {
  const [intPart, dec] = partes2(Math.abs(v));
  return `${agrupar(intPart)},${dec}`;
};

export const formatarPercentual = (v) => `${fixed(v, 2).replace('.', ',')}%`;
export const formatarNumeroPercentual = (v) => fixed(v, 2).replace('.', ',');
export const formatarNumeroPercentualOuTraco = (v) => (v === 0 ? '-' : formatarNumeroPercentual(v));
export const formatarPercentualOuTraco = (v) => (v === 0 ? '-' : formatarPercentual(v));
export const formatarValorMonetario = (v) => `R$ ${formatarMoedaAgrupada(v)}`;
/** FormatarValorMonetarioOuTraco (nil pointer or zero → "-"). */
export const formatarValorMonetarioOuTraco = (v) => (v == null || v === 0 ? '-' : `R$ ${formatarMoedaAgrupada(v)}`);

const isDigits = (s) => s !== '' && /^[0-9]+$/.test(s);

/** FormatarData: YYYY-MM-DD → DD/MM/YYYY; empty → "-"; other shapes unchanged. */
export function formatarData(s) {
  s = trimSpace(s);
  if (s === '') return '-';
  if (utf8Len(s) === 10) {
    const year = byteSlice(s, 0, 4); const month = byteSlice(s, 5, 7); const day = byteSlice(s, 8, 10);
    if (isDigits(year) && isDigits(month) && isDigits(day) && byteAt(s, 4) === 0x2d && byteAt(s, 7) === 0x2d) return `${day}/${month}/${year}`;
  }
  return s;
}

/** FormatarDataHora: first 19 bytes YYYY-MM-DDThh:mm:ss → DD/MM/AAAA hh:mm:ss. */
export function formatarDataHora(s) {
  s = trimSpace(s);
  if (s === '') return '-';
  const n = utf8Len(s);
  if (n === 10) return formatarData(s);
  if (n < 19 || byteAt(s, 10) !== 0x54) return s;
  const d10 = byteSlice(s, 0, 10);
  const date = formatarData(d10);
  if (date === d10) return s;
  if (isDigits(byteSlice(s, 11, 13)) && byteAt(s, 13) === 0x3a && isDigits(byteSlice(s, 14, 16)) && byteAt(s, 16) === 0x3a && isDigits(byteSlice(s, 17, 19))) {
    return `${date} ${byteSlice(s, 11, 19)}`;
  }
  return s;
}

/** FormatarCodigoTributacaoNacional: 6 bytes → XX.XX.XX */
export function formatarCodigoTributacaoNacional(s) {
  s = trimSpace(s.replaceAll('.', ''));
  if (utf8Len(s) !== 6) return s;
  return `${byteSlice(s, 0, 2)}.${byteSlice(s, 2, 4)}.${byteSlice(s, 4, 6)}`;
}

/** FormatarNBS: 9 digits → X.XXXX.XX.XXX */
export function formatarNBS(content) {
  const s = content.replace(/[^0-9]/g, '');
  if (s.length !== 9) return content;
  return `${s.slice(0, 1)}.${s.slice(1, 5)}.${s.slice(5, 7)}.${s.slice(7)}`;
}

export function formatarMunicipioUF(municipio, uf) {
  municipio = trimSpace(municipio);
  uf = trimSpace(uf);
  if (municipio === '' && uf === '') return '-';
  if (municipio !== '' && uf !== '') return `${municipio} / ${uf}`;
  return municipio !== '' ? municipio : uf;
}

export function formatarCodigoIBGECEP(ibge, cep) {
  ibge = trimSpace(ibge);
  cep = trimSpace(cep);
  if (ibge === '' && cep === '') return '-';
  if (cep !== '' && utf8Len(cep) === 8) cep = `${byteSlice(cep, 0, 2)}.${byteSlice(cep, 2, 5)}-${byteSlice(cep, 5, 8)}`;
  if (ibge !== '' && cep !== '') return `${ibge} / ${cep}`;
  return ibge !== '' ? ibge : cep;
}

export function tracoSeVazio(s) {
  s = trimSpace(s);
  return s === '' ? '-' : s;
}

export function primeiroNaoVazio(...valores) {
  for (const v of valores) if (trimSpace(v) !== '') return v;
  return '-';
}

export function montarEndereco(...partes) {
  const valores = partes.map((p) => trimSpace(p)).filter((p) => p !== '');
  return valores.length === 0 ? '-' : valores.join(', ');
}
