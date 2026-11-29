// Saving the work on this computer (local server, /api/dados). One hook per piece of state:
//
//   const [dados, setDados, salvo] = useEstadoSalvo(empresa.id, 'simples', () => ({ notas: [] }));
//
// - loads GET /api/dados/empresas/:id/estado/:chave once per empresa (nothing saved yet → `inicial`,
//   version 0: the first save is also checked, so another tab that saved first gives 409);
// - every change is saved ~800 ms after the last one (PUT { dados, versao });
// - 409 (another tab saved first) → status "conflito" with two ways out: use the saved version
//   or keep this one (overwrites);
// - nothing is saved while the load has not succeeded (a failed load must never overwrite the
//   stored data with the empty initial state);
// - hiding the tab saves at once and reads the answer (keepalive when small enough); closing the
//   page with a change that cannot leave in time asks "sair da página?";
// - leaving a screen (menu, another company) with a change not saved yet — or with "Não salvo" —
//   hands it to the provider, which keeps it, retries when the calculator answers again, keeps the
//   header in "Não salvo" and gives it back when the screen opens again;
// - the status of every hook goes to the header (<StatusSalvamento/>: "Salvo às 14:32",
//   "Salvando…", "Não salvo: … [Tentar de novo]").
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { aoMudarConexao, api, ErroApi, ehAbortado, lerToken, mensagemDoErro } from './api';
import type { EstadoSalvo, SalvarEstadoResposta } from './tipos';

export const ESPERA_SALVAR_MS = 800;
export const CHAVE_VALIDA = /^[a-z0-9-]{1,40}$/;
/** Largest body sent with keepalive (the browser's limit is 64 KiB in bytes for all pending ones). */
export const LIMITE_KEEPALIVE = 60_000;
/** Largest saved state the server accepts (src/dados/modulo.js LIMITE_DADOS, 16 MB). */
export const LIMITE_ESTADO = 16 * 1024 * 1024;
/** From this size on, the screens warn that the saved work is getting close to the limit. */
export const AVISO_ESTADO = 12 * 1024 * 1024;
export const MSG_ESTADO_GRANDE =
  'o trabalho salvo desta empresa passou de 16 MB, o máximo que a calculadora guarda. Remova as notas de meses já fechados (o resumo deles continua na tela Meses) para voltar a salvar.';
const MSG_CONFLITO = 'outra aba ou janela salvou estes dados primeiro';
const MSG_SEM_RESPOSTA = 'a calculadora não respondeu';

/** Size in bytes of a text sent as UTF-8 (limits are in bytes, not characters). */
export function tamanhoEmBytes(t: string): number {
  return new TextEncoder().encode(t).length;
}
/** The text fits in `limite` bytes (cheap when it is clearly small). */
const cabe = (t: string, limite: number): boolean => t.length * 3 <= limite || (t.length <= limite && tamanhoEmBytes(t) <= limite);

export type StatusSalvamento =
  | { tipo: 'ocioso' }
  | { tipo: 'carregando' }
  | { tipo: 'pendente' }
  | { tipo: 'salvando' }
  | { tipo: 'salvo'; em: string }
  | { tipo: 'erro'; motivo: string; tentarDeNovo: () => void }
  | { tipo: 'conflito'; motivo: string; usarSalvo: () => void; manterMeu: () => void };

// ── Registry of every hook's status (for the header) ────────────────────────

type Publicar = (id: string, s: StatusSalvamento | null) => void;

/** What a screen left without saving (its data, and the version it was based on). */
export interface TrabalhoDeixado {
  dados: unknown;
  versao: number | null;
  conflito: boolean;
}
/** How the last save request of a hook ended (`dados` = what it carried). */
interface ResultadoVoo {
  ok: boolean;
  versao: number | null;
  conflito: boolean;
  dados: unknown;
}
interface Saida {
  /** keeps a change of a screen that left; `depoisDe` = its save still on the way */
  entregar: (alvo: { empresaId: string; chave: string }, foto: TrabalhoDeixado & { precisa: boolean }, depoisDe: Promise<ResultadoVoo> | null) => void;
  /** gives back what was kept for this company and key (after its pending send ends), or null */
  retomar: (empresaId: string, chave: string) => Promise<TrabalhoDeixado | null>;
  /** something left by a screen is still not saved */
  haPendencias: () => boolean;
}

