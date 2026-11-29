// Errors of the official calculator (REG-xxx, VAL-xxx) tied to the field that caused them (E8),
// so the screen can show each one next to that field and take the person there.
//
// The official answer gives a JSON pointer into the request it received (x.entrada): "#/municipio",
// "#/itens/0/cClassTrib", "#/itens/-1/tpDoc". The pointer alone is not enough: REG-005 points to
// "#/itens/0/cClassTrib" also when the code that does not exist is the one of the regular taxation
// group (tributacaoRegular) or of the Imposto Seletivo group. The detail says which: "(Imposto
// Seletivo)" or "(CBS e IBS)" plus "código 000000", matched against the values that were sent.
import { MSG_ANTES_DE_2026, TIPOS_DOC } from '../../lib/regras/regular';
import type { ErroOficial, OperacaoRegular, ResultadoRegular } from '../../lib/tipos';

export type CampoErro =
  | 'data'
  | 'municipio'
  | 'tpDoc'
  | 'item'
  | 'cClassTrib'
  | 'cst'
  | 'ncm'
  | 'nbs'
  | 'baseCalculo'
  | 'tributacaoRegular.cst'
  | 'tributacaoRegular.cClassTrib'
  | 'impostoSeletivo.cst'
  | 'impostoSeletivo.cClassTrib'
  | 'impostoSeletivo.baseCalculo'
  | 'impostoSeletivo.quantidade'
  | 'impostoSeletivo.unidade'
  | 'geral';

/** Where each field is, in plain words ("Corrigir: classificação da tributação regular"). */
export const ROTULO_CAMPO: Record<CampoErro, string> = {
  data: 'data do fato gerador',
  municipio: 'município do IBS',
  tpDoc: 'tipo de documento',
  item: 'dados do item',
  cClassTrib: 'classificação tributária do item',
  cst: 'CST do item',
  ncm: 'NCM do item',
  nbs: 'NBS do item',
  baseCalculo: 'base de cálculo do item',
  'tributacaoRegular.cst': 'CST da tributação regular',
  'tributacaoRegular.cClassTrib': 'classificação da tributação regular',
  'impostoSeletivo.cst': 'CST do Imposto Seletivo',
  'impostoSeletivo.cClassTrib': 'classificação do Imposto Seletivo',
  'impostoSeletivo.baseCalculo': 'base do Imposto Seletivo',
  'impostoSeletivo.quantidade': 'quantidade do Imposto Seletivo',
  'impostoSeletivo.unidade': 'unidade do Imposto Seletivo',
  geral: 'nota',
};

/** Fields edited inside the item editor (the others are always visible in the row). */
export const CAMPOS_DO_EDITOR: ReadonlySet<CampoErro> = new Set<CampoErro>([
  'item',
  'cClassTrib',
  'cst',
  'ncm',
  'nbs',
  'baseCalculo',
  'tributacaoRegular.cst',
  'tributacaoRegular.cClassTrib',
  'impostoSeletivo.cst',
  'impostoSeletivo.cClassTrib',
  'impostoSeletivo.baseCalculo',
  'impostoSeletivo.quantidade',
  'impostoSeletivo.unidade',
]);

export interface ErroDeCampo {
  codigo: string | null;
  /** what happened and what to do, in plain words */
  mensagem: string;
  /** the official text, as it came */
  detalhe: string;
  campo: CampoErro;
  /** index in op.itens; null = the operation */
  item: number | null;
  /** value sent for the field; the error stops showing once the field holds another value */
  enviado: string | null;
}

const texto = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

/** Value at a dotted path of an object ("impostoSeletivo.cClassTrib"). */
function noCaminho(o: unknown, caminho: string): unknown {
  let atual: unknown = o;
  for (const p of caminho.split('.')) {
    if (atual == null || typeof atual !== 'object') return undefined;
    atual = (atual as Record<string, unknown>)[p];
  }
  return atual;
}

