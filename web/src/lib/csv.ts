// Spreadsheet export that opens right in Excel in Portuguese: UTF-8 with BOM, ';' between columns,
// decimal comma, CRLF line ends, quotes where needed. Text that a spreadsheet would run as a
// formula (=, +, -, @ at the start) gets a leading apostrophe. Codes (access key, CNPJ, NCM, CST,
// cClassTrib…) go as the text formula ="000001", so Excel keeps the leading zeros and the 44 digits.
import { ehDecimal, formatarDecimal } from './decimal';

export type TipoColuna = 'texto' | 'decimal' | 'inteiro' | 'data' | 'percentual' | 'codigo';

/** Only digits, letters, dots, hyphens and slashes become ="…": nothing that could run as a formula. */
const CODIGO_SEGURO = /^[0-9A-Za-z.\-/]+$/;

export interface ColunaCsv<T> {
  titulo: string;
  valor: (linha: T) => string | number | boolean | null | undefined;
  /** decimal → "1234,50" (no thousand separator); data "AAAA-MM-DD" → "DD/MM/AAAA"; percentual "12.5" → "12,5";
   *  codigo "000001" → ="000001" (Excel keeps it as text: leading zeros, long digit strings) */
  tipo?: TipoColuna;
  /** places for decimal (default: as the value has) */
  casas?: number;
}

const BOM = '﻿';
const SEPARADOR = ';';
const FIM_LINHA = '\r\n';

/** One cell, quoted when it has ; " CR LF or spaces at the ends. */
export function celulaCsv(v: string): string {
  return /[;"\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function formatar<T>(c: ColunaCsv<T>, linha: T): string {
  const v = c.valor(linha);
  if (v == null || v === '') return '';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  const tipo = c.tipo ?? 'texto';
  if ((tipo === 'decimal' || tipo === 'percentual') && ehDecimal(v)) {
    const t = c.casas != null ? formatarDecimal(v, c.casas, c.casas) : String(v).replace('.', ',');
    return t.replace(/\./g, ''); // no thousand separator in spreadsheets
  }
  if (tipo === 'inteiro') return String(v);
  if (tipo === 'data' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  const s = String(v);
  if (tipo === 'codigo' && CODIGO_SEGURO.test(s)) return `="${s}"`;
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** CSV text (with BOM) of `linhas` under the given columns. */
export function gerarCsv<T>(colunas: ColunaCsv<T>[], linhas: T[]): string {
  const cabecalho = colunas.map((c) => celulaCsv(c.titulo)).join(SEPARADOR);
  const corpo = linhas.map((l) => colunas.map((c) => celulaCsv(formatar(c, l))).join(SEPARADOR));
  return BOM + [cabecalho, ...corpo].join(FIM_LINHA) + FIM_LINHA;
}

/** Saves a text or Blob as a file in the person's Downloads (the blob URL is revoked afterwards). */
export function baixarArquivo(nome: string, conteudo: string | Blob, tipo = 'text/plain;charset=utf-8'): void {
  const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** gerarCsv + baixarArquivo ("Baixar planilha (CSV)"). */
export function baixarCsv<T>(nome: string, colunas: ColunaCsv<T>[], linhas: T[]): void {
  baixarArquivo(nome.endsWith('.csv') ? nome : `${nome}.csv`, gerarCsv(colunas, linhas), 'text/csv;charset=utf-8');
}

/** Period of the months in a file name: "2026-04", "2025-09-a-2026-05", or "sem-mes" (any order, repeats ignored). */
export function periodoDeArquivo(meses: Iterable<string | null | undefined>): string {
  const todos = [...new Set([...meses].filter((m): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)))].sort();
  if (!todos.length) return 'sem-mes';
  return todos.length > 1 ? `${todos[0]}-a-${todos.at(-1)}` : (todos[0] as string);
}

/** File-name-safe text ("Padaria São João Ltda." → "padaria-sao-joao-ltda"). */
export const nomeDeArquivo = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'arquivo';
