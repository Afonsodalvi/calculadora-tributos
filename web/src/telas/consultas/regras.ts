// Pure rules of the Consultas screen: classification search with everyday words, pagination,
// NCM/NBS code checks, reference-rate messages and the official database version in plain words.
import { contemTermos, dataBR, pctBR, semAcento } from '../../lib/formato';
import type { ClassificacaoTributaria, Info } from '../../lib/tipos';

// ── Classification search ────────────────────────────────────────────────────

/**
 * Everyday words → words the official descriptions use. A classification matches when it has every
 * typed word (as before) OR every word of one of the expansions of a popular term found in the text.
 * Keys are written without accents; expansions are shown to the person, so they keep them (the search
 * ignores accents and case).
 */
export const SINONIMOS: { termos: string[]; buscar: string[] }[] = [
  { termos: ['cesta basica'], buscar: ['alimentação humana', 'alimentos destinados ao consumo humano', 'hortícolas frutas ovos'] },
  { termos: ['alimento', 'alimentos', 'comida', 'mercado', 'supermercado'], buscar: ['alimentação humana', 'alimentos destinados ao consumo humano', 'hortícolas frutas ovos', 'nutrição'] },
  { termos: ['remedio', 'remedios', 'medicamento', 'medicamentos', 'farmacia', 'drogaria'], buscar: ['medicamentos', 'farmácias de manipulação', 'soros ou vacinas'] },
  { termos: ['vacina', 'vacinas'], buscar: ['soros ou vacinas'] },
  { termos: ['transporte', 'onibus', 'passagem', 'passageiros', 'frete', 'metro', 'trem'], buscar: ['transporte'] },
  { termos: ['escola', 'faculdade', 'universidade', 'curso', 'ensino', 'educacao', 'creche'], buscar: ['educação', 'Prouni'] },
  { termos: ['saude', 'medico', 'medica', 'hospital', 'clinica', 'consulta medica', 'dentista', 'laboratorio'], buscar: ['saúde humana', 'dispositivos médicos', 'assistência à saúde', 'emergência de saúde'] },
  { termos: ['plano de saude', 'convenio medico'], buscar: ['planos de assistência à saúde'] },
  { termos: ['livro', 'livros', 'jornal', 'jornais', 'revista', 'revistas', 'papel'], buscar: ['livros jornais periódicos'] },
  { termos: ['aluguel', 'alugueis', 'locacao', 'arrendamento'], buscar: ['locação', 'arrendamento'] },
  { termos: ['imovel', 'imoveis', 'casa', 'apartamento', 'terreno', 'loteamento', 'incorporacao'], buscar: ['imóveis', 'imóvel', 'imobiliária', 'parcelamento do solo'] },
  { termos: ['restaurante', 'restaurantes', 'bar', 'bares', 'lanchonete', 'gorjeta'], buscar: ['bares e restaurantes', 'fornecimento de alimentação'] },
  { termos: ['hotel', 'hoteis', 'pousada', 'hospedagem', 'parque'], buscar: ['hotelaria', 'parques'] },
  { termos: ['turismo', 'viagem', 'agencia de viagem'], buscar: ['agências de turismo', 'hotelaria'] },
  { termos: ['advogado', 'contador', 'contabilidade', 'engenheiro', 'arquiteto', 'profissional liberal', 'consultoria'], buscar: ['profissões intelectuais'] },
  { termos: ['absorvente', 'absorventes', 'higiene', 'limpeza', 'sabonete', 'fralda'], buscar: ['absorventes', 'higiene pessoal e limpeza'] },
  { termos: ['agro', 'agricultura', 'rural', 'fazenda', 'pecuaria', 'pesca', 'adubo', 'semente'], buscar: ['agropecuários', 'produtor rural', 'insumos agropecuários', 'pesqueiros'] },
  { termos: ['combustivel', 'combustiveis', 'gasolina', 'diesel', 'etanol', 'posto'], buscar: ['combustíveis', 'gasolina', 'hidrocarbonetos'] },
  { termos: ['energia', 'luz', 'eletricidade'], buscar: ['energia elétrica'] },
  { termos: ['banco', 'bancos', 'financeiro', 'financeira', 'emprestimo', 'seguro'], buscar: ['serviço financeiro', 'serviços financeiros', 'resseguro'] },
  { termos: ['deficiencia', 'acessibilidade', 'pcd', 'cadeira de rodas'], buscar: ['pessoas com deficiência', 'acessibilidade'] },
  { termos: ['cultura', 'show', 'evento', 'eventos', 'cinema', 'teatro', 'musica', 'artista'], buscar: ['artísticas culturais', 'fonogramas'] },
  { termos: ['esporte', 'academia', 'clube'], buscar: ['desport'] },
  { termos: ['exportacao', 'exportar', 'exterior'], buscar: ['exporta'] },
  { termos: ['importacao', 'importar'], buscar: ['importa'] },
  { termos: ['doacao', 'brinde', 'amostra', 'bonificacao'], buscar: ['doações', 'doação', 'amostras grátis', 'bonificações'] },
  { termos: ['zona franca', 'manaus'], buscar: ['ZFM'] },
  { termos: ['igreja', 'templo', 'religiosa'], buscar: ['entidades religiosas'] },
  { termos: ['carro', 'carros', 'automovel', 'veiculo', 'veiculos', 'taxi'], buscar: ['automóveis', 'automotivo'] },
  { termos: ['mei', 'nanoempreendedor', 'microempreendedor'], buscar: ['nanoempreendedor'] },
  { termos: ['cooperativa', 'cooperativas'], buscar: ['cooperativa'] },
  { termos: ['governo', 'prefeitura', 'orgao publico', 'administracao publica'], buscar: ['administração pública', 'União pelos Estados'] },
  { termos: ['reciclagem', 'residuo', 'residuos', 'sucata'], buscar: ['resíduos sólidos'] },
  { termos: ['ouro'], buscar: ['ouro'] },
];

