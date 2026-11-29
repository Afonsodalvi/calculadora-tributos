// What the rows of the review and of the result share with the screen: the edit actions, the
// errors and pending items per operation, the open editors, and "take me to this field".
import { createContext, useContext } from 'react';
import type { ClassificacaoTributaria, ItemOperacao, OperacaoRegular, ResultadoRegular } from '../../lib/tipos';
import type { ErroDeCampo } from './erros';
import type { Pendencia } from './estado';

export type CampoFoco =
  | ErroDeCampo['campo']
  | Pendencia['campo']
  | 'aliquotasIS'
  | 'inclusao'
  | 'remover'
  | 'editar-item'
  | 'alterar-municipio';

export interface AlvoFoco {
  /** null = outside the operations (the 2027 rates) */
  notaId: string | null;
  campo: CampoFoco;
  item?: number | null;
}

export interface ContextoRegular {
  atualizar: (notaId: string, f: (op: OperacaoRegular) => OperacaoRegular) => void;
  atualizarItem: (notaId: string, i: number, f: (it: ItemOperacao) => ItemOperacao) => void;
  remover: (notaId: string) => void;
  incluirMesmoAssim: (notaId: string, incluir: boolean) => void;
  /** focuses a field, opening its editor and showing its row first */
  pedirFoco: (alvo: AlvoFoco) => void;
  /** município editors open in the rows (chaveEditorMunicipio) */
  abertos: ReadonlySet<string>;
  abrir: (chave: string, aberto: boolean) => void;
  /** opens the item editor (a dialog) of item `item` of the operation */
  editarItem: (notaId: string, item: number) => void;
  /** errors of the last calculation still true for the operation as it is now */
  erros: ReadonlyMap<string, ErroDeCampo[]>;
  pendencias: ReadonlyMap<string, Pendencia[]>;
  resultados: ReadonlyMap<string, ResultadoRegular>;
  /** "Londrina/PR" by IBGE code (filled as the names load) */
  nomes: ReadonlyMap<number, string>;
  /** classifications of today's table by code (labels of the rows) */
  descricoes: ReadonlyMap<string, ClassificacaoTributaria>;
  /** invoices of another CNPJ kept by "Incluir mesmo assim" */
  incluidasDeOutro: ReadonlySet<string>;
  /** printing: render every row and every detail */
  imprimindo: boolean;
}

export const Contexto = createContext<ContextoRegular | null>(null);

export function useRegular(): ContextoRegular {
  const c = useContext(Contexto);
  if (!c) throw new Error('useRegular fora da tela do regime regular');
  return c;
}

const limpar = (s: string): string => s.replace(/[^A-Za-z0-9_-]+/g, '_');

/** DOM id of a field of an operation (the target of "Corrigir" and of the pending list). */
export function idCampo(notaId: string | null, campo: CampoFoco | string, item?: number | null): string {
  if (notaId == null) return `reg-${limpar(campo)}`;
  return `reg-${limpar(notaId)}-${limpar(campo)}${item != null ? `-i${item}` : ''}`;
}

export const chaveEditorMunicipio = (notaId: string): string => `${notaId}#municipio`;