// three contexts: the stable publish function (used by every hook), the stable registry of work
// left behind, and the summary (header only), so a status change never re-runs the hooks' effects
const ContextoPublicar = createContext<Publicar | null>(null);
const ContextoSaida = createContext<Saida | null>(null);
const ContextoResumo = createContext<StatusSalvamento>({ tipo: 'ocioso' });

const PRIORIDADE: Record<StatusSalvamento['tipo'], number> = { conflito: 6, erro: 5, salvando: 4, pendente: 3, carregando: 2, salvo: 1, ocioso: 0 };

/** Aggregates the status of every saved state: the most urgent wins; among "salvo", the latest time. */
export function resumirStatus(lista: StatusSalvamento[]): StatusSalvamento {
  let melhor: StatusSalvamento = { tipo: 'ocioso' };
  for (const s of lista) {
    if (PRIORIDADE[s.tipo] > PRIORIDADE[melhor.tipo]) melhor = s;
    else if (s.tipo === 'salvo' && melhor.tipo === 'salvo' && s.em > melhor.em) melhor = s;
  }
  return melhor;
}

const caminhoEstado = (empresaId: string, chave: string) => `/api/dados/empresas/${encodeURIComponent(empresaId)}/estado/${encodeURIComponent(chave)}`;

interface Deixado extends TrabalhoDeixado {
  empresaId: string;
  chave: string;
  /** send (or wait) still on the way */
  voo: Promise<void> | null;
}

export function SalvamentoProvider({ children }: { children: ReactNode }) {
  const [mapa, setMapa] = useState<Map<string, StatusSalvamento>>(() => new Map());
  const publicar = useCallback<Publicar>((id, s) => {
    setMapa((m) => {
      if (s === null ? !m.has(id) : m.get(id) === s) return m;
      const novo = new Map(m);
      if (s === null) novo.delete(id);
      else novo.set(id, s);
      return novo;
    });
  }, []);

  // ── work left by screens that closed (menu, another company) before it was saved ──
  const deixados = useRef(new Map<string, Deixado>());
  const idStatus = (k: string) => `deixado:${k}`;
  const largar = useCallback(
    (k: string, p: Deixado) => {
      if (deixados.current.get(k) !== p) return;
      deixados.current.delete(k);
      publicar(idStatus(k), null);
    },
    [publicar],
  );
  const rastrear = (p: Deixado, v: Promise<void>): Promise<void> => {
    p.voo = v;
    void v.then(() => {
      if (p.voo === v) p.voo = null;
    });
    return v;
  };
  const enviar = useCallback(
    (k: string, forcar = false): Promise<void> => {
      const p = deixados.current.get(k);
      if (!p) return Promise.resolve();
      publicar(idStatus(k), { tipo: 'salvando' });
      const corpo = forcar || p.versao == null ? { dados: p.dados } : { dados: p.dados, versao: p.versao };
      const tentarDeNovo = () => void enviar(k);
      return rastrear(
        p,
        (async () => {
          try {
            const r = await api<SalvarEstadoResposta>(caminhoEstado(p.empresaId, p.chave), { method: 'PUT', body: corpo });
            if (deixados.current.get(k) !== p) return;
            if (r.ok) return largar(k, p);
            if (r.status === 409) {
              p.conflito = true;
              publicar(idStatus(k), { tipo: 'conflito', motivo: `${MSG_CONFLITO} (alterações de uma tela que você deixou)`, usarSalvo: () => largar(k, p), manterMeu: () => void enviar(k, true) });
              return;
            }
            publicar(idStatus(k), { tipo: 'erro', motivo: r.status === 413 ? MSG_ESTADO_GRANDE : `${mensagemDoErro(r).replace(/\.+$/, '')} (alterações de uma tela que você deixou)`, tentarDeNovo });
          } catch {
            if (deixados.current.get(k) === p) publicar(idStatus(k), { tipo: 'erro', motivo: `${MSG_SEM_RESPOSTA} (alterações de uma tela que você deixou)`, tentarDeNovo });
          }
        })(),
      );
    },
    [publicar, largar],
  );
  const saida = useMemo<Saida>(
    () => ({
      entregar(alvo, foto, depoisDe) {
        const k = `${alvo.empresaId}/${alvo.chave}`;
        const p: Deixado = { ...alvo, dados: foto.dados, versao: foto.versao, conflito: foto.conflito, voo: null };
        deixados.current.set(k, p);
        publicar(idStatus(k), { tipo: 'salvando' });
        rastrear(
          p,
          (async () => {
            if (depoisDe) {
              const r = await depoisDe;
              if (deixados.current.get(k) !== p) return;
              // the save on the way carried exactly this data and it worked: nothing left to do
              if (r.ok && r.dados === foto.dados) return largar(k, p);
              if (r.ok) {
                p.versao = r.versao;
                p.conflito = false;
              } else if (r.conflito) p.conflito = true;
            } else if (!foto.precisa) return largar(k, p);
            p.voo = null;
            await enviar(k);
          })(),
        );
      },
      async retomar(empresaId, chave) {
        const k = `${empresaId}/${chave}`;
        let p = deixados.current.get(k);
        while (p?.voo) {
          await p.voo;
          p = deixados.current.get(k);
        }
        if (!p) return null;
        largar(k, p);
        return { dados: p.dados, versao: p.versao, conflito: p.conflito };
      },
      haPendencias: () => deixados.current.size > 0,
    }),
    [publicar, enviar, largar],
  );
  useEffect(() => {
    // the calculator answers again: send what was left (a conflict waits for the person's choice)
    const parar = aoMudarConexao((e) => {
      if (e !== 'ok') return;
      for (const [k, p] of deixados.current) if (!p.conflito && !p.voo) void enviar(k);
    });
    const aoSair = (e: BeforeUnloadEvent) => {
      if (deixados.current.size) e.preventDefault();
    };
    window.addEventListener('beforeunload', aoSair);
    return () => {
      parar();
      window.removeEventListener('beforeunload', aoSair);
    };
  }, [enviar]);

  const resumo = useMemo(() => resumirStatus([...mapa.values()]), [mapa]);
  return (
    <ContextoPublicar.Provider value={publicar}>
      <ContextoSaida.Provider value={saida}>
        <ContextoResumo.Provider value={resumo}>{children}</ContextoResumo.Provider>
      </ContextoSaida.Provider>
    </ContextoPublicar.Provider>
  );
}