/** Text a classification is searched in: code, description and treatment. */
const textoDe = (c: ClassificacaoTributaria): string => `${c.codigo} ${c.descricao ?? ''} ${c.descricaoTratamentoTributario ?? ''}`;

/** Whether `frase` (no accents, lower case) contains `termo` as whole words. */
function temPalavras(frase: string, termo: string): boolean {
  return ` ${frase} `.includes(` ${termo} `);
}

/** Expansions that apply to what was typed (popular terms found in it), without repeats. */
export function expansoes(busca: string): string[] {
  const frase = semAcento(busca).replace(/[^a-z0-9]+/g, ' ').trim();
  if (!frase) return [];
  const out = new Set<string>();
  for (const s of SINONIMOS) if (s.termos.some((t) => temPalavras(frase, t))) for (const b of s.buscar) out.add(b);
  return [...out];
}

export interface ResultadoBusca {
  achadas: ClassificacaoTributaria[];
  /** everyday words that widened the search (shown to the person) */
  usados: string[];
}

/** Classifications matching the search: every typed word, or every word of an expansion. */
export function filtrarClassificacoes(lista: ClassificacaoTributaria[], busca: string): ResultadoBusca {
  const t = busca.trim();
  if (!t) return { achadas: lista, usados: [] };
  const usados = expansoes(t);
  const achadas = lista.filter((c) => {
    const texto = textoDe(c);
    return contemTermos(texto, t) || usados.some((u) => contemTermos(texto, u));
  });
  return { achadas, usados };
}

/** Reduction of CBS and IBS in plain words ("60% na CBS e no IBS", "sem redução"). */
export function descreverReducao(c: ClassificacaoTributaria): string {
  const cbs = Number(c.percentualReducaoCbs ?? 0);
  const uf = Number(c.percentualReducaoIbsUf ?? 0);
  const mun = Number(c.percentualReducaoIbsMun ?? 0);
  if (!cbs && !uf && !mun) return 'sem redução';
  const p = (v: number) => pctBR(v, 2, 0);
  if (cbs === uf && uf === mun) return `${p(cbs)} na CBS e no IBS`;
  if (uf === mun) return `CBS ${p(cbs)}, IBS ${p(uf)}`;
  return `CBS ${p(cbs)}, IBS estadual ${p(uf)}, IBS municipal ${p(mun)}`;
}

/** Presumed credit ("para quem vende", "para quem compra", both) or "não". */
export function descreverCreditoPresumido(c: ClassificacaoTributaria): string {
  const f = Boolean(c.indicaCreditoPresumidoFornecedor);
  const a = Boolean(c.indicaCreditoPresumidoAdquirente);
  if (f && a) return 'para quem vende e para quem compra';
  if (f) return 'para quem vende';
  if (a) return 'para quem compra';
  return 'não';
}

