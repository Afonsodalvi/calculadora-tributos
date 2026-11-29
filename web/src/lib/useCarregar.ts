// Loads async data into a component: { dados, erro, carregando, recarregar }. The previous call is
// aborted when the dependencies change or the component leaves.
//   const { dados, erro, carregando } = useCarregar((sinal) => apiJson<SimplesInfo>('/api/simples/info', { signal: sinal }), []);
import { useCallback, useEffect, useRef, useState } from 'react';
import { ehAbortado } from './api';

export interface Carregamento<T> {
  dados: T | null;
  /** message ready for the screen */
  erro: string | null;
  carregando: boolean;
  recarregar: () => void;
}

export function useCarregar<T>(buscar: (sinal: AbortSignal) => Promise<T>, deps: readonly unknown[]): Carregamento<T> {
  const [estado, setEstado] = useState<{ dados: T | null; erro: string | null; carregando: boolean }>({ dados: null, erro: null, carregando: true });
  const [vez, setVez] = useState(0);
  const buscarRef = useRef(buscar);
  buscarRef.current = buscar;

  useEffect(() => {
    const ctl = new AbortController();
    setEstado((e) => ({ ...e, carregando: true, erro: null }));
    buscarRef
      .current(ctl.signal)
      .then((dados) => {
        if (!ctl.signal.aborted) setEstado({ dados, erro: null, carregando: false });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || ehAbortado(e)) return;
        setEstado((s) => ({ ...s, erro: e instanceof Error ? e.message : String(e), carregando: false }));
      });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, vez]);

  const recarregar = useCallback(() => setVez((v) => v + 1), []);
  return { ...estado, recarregar };
}