const ehIS = (detalhe: string): boolean => /imposto seletivo/i.test(detalhe);
const codigoDoDetalhe = (detalhe: string): string | null => /c[oó]digo\s+([0-9A-Za-z]+)/i.exec(detalhe)?.[1] ?? null;
const anoDoDetalhe = (detalhe: string): number | null => {
  const a = /data\s+(\d{4})-\d{2}-\d{2}/i.exec(detalhe)?.[1];
  return a ? Number(a) : null;
};

type EntradaItem = Record<string, unknown>;

/** Field of one item error, from the pointer's last part and the detail. */
function campoDoItem(parte: string | undefined, detalhe: string, enviado: EntradaItem | undefined): CampoErro {
  const cod = codigoDoDetalhe(detalhe);
  if (parte === 'cClassTrib' || parte === 'cst') {
    if (ehIS(detalhe)) return parte === 'cst' ? 'impostoSeletivo.cst' : 'impostoSeletivo.cClassTrib';
    // "(CBS e IBS)": the item's own code, or the regular taxation group's
    if (cod && texto(enviado?.[parte]) !== cod && texto(noCaminho(enviado, `tributacaoRegular.${parte}`)) === cod) return parte === 'cst' ? 'tributacaoRegular.cst' : 'tributacaoRegular.cClassTrib';
    return parte;
  }
  if (parte === 'baseCalculo') return ehIS(detalhe) ? 'impostoSeletivo.baseCalculo' : 'baseCalculo';
  if (parte === 'ncm' || parte === 'nbs') return parte;
  if ((parte === 'quantidade' || parte === 'unidade') && ehIS(detalhe)) return parte === 'quantidade' ? 'impostoSeletivo.quantidade' : 'impostoSeletivo.unidade';
  if (/base de c[aá]lculo/i.test(detalhe)) return 'baseCalculo';
  return 'item';
}

/** Plain message for an official error tied to a field. */
export function mensagemDoErro(e: ErroOficial, campo: CampoErro, tpDoc: unknown): string {
  const detalhe = e.detail ?? e.title ?? '';
  const cod = codigoDoDetalhe(detalhe);
  /** "000000 " or "" (the code, when the detail has one) */
  const c = cod ? `${cod} ` : '';
  const ano = anoDoDetalhe(detalhe);
  switch (e.code) {
    case 'REG-005':
      if (campo === 'impostoSeletivo.cClassTrib') return ano != null && ano < 2027 ? 'O Imposto Seletivo só existe a partir de 2027: tire o grupo do Imposto Seletivo deste item para calcular a CBS e o IBS.' : `A classificação ${c}do Imposto Seletivo não existe na tabela oficial nesta data. Escolha outra.`;
      if (campo === 'tributacaoRegular.cClassTrib') return `A classificação ${c}da tributação regular não existe na tabela oficial nesta data. Escolha outra ou deixe de usar esse grupo.`;
      return `A classificação ${c}não existe na tabela oficial nesta data. Escolha outra.`;
    case 'REG-004':
      if (campo === 'impostoSeletivo.cst') return ano != null && ano < 2027 ? 'O Imposto Seletivo só existe a partir de 2027: tire o grupo do Imposto Seletivo deste item para calcular a CBS e o IBS.' : `O CST ${c}do Imposto Seletivo não existe na tabela oficial nesta data. Corrija o CST.`;
      if (campo === 'tributacaoRegular.cst') return `O CST ${c}da tributação regular não existe na tabela oficial nesta data. Corrija o CST.`;
      return `O CST ${c}não existe na tabela oficial nesta data. Escolha a classificação de novo: o CST são os 3 primeiros dígitos dela.`;
    case 'REG-029': {
      const doc = TIPOS_DOC[Number(tpDoc)] ?? 'este documento';
      return `A classificação ${c}não vale para ${doc}. Escolha uma classificação aceita nesse documento.`;
    }
    case 'REG-025':
      return 'Informe a base de cálculo deste item.';
    case 'REG-021':
      return 'Informe a data do fato gerador.';
    case 'REG-028':
      return ano != null && ano < 2026 ? MSG_ANTES_DE_2026 : 'O tipo de documento não vale nesta data. Confira a data do fato gerador.';
    case 'VAL-001':
      if (campo === 'municipio') return 'Escolha o município onde o IBS é devido.';
      break;
    default:
      break;
  }
  if (campo === 'baseCalculo' && /negativ/i.test(detalhe)) return 'A base calculada pelos valores da nota ficou negativa. Digite a base de cálculo deste item.';
  return detalhe || e.code || 'A calculadora oficial recusou estes dados.';
}

