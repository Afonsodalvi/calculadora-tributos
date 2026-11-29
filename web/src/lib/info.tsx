// /api/info loaded once by the shell: official database version (footer, print header) and
// whether the server requires a token. useInfo() returns null while loading or when it failed.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiJson } from './api';
import type { Info } from './tipos';

const Contexto = createContext<{ info: Info | null; recarregar: () => void }>({ info: null, recarregar: () => {} });

export function InfoProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let ativo = true;
    apiJson<Info>('/api/info')
      .then((i) => ativo && setInfo(i))
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [vez]);
  return <Contexto.Provider value={{ info, recarregar: () => setVez((v) => v + 1) }}>{children}</Contexto.Provider>;
}

export const useInfo = (): Info | null => useContext(Contexto).info;
export const useRecarregarInfo = (): (() => void) => useContext(Contexto).recarregar;

/** "V0073 (09/11/2026)" */
export function versaoDaBase(info: Info | null): string | null {
  const v = info?.versaoBase;
  if (!v?.v) return null;
  const d = String(v.d ?? '').slice(0, 10).split('-').reverse().join('/');
  return d ? `${v.v} (${d})` : v.v;
}