/** Which items the classification is for, from its "nomenclatura" ("NBS ou NCM", "NCM", "NBS", "Não possui"). */
export function descreverNomenclatura(n: string | null | undefined): string | null {
  const t = semAcento(n ?? '').trim();
  if (!t) return null;
  const ncm = /\bncm\b/.test(t);
  const nbs = /\bnbs\b/.test(t);
  if (ncm && nbs) return 'Para mercadorias (NCM) e serviços (NBS)';
  if (ncm) return 'Para mercadorias (NCM)';
  if (nbs) return 'Para serviços (NBS)';
  if (/nao possui/.test(t)) return 'Não depende de NCM nem de NBS';
  return String(n);
}

/** Invoice types accepted by the classification ("NF-e, NFC-e, NFS-e"). */
export const documentosAceitos = (c: ClassificacaoTributaria): string =>
  (c.tiposDfeClassificacao ?? []).map((t) => t.sigla.trim()).filter(Boolean).join(', ') || '—';

// ── Pagination ────────────────────────────────────────────────────────────────

export const POR_PAGINA = 20;

export interface Pagina<T> {
  itens: T[];
  /** 1-based, clamped to the existing pages */
  pagina: number;
  total: number;
  paginas: number;
  /** 1-based position of the first and last item shown (0 when empty) */
  de: number;
  ate: number;
}

export function paginar<T>(lista: T[], pagina: number, porPagina = POR_PAGINA): Pagina<T> {
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const p = Math.min(Math.max(1, Math.floor(pagina) || 1), paginas);
  const inicio = (p - 1) * porPagina;
  const itens = lista.slice(inicio, inicio + porPagina);
  return { itens, pagina: p, total: lista.length, paginas, de: itens.length ? inicio + 1 : 0, ate: inicio + itens.length };
}

// ── NCM / NBS ───────────────────────────────────────────────────────────────

export type CodigoNomenclatura = { tipo: 'ncm' | 'nbs'; codigo: string } | { erro: string };

/** Checks the typed code before asking the server: 8 digits = NCM, 9 digits = NBS. */
export function lerCodigoNomenclatura(texto: string): CodigoNomenclatura {
  const t = texto.trim();
  if (!t) return { erro: 'Digite o código: 8 dígitos para NCM (mercadoria) ou 9 para NBS (serviço).' };
  if (/[^\d.\s-]/.test(t)) return { erro: 'Use só números. Os pontos são opcionais (1006.30.21 ou 10063021).' };
  const codigo = t.replace(/\D/g, '');
  if (codigo.length === 8) return { tipo: 'ncm', codigo };
  if (codigo.length === 9) return { tipo: 'nbs', codigo };
  const n = codigo.length;
  return { erro: `O código tem ${n} ${n === 1 ? 'dígito' : 'dígitos'}. O NCM tem 8 dígitos (mercadorias) e a NBS tem 9 (serviços).` };
}

// ── Reference rates ─────────────────────────────────────────────────────────

/** Plain message when there is no reference rate for the date (the server answers 404). */
export function mensagemSemAliquota(data: string): string {
  const ano = Number(data.slice(0, 4));
  if (ano < 2026) return `A CBS e o IBS começam em 2026: não há alíquota para ${dataBR(data)}.`;
  if (ano >= 2027) {
    return `Ainda não há alíquota de referência oficial para ${ano}. Ela será fixada por resolução do Senado (CBS e IBS de referência) e por lei de cada estado e município. Até lá, informe as alíquotas no cálculo do regime regular.`;
  }
  return `A tabela oficial não tem alíquota para ${dataBR(data)}.`;
}

/** "AAAA-MM-DD" with a real calendar date. */
export function dataValida(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [a, m, dia] = d.split('-').map(Number) as [number, number, number];
  const x = new Date(a, m - 1, dia);
  return a >= 1900 && x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === dia;
}

// ── Official database version ───────────────────────────────────────────────

/**
 * The version of the official tables in plain words ("versão V0074, de 26/11/2026"), from /api/info.
 * Never /api/versao/status: offline it answers "dbAtualizada": false, which only means nobody looked
 * for a newer one on the internet.
 */
export function versaoEmPalavras(info: Pick<Info, 'versaoBase'> | null): string | null {
  const v = info?.versaoBase;
  if (!v?.v) return null;
  const d = String(v.d ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `versão ${v.v}, de ${dataBR(d)}` : `versão ${v.v}`;
}
