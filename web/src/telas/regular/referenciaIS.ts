// Classifications of the Imposto Seletivo (official dados abertos), cached per date for the
// session like lib/referencia.ts does for CBS/IBS. Empty before 2027 (the IS starts in 2027).
import { apiJson } from '../../lib/api';
import { hoje } from '../../lib/datas';
import type { ClassificacaoTributaria } from '../../lib/tipos';

const cache = new Map<string, Promise<ClassificacaoTributaria[]>>();

export function buscarClassificacoesIS(data?: string | null): Promise<ClassificacaoTributaria[]> {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(data ?? '') ? (data as string) : hoje();
  let p = cache.get(d);
  if (!p) {
    p = apiJson<ClassificacaoTributaria[]>(`/api/calculadora/dados-abertos/classificacoes-tributarias/imposto-seletivo?data=${d}`);
    cache.set(d, p);
    p.catch(() => cache.delete(d));
  }
  return p;
}

/** Clears the cache (tests). */
export const limparCacheIS = (): void => cache.clear();