/** Aggregated save status (header). */
export function useStatusSalvamento(): StatusSalvamento {
  return useContext(ContextoResumo);
}

// ── The hook ────────────────────────────────────────────────────────────────

export interface InfoEstadoSalvo {
  /** loading the saved data (show <Carregando/>; editing is allowed but not saved yet) */
  carregando: boolean;
  /** the saved data could not be loaded (message); nothing is saved until recarregar() works */
  erro: string | null;
  status: StatusSalvamento;
  /** version stored on the server (0 = never saved; null = not loaded yet, no company or the load failed) */
  versao: number | null;
  /** when it was saved last (ISO) */
  atualizadoEm: string | null;
  /** size in bytes of the last state sent (null before the first save of this session) */
  tamanho: number | null;
  /** saves now, without waiting for the pause */
  salvarAgora: () => Promise<void>;
  /** loads again from the server (discards unsaved changes) */
  recarregar: () => void;
}

type Atualizacao<T> = T | ((anterior: T) => T);

export function useEstadoSalvo<T>(empresaId: string | null | undefined, chave: string, inicial: T | (() => T)): [T, (v: Atualizacao<T>) => void, InfoEstadoSalvo] {
  if (!CHAVE_VALIDA.test(chave)) throw new Error(`Chave de estado inválida: ${chave}`);
  const publicar = useContext(ContextoPublicar);
  const saida = useContext(ContextoSaida);
  const id = useId();
  const inicialRef = useRef(inicial);
  inicialRef.current = inicial;
  const fazerInicial = (): T => {
    const i = inicialRef.current;
    return typeof i === 'function' ? (i as () => T)() : i;
  };

  const [dados, setDados] = useState<T>(fazerInicial);
  const [carregando, setCarregando] = useState(Boolean(empresaId));
  /** "empresa/chave" whose load finished (ok, empty or failed): until then the data is not this
   *  company's, also in the render right after the company changes (before the load effect runs) */
  const [carregadoPara, setCarregadoPara] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [status, setStatusEstado] = useState<StatusSalvamento>({ tipo: 'ocioso' });
  const [versao, setVersao] = useState<number | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);
  const [tamanho, setTamanho] = useState<number | null>(null);
  const [vezCarga, setVezCarga] = useState(0);

  // refs: the latest values for the timers and the unload handlers
  const dadosRef = useRef(dados);
  const versaoRef = useRef<number | null>(null);
  const podeSalvar = useRef(false);
  const pendente = useRef(false);
  const emVoo = useRef<Promise<ResultadoVoo> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alvo = useRef<{ empresaId: string; chave: string } | null>(null);
  /** bumped when this hook hands its work to the provider: older saves stop there */
  const geracao = useRef(0);
  const statusRef = useRef(status);
  // the ref follows every change at once (the unload handlers and the hand-off read it outside a render)
  const setStatus = useCallback((s: StatusSalvamento) => {
    statusRef.current = s;
    setStatusEstado(s);
  }, []);

  useEffect(() => {
    publicar?.(id, status);
  }, [publicar, id, status]);
  useEffect(() => () => publicar?.(id, null), [publicar, id]);

  // salvarRef: the timers and the status buttons always call the latest salvar
  const salvarRef = useRef<(forcar?: boolean, keepalive?: boolean) => Promise<void>>(async () => {});
  const agendar = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void salvarRef.current();
    }, ESPERA_SALVAR_MS);
  }, []);

  const conflito = useCallback(
    (): StatusSalvamento => ({ tipo: 'conflito', motivo: MSG_CONFLITO, usarSalvo: () => setVezCarga((v) => v + 1), manterMeu: () => void salvarRef.current(true) }),
    [],
  );

  const salvar = useCallback(
    async (forcar = false, keepalive = false): Promise<void> => {
      const destino = alvo.current;
      if (!destino || !podeSalvar.current) return;
      const minha = geracao.current;
      // captured now: when the empresa changes, this call still saves the previous empresa's data
      let enviados = dadosRef.current;
      let versaoEnviada = versaoRef.current;
      if (emVoo.current) {
        // one request at a time; the change that arrived meanwhile goes right after
        await emVoo.current;
        // the work was handed to the provider meanwhile (screen closed, company changed)
        if (geracao.current !== minha || alvo.current !== destino) return;
        if (!pendente.current && !forcar) return;
        enviados = dadosRef.current;
        versaoEnviada = versaoRef.current;
      }
      const atual = () => alvo.current === destino && geracao.current === minha;
      const tentarDeNovo = () => void salvarRef.current();
      const corpo = forcar || versaoEnviada == null ? { dados: enviados } : { dados: enviados, versao: versaoEnviada };
      const texto = JSON.stringify(corpo);
      const bytes = cabe(texto, LIMITE_KEEPALIVE) ? null : tamanhoEmBytes(texto);
      if (atual()) {
        if (timer.current) {
          clearTimeout(timer.current);
          timer.current = null;
        }
        setTamanho(bytes ?? tamanhoEmBytes(texto));
        if (bytes != null && bytes > LIMITE_ESTADO) {
          // the server would answer 413 to every save: say what to do instead of trying
          pendente.current = true;
          setStatus({ tipo: 'erro', motivo: MSG_ESTADO_GRANDE, tentarDeNovo });
          return;
        }
        pendente.current = false;
        setStatus({ tipo: 'salvando' });
      }
      const p = (async (): Promise<ResultadoVoo> => {
        try {
          const r = await api<SalvarEstadoResposta & { erro?: string }>(caminhoEstado(destino.empresaId, destino.chave), {
            method: 'PUT',
            body: corpo,
            keepalive: keepalive && bytes == null,
          });
          const fim: ResultadoVoo = { ok: r.ok && !!r.body, versao: r.ok && r.body ? r.body.versao : null, conflito: r.status === 409, dados: enviados };
          if (!atual()) return fim; // empresa changed meanwhile (the hand-off reads `fim`)
          if (r.ok && r.body) {
            versaoRef.current = r.body.versao;
            setVersao(r.body.versao);
            setAtualizadoEm(r.body.atualizadoEm);
            setStatus(pendente.current ? { tipo: 'pendente' } : { tipo: 'salvo', em: r.body.atualizadoEm ?? new Date().toISOString() });
            return fim;
          }
          pendente.current = true;
          if (r.status === 409) setStatus(conflito());
          else setStatus({ tipo: 'erro', motivo: r.status === 413 ? MSG_ESTADO_GRANDE : mensagemDoErro(r), tentarDeNovo });
          return fim;
        } catch (e) {
          const fim: ResultadoVoo = { ok: false, versao: null, conflito: false, dados: enviados };
          if (!atual()) return fim;
          pendente.current = true;
          const motivo = e instanceof ErroApi && e.tipo === 'rede' ? MSG_SEM_RESPOSTA : e instanceof Error ? e.message : String(e);
          setStatus({ tipo: 'erro', motivo, tentarDeNovo });
          return fim;
        }
      })();
      emVoo.current = p;
      const resultado = await p;
      if (emVoo.current === p) emVoo.current = null;
      // a change made while saving goes in the next round
      if (resultado.ok && pendente.current && atual()) agendar();
    },
    [agendar, conflito, setStatus],
  );
  salvarRef.current = salvar;

  /**
   * The tab is hidden (`fechando` false) or the page is going away (true): save now. With no save on
   * the way it goes through salvar(), which reads the answer (version, conflict, error) — with
   * keepalive when small enough, so it also survives the page closing. With one on the way, a live
   * page waits for it (salvar sends the newer change right after); a closing page sends the newest
   * data of this tab without a version (the version of the save on the way is still unknown).
   */
  const enviarJa = useCallback((fechando: boolean) => {
    const destino = alvo.current;
    if (!destino || !podeSalvar.current || !pendente.current) return;
    if (!emVoo.current) {
      void salvarRef.current(false, true);
      return;
    }
    if (!fechando) return;
    const corpo = JSON.stringify({ dados: dadosRef.current });
    if (!cabe(corpo, LIMITE_KEEPALIVE)) return;
    const token = lerToken();
    void fetch(caminhoEstado(destino.empresaId, destino.chave), {
      method: 'PUT',
      keepalive: true,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: corpo,
    }).catch(() => {});
  }, []);

  /**
   * This hook stops saving its current company/key (screen closed, company changed): what is not
   * saved yet — a pending change, a save on the way, "Não salvo" — goes to the provider, which
   * keeps it, retries it and gives it back when the screen opens again.
   */
  const entregar = useCallback(() => {
    const destino = alvo.current;
    if (!destino || !podeSalvar.current) return;
    const tipo = statusRef.current.tipo;
    const precisa = pendente.current || tipo === 'erro' || tipo === 'conflito';
    const voo = emVoo.current;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    geracao.current++;
    podeSalvar.current = false;
    pendente.current = false;
    if (!precisa && !voo) return;
    const foto = { dados: dadosRef.current, versao: versaoRef.current, conflito: tipo === 'conflito', precisa };
    if (saida) saida.entregar(destino, foto, voo);
    else if (precisa) {
      // no provider (tests, embedded use): one last plain save
      void api(caminhoEstado(destino.empresaId, destino.chave), { method: 'PUT', body: foto.versao == null ? { dados: foto.dados } : { dados: foto.dados, versao: foto.versao } }).catch(() => {});
    }
  }, [saida]);

  // load (and hand the previous empresa's unsaved work to the provider first)
  useEffect(() => {
    const anterior = alvo.current;
    const mesmoAlvo = !!anterior && anterior.empresaId === empresaId && anterior.chave === chave;
    if (!mesmoAlvo) entregar();
    // the same company/key loaded again ("Usar a versão salva", recarregar): unsaved changes are dropped
    else {
      geracao.current++;
      if (timer.current) clearTimeout(timer.current);
    }
    podeSalvar.current = false;
    pendente.current = false;
    versaoRef.current = null;
    setVersao(null);
    setAtualizadoEm(null);
    if (!empresaId) {
      alvo.current = null;
      const v = fazerInicial();
      dadosRef.current = v;
      setDados(v);
      setCarregando(false);
      setErro(null);
      setStatus({ tipo: 'ocioso' });
      return;
    }
    const destino = { empresaId, chave };
    alvo.current = destino;
    const ctl = new AbortController();
    setCarregando(true);
    setErro(null);
    setStatus({ tipo: 'carregando' });
    (async () => {
      let guardado: TrabalhoDeixado | null = null;
      try {
        // what this screen left unsaved before (another company, another screen): it wins over the server's copy
        guardado = !mesmoAlvo && saida ? await saida.retomar(empresaId, chave) : null;
        const r = await api<EstadoSalvo<T>>(caminhoEstado(empresaId, chave), { signal: ctl.signal });
        if (ctl.signal.aborted) {
          if (guardado && saida) saida.entregar(destino, { ...guardado, precisa: true }, null);
          return;
        }
        const vazio = r.status === 404 || (r.ok && r.body != null && r.body.dados == null);
        if (r.ok && r.body && r.body.dados != null && !guardado) {
          dadosRef.current = r.body.dados;
          setDados(r.body.dados);
          versaoRef.current = r.body.versao;
          setVersao(r.body.versao);
          setAtualizadoEm(r.body.atualizadoEm);
          setStatus({ tipo: 'salvo', em: r.body.atualizadoEm ?? new Date().toISOString() });
        } else if (guardado && (r.ok || vazio)) {
          const v = guardado.dados as T;
          dadosRef.current = v;
          setDados(v);
          // the version the change was based on: a newer one on the server shows as a conflict
          versaoRef.current = guardado.versao ?? (vazio ? 0 : null);
          setVersao(versaoRef.current);
          setAtualizadoEm(r.ok && r.body ? r.body.atualizadoEm : null);
        } else if (vazio) {
          const v = fazerInicial();
          dadosRef.current = v;
          setDados(v);
          // never saved: the first save is checked too (409 when another tab saves first)
          versaoRef.current = r.ok && typeof r.body?.versao === 'number' ? r.body.versao : 0;
          setVersao(versaoRef.current);
          setStatus({ tipo: 'ocioso' });
        } else {
          throw new Error(mensagemDoErro(r));
        }
        podeSalvar.current = true;
        setCarregando(false);
        setCarregadoPara(`${destino.empresaId}/${destino.chave}`);
        if (guardado) {
          pendente.current = true;
          if (guardado.conflito) setStatus(conflito());
          else {
            setStatus({ tipo: 'pendente' });
            agendar();
          }
        }
      } catch (e) {
        if (ctl.signal.aborted || ehAbortado(e)) {
          if (guardado && saida) saida.entregar(destino, { ...guardado, precisa: true }, null);
          return;
        }
        // the load failed: the work left behind stays with the provider (never lost, never saved over)
        if (guardado && saida) saida.entregar(destino, { ...guardado, precisa: true }, null);
        const motivo = e instanceof Error ? e.message : String(e);
        setErro(`Não foi possível abrir os dados salvos: ${motivo}`);
        setCarregando(false);
        setCarregadoPara(`${destino.empresaId}/${destino.chave}`);
        setStatus({ tipo: 'erro', motivo: 'os dados salvos não abriram', tentarDeNovo: () => setVezCarga((v) => v + 1) });
      }
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, chave, vezCarga]);

  // unsaved change when the tab is hidden or closed
  useEffect(() => {
    const aoOcultar = () => {
      if (document.visibilityState === 'hidden') enviarJa(false);
    };
    const aoEsconderPagina = () => enviarJa(true);
    const aoSair = (e: BeforeUnloadEvent) => {
      // a change that cannot leave in time (a save still on the way, or too big for keepalive)
      // asks "sair da página?"; a small one leaves now with keepalive
      // ("Não salvo" asks too: the retry sent now may fail again)
      const t = statusRef.current.tipo;
      const grande = pendente.current && !cabe(JSON.stringify({ dados: dadosRef.current }), LIMITE_KEEPALIVE);
      const esperar = pendente.current && (emVoo.current !== null || grande);
      if (!esperar) enviarJa(true);
      else if (grande && !emVoo.current) void salvarRef.current(); // may still arrive if the person leaves
      if (esperar || t === 'erro' || t === 'conflito') e.preventDefault();
    };
    document.addEventListener('visibilitychange', aoOcultar);
    window.addEventListener('pagehide', aoEsconderPagina);
    window.addEventListener('beforeunload', aoSair);
    return () => {
      document.removeEventListener('visibilitychange', aoOcultar);
      window.removeEventListener('pagehide', aoEsconderPagina);
      window.removeEventListener('beforeunload', aoSair);
      // leaving the screen: what is not saved goes to the provider (never dropped)
      entregar();
    };
  }, [enviarJa, entregar]);

  const definir = useCallback(
    (v: Atualizacao<T>) => {
      const novo = typeof v === 'function' ? (v as (a: T) => T)(dadosRef.current) : v;
      if (Object.is(novo, dadosRef.current)) return;
      dadosRef.current = novo;
      setDados(novo);
      if (!alvo.current) return;
      pendente.current = true;
      if (!podeSalvar.current) return;
      const s = statusRef.current.tipo;
      if (s !== 'conflito' && s !== 'erro' && s !== 'salvando') setStatus({ tipo: 'pendente' });
      if (s !== 'conflito') agendar();
    },
    [agendar, setStatus],
  );

  const info: InfoEstadoSalvo = {
    carregando: carregando || (Boolean(empresaId) && carregadoPara !== `${empresaId}/${chave}`),
    erro,
    status,
    versao,
    atualizadoEm,
    tamanho,
    salvarAgora: () => salvar(),
    recarregar: () => setVezCarga((v) => v + 1),
  };
  return [dados, definir, info];
}