/** Every error of one result, tied to its field. */
export function errosDoCalculo(x: ResultadoRegular): ErroDeCampo[] {
  const entrada = (x.entrada ?? {}) as Record<string, unknown>;
  const itens = (Array.isArray(entrada.itens) ? entrada.itens : []) as EntradaItem[];
  const out: ErroDeCampo[] = [];

  const ligar = (e: ErroOficial, nObj: number | null) => {
    const detalhe = e.detail ?? e.title ?? '';
    const p = /^#\/itens\/(-?\d+)(?:\/(\w+))?/.exec(e.pointer ?? '');
    let campo: CampoErro = 'geral';
    let item: number | null = null;
    let enviado: string | null = null;
    if (e.pointer === '#/municipio') {
      campo = 'municipio';
      enviado = texto(entrada.municipio);
    } else if (e.pointer === '#/dhFatoGerador' || e.code === 'REG-021') {
      campo = 'data';
      enviado = texto(entrada.dhFatoGerador)?.slice(0, 10) ?? null;
    } else if (p && Number(p[1]) < 0) {
      // operation-level (the official engine reports them on item -1)
      if (p[2] === 'tpDoc') {
        const ano = anoDoDetalhe(detalhe);
        campo = ano != null && ano < 2026 ? 'data' : 'tpDoc';
        enviado = campo === 'data' ? (texto(entrada.dhFatoGerador)?.slice(0, 10) ?? null) : texto(entrada.tpDoc);
      }
    } else if (p || nObj != null) {
      const i = p ? Number(p[1]) : itens.findIndex((it) => Number(it.numero) === nObj);
      item = i >= 0 ? i : null;
      campo = campoDoItem(p?.[2], detalhe, item != null ? itens[item] : undefined);
      enviado = item != null && campo !== 'item' ? texto(noCaminho(itens[item], campo)) : null;
    }
    out.push({ codigo: e.code ?? null, mensagem: mensagemDoErro(e, campo, entrada.tpDoc), detalhe, campo, item, enviado });
  };

  for (const e of x.resposta?.errors ?? []) ligar(e, null);
  for (const o of x.resposta?.objetos ?? []) for (const e of o.erros ?? []) ligar(e, o.nObj ?? null);
  // not calculated and no detail at all (e.g. a server failure)
  if (x.status !== 200 && !out.length) out.push({ codigo: null, mensagem: x.resposta?.detail ?? `A calculadora oficial respondeu com o erro ${x.status}.`, detalhe: x.resposta?.detail ?? '', campo: 'geral', item: null, enviado: null });
  return out;
}

/** Current value of a field of the operation (same text form as `enviado`). */
export function valorAtual(op: OperacaoRegular, campo: CampoErro, item: number | null): string | null {
  if (campo === 'data') return texto(op.data);
  if (campo === 'municipio') return texto(op.municipio);
  if (campo === 'tpDoc') return texto(op.tpDoc);
  if (item == null || campo === 'item' || campo === 'geral') return null;
  return texto(noCaminho(op.itens[item], campo));
}

/**
 * Errors still true for the operation as it is now: an error tied to a field disappears once the
 * field holds another value than the one sent (general ones stay until the next calculation).
 */
export function errosVigentes(op: OperacaoRegular, erros: ErroDeCampo[]): ErroDeCampo[] {
  return erros.filter((e) => {
    if (e.campo === 'geral' || e.campo === 'item') return true;
    if (e.item != null && !op.itens[e.item]) return false;
    return valorAtual(op, e.campo, e.item) === e.enviado;
  });
}

/** "Classificação ... Escolha outra. (REG-005)" */
export const textoErro = (e: ErroDeCampo): string => (e.codigo ? `${e.mensagem} (${e.codigo})` : e.mensagem);
