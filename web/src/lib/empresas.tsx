// Companies registered on this computer (/api/dados) and the one being worked on. The choice of
// the current company is a per-browser convenience (localStorage); the data itself lives in the
// local server's dados.db, so it survives a different port or browser.
//
//   const { atual, empresas, criar, atualizar, excluir, escolher } = useEmpresas();
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiJson, api, ErroApi, mensagemDoErro } from './api';
import type { DadosLista, Empresa, EmpresaPedido } from './tipos';

export const CHAVE_EMPRESA_ATUAL = 'calculadora-empresa-atual';

function lerEscolha(): string | null {
  try {
    return localStorage.getItem(CHAVE_EMPRESA_ATUAL);
  } catch {
    return null;
  }
}
function gravarEscolha(id: string | null): void {
  try {
    if (id) localStorage.setItem(CHAVE_EMPRESA_ATUAL, id);
    else localStorage.removeItem(CHAVE_EMPRESA_ATUAL);
  } catch {
    /* private mode: the choice lasts while the page is open */
  }
}

export interface ContextoEmpresas {
  /** loading the list for the first time */
  carregando: boolean;
  /** message when the list could not be loaded */
  erro: string | null;
  empresas: Empresa[];
  atual: Empresa | null;
  /** folder and file where the data is kept (shown to the person) */
  pasta: string | null;
  arquivo: string | null;
  escolher: (id: string) => void;
  criar: (dados: EmpresaPedido) => Promise<Empresa>;
  atualizar: (id: string, dados: Partial<EmpresaPedido>) => Promise<Empresa>;
  excluir: (id: string) => Promise<void>;
  recarregar: () => Promise<void>;
}

const Contexto = createContext<ContextoEmpresas | null>(null);

const porNome = (a: Empresa, b: Empresa) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });

export function EmpresasProvider({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<DadosLista | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [escolhida, setEscolhida] = useState<string | null>(lerEscolha);

  const recarregar = useCallback(async () => {
    try {
      const d = await apiJson<DadosLista>('/api/dados');
      setLista({ ...d, empresas: [...d.empresas].sort(porNome) });
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const empresas = useMemo(() => lista?.empresas ?? [], [lista]);
  // a remembered company that no longer exists ("Apagar tudo", another data folder): forget it
  useEffect(() => {
    if (lista && escolhida && !lista.empresas.some((e) => e.id === escolhida)) {
      setEscolhida(null);
      gravarEscolha(null);
    }
  }, [lista, escolhida]);
  const atual = empresas.find((e) => e.id === escolhida) ?? empresas[0] ?? null;

  const escolher = useCallback((id: string) => {
    setEscolhida(id);
    gravarEscolha(id);
  }, []);

  const criar = useCallback(
    async (dados: EmpresaPedido) => {
      const nova = await apiJson<Empresa>('/api/dados/empresas', { method: 'POST', body: dados });
      setLista((l) => (l ? { ...l, empresas: [...l.empresas.filter((e) => e.id !== nova.id), nova].sort(porNome) } : l));
      escolher(nova.id);
      return nova;
    },
    [escolher],
  );

  const atualizar = useCallback(async (id: string, dados: Partial<EmpresaPedido>) => {
    const nova = await apiJson<Empresa>(`/api/dados/empresas/${encodeURIComponent(id)}`, { method: 'PUT', body: dados });
    setLista((l) => (l ? { ...l, empresas: l.empresas.map((e) => (e.id === id ? nova : e)).sort(porNome) } : l));
    return nova;
  }, []);

  const excluir = useCallback(
    async (id: string) => {
      const r = await api(`/api/dados/empresas/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!r.ok && r.status !== 404) throw new ErroApi('http', mensagemDoErro(r), r.status, r.body);
      setLista((l) => (l ? { ...l, empresas: l.empresas.filter((e) => e.id !== id) } : l));
      if (escolhida === id) {
        setEscolhida(null);
        gravarEscolha(null);
      }
    },
    [escolhida],
  );

  const valor = useMemo<ContextoEmpresas>(
    () => ({ carregando, erro, empresas, atual, pasta: lista?.pasta ?? null, arquivo: lista?.arquivo ?? null, escolher, criar, atualizar, excluir, recarregar }),
    [carregando, erro, empresas, atual, lista, escolher, criar, atualizar, excluir, recarregar],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useEmpresas(): ContextoEmpresas {
  const c = useContext(Contexto);
  if (!c) throw new Error('useEmpresas fora de <EmpresasProvider>');
  return c;
}

export const NOMES_REGIME: Record<Empresa['regime'], string> = {
  simples: 'Simples Nacional',
  regular: 'Lucro Presumido ou Lucro Real',
};
