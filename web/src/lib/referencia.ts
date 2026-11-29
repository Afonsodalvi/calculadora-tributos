// Official reference tables (dados abertos), cached for the session: UFs, municípios per UF,
// classifications per date. Same caches as the old screen (public/js/regular.js), shared by every
// screen. A failed load is not cached (the next call tries again).
import { apiJson } from './api';
import { hoje } from './datas';
import type { ClassificacaoTributaria, Municipio, Uf } from './tipos';

const DA = '/api/calculadora/dados-abertos';

let ufsCache: Promise<Uf[]> | null = null;
const municipiosCache = new Map<string, Promise<Municipio[]>>();
const classificacoesCache = new Map<string, Promise<ClassificacaoTributaria[]>>();

const semFalha = <T>(chave: string, mapa: Map<string, Promise<T>>, p: Promise<T>): Promise<T> => {
  mapa.set(chave, p);
  p.catch(() => mapa.delete(chave));
  return p;
};

/** The 27 UFs (codigo IBGE, sigla, nome), by sigla. */
export function buscarUfs(): Promise<Uf[]> {
  if (!ufsCache) {
    const p = apiJson<Uf[]>(`${DA}/ufs`).then((l) => [...l].sort((a, b) => a.sigla.localeCompare(b.sigla)));
    ufsCache = p;
    p.catch(() => {
      ufsCache = null;
    });
  }
  return ufsCache;
}

/** Municípios of one UF (by sigla). */
export function buscarMunicipios(sigla: string): Promise<Municipio[]> {
  const k = sigla.toUpperCase();
  return municipiosCache.get(k) ?? semFalha(k, municipiosCache, apiJson<Municipio[]>(`${DA}/ufs/municipios?siglaUf=${encodeURIComponent(k)}`));
}

/** UF of an IBGE município code (its first 2 digits). */
export async function ufDoMunicipio(codigo: number | string): Promise<Uf | null> {
  const cod = Math.floor(Number(codigo) / 100000);
  return (await buscarUfs()).find((u) => u.codigo === cod) ?? null;
}

/** "Londrina/PR" for an IBGE code, or null when unknown. */
export async function nomeMunicipio(codigo: number | string): Promise<string | null> {
  const uf = await ufDoMunicipio(codigo);
  if (!uf) return null;
  const m = (await buscarMunicipios(uf.sigla)).find((x) => x.codigo === Number(codigo));
  return m ? `${m.nome}/${uf.sigla}` : null;
}

/** Every município of Brazil with its UF (27 requests the first time), for a search by name. */
export async function buscarTodosMunicipios(): Promise<(Municipio & { uf: string })[]> {
  const ufs = await buscarUfs();
  const listas = await Promise.all(ufs.map(async (u) => (await buscarMunicipios(u.sigla)).map((m) => ({ ...m, uf: u.sigla }))));
  return listas.flat().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Classifications (cClassTrib) in force on a date (invalid date → today). */
export function buscarClassificacoes(data?: string | null): Promise<ClassificacaoTributaria[]> {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(data ?? '') ? (data as string) : hoje();
  return classificacoesCache.get(d) ?? semFalha(d, classificacoesCache, apiJson<ClassificacaoTributaria[]>(`${DA}/classificacoes-tributarias/cbs-ibs?data=${d}`));
}

/** Option text of a classification, as the old datalist showed it. */
export const rotuloClassificacao = (c: ClassificacaoTributaria): string => `${c.codigo} — ${c.descricaoTratamentoTributario ?? ''}: ${(c.descricao ?? '').slice(0, 110)}`;

/** Clears the caches (tests). */
export function limparCacheReferencia(): void {
  ufsCache = null;
  municipiosCache.clear();
  classificacoesCache.clear();
}
