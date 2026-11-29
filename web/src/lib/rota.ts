// Hash routing (#/simples, #/regular/…, #/consultas?aba=ncm). The server only serves files, so the
// route lives after the "#": reloading or sharing a link always opens the same screen.
import { useSyncExternalStore } from 'react';

export const TELAS = ['inicio', 'simples', 'regular', 'meses', 'empresas', 'consultas', 'danfse', 'ajuda', 'api', 'vitrine'] as const;
export type Tela = (typeof TELAS)[number];

export function telaDeCalculo(tela: Tela | null): boolean {
  return tela === 'simples' || tela === 'regular';
}

export interface Rota {
  /** screen id, or null for "#/" / an unknown address */
  tela: Tela | null;
  /** segments after the screen ("#/ajuda/glossario" → ["glossario"]) */
  partes: string[];
  /** query after "?" */
  busca: URLSearchParams;
  /** the hash as it is ("#/simples") */
  bruto: string;
}

export function lerRota(hash: string = typeof location === 'undefined' ? '' : location.hash): Rota {
  const semCerquilha = hash.replace(/^#\/?/, '');
  const [caminho = '', consulta = ''] = semCerquilha.split('?');
  const segmentos = caminho.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const primeiro = segmentos[0] ?? '';
  const tela = (TELAS as readonly string[]).includes(primeiro) ? (primeiro as Tela) : null;
  return { tela, partes: tela ? segmentos.slice(1) : segmentos, busca: new URLSearchParams(consulta), bruto: hash };
}

/** Link target for a screen ("simples" → "#/simples"; extra parts and query optional). */
export function hrefDe(tela: Tela, partes: string[] = [], busca?: Record<string, string>): string {
  const q = busca && Object.keys(busca).length ? `?${new URLSearchParams(busca).toString()}` : '';
  return `#/${[tela, ...partes.map(encodeURIComponent)].join('/')}${q}`;
}

/** Goes to a screen. `substituir` replaces the history entry (no new "back" step). */
export function navegar(destino: string, { substituir = false } = {}): void {
  const hash = destino.startsWith('#') ? destino : `#${destino.startsWith('/') ? '' : '/'}${destino}`;
  if (substituir) {
    history.replaceState(history.state, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = hash;
  }
}

function assinar(fn: () => void): () => void {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
}

/** Current route; re-renders on every hash change. */
export function useRota(): Rota {
  const hash = useSyncExternalStore(assinar, () => location.hash, () => '');
  return lerRota(hash);
}
