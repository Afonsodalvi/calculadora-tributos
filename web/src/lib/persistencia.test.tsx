import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api as chamarApi } from './api';
import { LIMITE_ESTADO, resumirStatus, SalvamentoProvider, useEstadoSalvo, useStatusSalvamento, type StatusSalvamento } from './persistencia';

const json = (corpo: unknown, status = 200) => new Response(corpo == null ? null : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface Pedido {
  metodo: string;
  url: string;
  corpo: unknown;
  keepalive?: boolean;
}

let pedidos: Pedido[];
let responder: (p: Pedido) => Response | Promise<Response>;

beforeEach(() => {
  // only the save timer is faked: React's scheduler keeps its real setImmediate/MessageChannel
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  pedidos = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const p: Pedido = { metodo: init.method ?? 'GET', url, corpo: init.body ? JSON.parse(String(init.body)) : null };
      if (init.keepalive) p.keepalive = true;
      pedidos.push(p);
      return responder(p);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

let api: { valor: { notas: string[] }; definir: (v: { notas: string[] }) => void; info: ReturnType<typeof useEstadoSalvo<{ notas: string[] }>>[2] };

function Sonda({ empresa }: { empresa: string | null }) {
  const [valor, definir, info] = useEstadoSalvo(empresa, 'simples', () => ({ notas: [] as string[] }));
  api = { valor, definir, info };
  const s = useStatusSalvamento();
  return <p data-testid="status">{s.tipo}</p>;
}

const montar = (empresa: string | null = 'e1') =>
  render(
    <SalvamentoProvider>
      <Sonda empresa={empresa} />
    </SalvamentoProvider>,
  );
const esperarPromessas = () => act(async () => {
  await vi.advanceTimersByTimeAsync(0);
});

describe('useEstadoSalvo', () => {
  it('404 → initial value; saves 800 ms after the last change; then sends the version', async () => {
    let versao = 0;
    responder = (p) => {
      if (p.metodo === 'GET') return json({ erro: 'Não encontrado.' }, 404);
      versao++;
      return json({ versao, atualizadoEm: `2026-11-28T14:3${versao}:00.000Z` });
    };
    montar();
    await esperarPromessas();
    expect(api.valor).toEqual({ notas: [] });
    expect(api.info.versao).toBe(0);
    expect(pedidos.map((p) => `${p.metodo} ${p.url}`)).toEqual(['GET /api/dados/empresas/e1/estado/simples']);

    act(() => api.definir({ notas: ['a'] }));
    act(() => api.definir({ notas: ['a', 'b'] }));
    expect(screen.getByTestId('status').textContent).toBe('pendente');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(799);
    });
    expect(pedidos.length).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    // never saved: version 0 goes too, so a tab that saved first gives 409 instead of being overwritten
    expect(pedidos[1]).toEqual({ metodo: 'PUT', url: '/api/dados/empresas/e1/estado/simples', corpo: { dados: { notas: ['a', 'b'] }, versao: 0 } });
    expect(api.info.versao).toBe(1);
    expect(screen.getByTestId('status').textContent).toBe('salvo');

    act(() => api.definir({ notas: ['c'] }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(pedidos[2]?.corpo).toEqual({ dados: { notas: ['c'] }, versao: 1 });
  });

  it('loads saved data; 409 → conflict with two ways out', async () => {
    let conflito = true;
    responder = (p) => {
      if (p.metodo === 'GET') return json({ versao: 4, dados: { notas: ['salva'] }, atualizadoEm: '2026-11-28T10:00:00.000Z' });
      if (conflito) return json({ erro: 'Outra aba salvou primeiro.', versao: 5, atualizadoEm: '2026-11-28T10:01:00.000Z' }, 409);
      return json({ versao: 6, atualizadoEm: '2026-11-28T10:02:00.000Z' });
    };
    montar();
    await esperarPromessas();
    expect(api.valor).toEqual({ notas: ['salva'] });
    act(() => api.definir({ notas: ['minha'] }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(pedidos[1]?.corpo).toEqual({ dados: { notas: ['minha'] }, versao: 4 });
    expect(api.info.status.tipo).toBe('conflito');
    // keep mine: overwrites without a version
    conflito = false;
    await act(async () => {
      (api.info.status as Extract<StatusSalvamento, { tipo: 'conflito' }>).manterMeu();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pedidos[2]?.corpo).toEqual({ dados: { notas: ['minha'] } });
    expect(api.info.status.tipo).toBe('salvo');
    expect(api.info.versao).toBe(6);
  });

  it('a failed load never saves over the stored data', async () => {
    responder = (p) => (p.metodo === 'GET' ? json({ erro: 'Erro interno.' }, 500) : json({ versao: 1, atualizadoEm: '' }));
    montar();
    await esperarPromessas();
    expect(api.info.erro).toMatch(/Não foi possível abrir os dados salvos/);
    act(() => api.definir({ notas: ['x'] }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(pedidos.filter((p) => p.metodo === 'PUT')).toEqual([]);
    expect(api.info.status.tipo).toBe('erro');
  });

  it('a network failure while saving shows the error and retries on demand', async () => {
    let fora = true;
    responder = (p) => {
      if (p.metodo === 'GET') return json(null, 404);
      if (fora) throw new TypeError('Failed to fetch');
      return json({ versao: 1, atualizadoEm: '2026-11-28T10:00:00.000Z' });
    };
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['x'] }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(api.info.status).toMatchObject({ tipo: 'erro', motivo: 'a calculadora não respondeu' });
    fora = false;
    await act(async () => {
      (api.info.status as Extract<StatusSalvamento, { tipo: 'erro' }>).tentarDeNovo();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.info.status.tipo).toBe('salvo');
  });

  it('without an empresa nothing is loaded or saved', async () => {
    responder = () => json({});
    montar(null);
    await esperarPromessas();
    act(() => api.definir({ notas: ['x'] }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(pedidos).toEqual([]);
    expect(api.valor).toEqual({ notas: ['x'] });
  });

  it('rejects an invalid key', () => {
    function Ruim() {
      useEstadoSalvo('e1', 'Chave Ruim', 1);
      return null;
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Ruim />)).toThrow(/Chave de estado inválida/);
  });
});

/** Fake server with the version rule of src/dados/armazem.js gravarEstado. */
function servidorComVersao(inicial: { versao: number; dados: unknown } | null) {
  const srv: { versao: number; dados: unknown; fora: boolean; segurar: null | Promise<void> } = { versao: inicial?.versao ?? 0, dados: inicial?.dados ?? null, fora: false, segurar: null };
  responder = async (p) => {
    if (srv.fora) throw new TypeError('Failed to fetch');
    if (p.metodo === 'GET') return json({ versao: srv.versao, dados: srv.dados, atualizadoEm: srv.versao ? '2026-11-28T10:00:00.000Z' : null });
    const c = p.corpo as { dados: unknown; versao?: number };
    if (c.versao != null && c.versao !== srv.versao) return json({ erro: 'Outra aba salvou primeiro.', versao: srv.versao, atualizadoEm: '2026-11-28T10:00:00.000Z' }, 409);
    srv.versao++;
    srv.dados = c.dados;
    const v = srv.versao;
    if (srv.segurar) await srv.segurar;
    return json({ versao: v, atualizadoEm: `2026-11-28T10:0${v % 10}:00.000Z` });
  };
  return srv;
}

const esconderAba = () =>
  act(async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
  });
const sairDaPagina = () => {
  const e = new Event('beforeunload', { cancelable: true });
  act(() => {
    window.dispatchEvent(e);
  });
  return e.defaultPrevented;
};
const avancar = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe('useEstadoSalvo: first save, hidden tab, closing the page, size', () => {
  it('nothing saved yet (200 with dados null): initial value and the first PUT sends version 0', async () => {
    servidorComVersao(null);
    montar();
    await esperarPromessas();
    expect(api.valor).toEqual({ notas: [] });
    expect(api.info.versao).toBe(0);
    act(() => api.definir({ notas: ['a'] }));
    await avancar(800);
    expect(pedidos[1]?.corpo).toEqual({ dados: { notas: ['a'] }, versao: 0 });
    expect(api.info.status.tipo).toBe('salvo');
  });

  it('404 and another tab saved first: the first save is a conflict, "manter a minha" overwrites', async () => {
    let conflito = true;
    responder = (p) => {
      if (p.metodo === 'GET') return json({ erro: 'Nada salvo ainda.' }, 404);
      if (conflito) return json({ erro: 'Outra aba salvou primeiro.', versao: 1, atualizadoEm: '2026-11-28T10:00:00.000Z' }, 409);
      return json({ versao: 2, atualizadoEm: '2026-11-28T10:01:00.000Z' });
    };
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['minha'] }));
    await avancar(800);
    expect(pedidos[1]?.corpo).toEqual({ dados: { notas: ['minha'] }, versao: 0 });
    expect(api.info.status.tipo).toBe('conflito');
    conflito = false;
    await act(async () => {
      (api.info.status as Extract<StatusSalvamento, { tipo: 'conflito' }>).manterMeu();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pedidos[2]?.corpo).toEqual({ dados: { notas: ['minha'] } });
    expect(api.info.status.tipo).toBe('salvo');
  });

  it('"usar a versão salva" loads again from the server', async () => {
    let n = 0;
    responder = (p) => (p.metodo === 'GET' ? json({ versao: 1, dados: { notas: [`servidor-${++n}`] }, atualizadoEm: '2026-11-28T10:00:00.000Z' }) : json({ erro: 'x', versao: 2, atualizadoEm: null }, 409));
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['minha'] }));
    await avancar(800);
    await act(async () => {
      (api.info.status as Extract<StatusSalvamento, { tipo: 'conflito' }>).usarSalvo();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pedidos.filter((p) => p.metodo === 'GET')).toHaveLength(2);
    expect(api.valor).toEqual({ notas: ['servidor-2'] });
  });

  it('hiding the tab saves at once (keepalive) and reads the answer: no false conflict afterwards', async () => {
    const srv = servidorComVersao({ versao: 3, dados: { notas: ['a'] } });
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['a', 'b'] }));
    await esconderAba();
    expect(pedidos[1]).toMatchObject({ metodo: 'PUT', corpo: { dados: { notas: ['a', 'b'] }, versao: 3 }, keepalive: true });
    expect(srv.versao).toBe(4);
    expect(api.info.status.tipo).toBe('salvo');
    expect(api.info.versao).toBe(4);
    act(() => api.definir({ notas: ['a', 'b', 'c'] }));
    await avancar(800);
    expect(pedidos[2]?.corpo).toEqual({ dados: { notas: ['a', 'b', 'c'] }, versao: 4 });
    expect(api.info.status.tipo).toBe('salvo');
    expect(srv.dados).toEqual({ notas: ['a', 'b', 'c'] });
  });

  it('a save on the way when the tab hides: the newer change goes right after its answer', async () => {
    const srv = servidorComVersao({ versao: 1, dados: { notas: [] } });
    let soltar = () => {};
    srv.segurar = new Promise<void>((r) => (soltar = r));
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['x'] }));
    await avancar(800);
    act(() => api.definir({ notas: ['x', 'y'] }));
    await esconderAba();
    expect(pedidos.filter((p) => p.metodo === 'PUT')).toHaveLength(1); // waits for the one on the way
    srv.segurar = null;
    soltar();
    await avancar(0);
    await avancar(800);
    expect(srv.dados).toEqual({ notas: ['x', 'y'] });
    expect(api.info.status.tipo).toBe('salvo');
    expect(api.info.versao).toBe(srv.versao);
  });

  it('a failed save when the tab hides shows the error, and closing the page asks first', async () => {
    const srv = servidorComVersao({ versao: 1, dados: { notas: [] } });
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['x'] }));
    srv.fora = true;
    await esconderAba();
    expect(api.info.status.tipo).toBe('erro');
    expect(sairDaPagina()).toBe(true);
    srv.fora = false;
    await act(async () => {
      await chamarApi('/api/info'); // the calculator answers again
    });
  });

  it('closing the page: a small change leaves with keepalive and no prompt; a big one (over 60 KB) asks first', async () => {
    servidorComVersao({ versao: 1, dados: { notas: [] } });
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['pequena'] }));
    expect(sairDaPagina()).toBe(false);
    expect(pedidos.at(-1)).toMatchObject({ metodo: 'PUT', keepalive: true });
    await avancar(0);

    const grande = Array.from({ length: 200 }, (_, i) => `nota-${i}-${'x'.repeat(400)}`);
    act(() => api.definir({ notas: grande }));
    expect(sairDaPagina()).toBe(true);
    const put = pedidos.at(-1);
    expect(put?.metodo).toBe('PUT');
    expect(put?.keepalive).toBeUndefined();
    await avancar(0);
  });

  it('a state above 16 MB is not sent: it says what to do, and saves again once smaller; a 413 says the same', async () => {
    const srv = servidorComVersao({ versao: 1, dados: { notas: [] } });
    montar();
    await esperarPromessas();
    act(() => api.definir({ notas: ['x'.repeat(LIMITE_ESTADO)] }));
    await avancar(800);
    expect(pedidos.filter((p) => p.metodo === 'PUT')).toHaveLength(0);
    expect(api.info.status).toMatchObject({ tipo: 'erro', motivo: expect.stringMatching(/Remova as notas de meses já fechados/) });
    expect(api.info.tamanho).toBeGreaterThan(LIMITE_ESTADO);
    act(() => api.definir({ notas: ['y'] }));
    await avancar(800);
    expect(api.info.status.tipo).toBe('salvo');
    expect(srv.dados).toEqual({ notas: ['y'] });

    responder = (p) => (p.metodo === 'PUT' ? json({ erro: 'Conteúdo grande demais.' }, 413) : json(null));
    act(() => api.definir({ notas: ['z'] }));
    await avancar(800);
    const st = api.info.status as Extract<StatusSalvamento, { tipo: 'erro' }>;
    expect(st.motivo).toMatch(/Remova as notas/);
    expect(st.motivo).not.toMatch(/Envie menos notas/);
  });
});

let mostrar: (v: boolean) => void;
let trocarEmpresa: (e: string) => void;
function Cabeca() {
  return <p data-testid="cabeca">{useStatusSalvamento().tipo}</p>;
}
function Casca() {
  const [visivel, setVisivel] = useState(true);
  const [empresa, setEmpresa] = useState('e1');
  mostrar = setVisivel;
  trocarEmpresa = setEmpresa;
  return (
    <SalvamentoProvider>
      <Cabeca />
      {visivel ? <Sonda empresa={empresa} /> : null}
    </SalvamentoProvider>
  );
}
const cabeca = () => screen.getByTestId('cabeca').textContent;

describe('leaving a screen with work not saved never drops it', () => {
  it('"Não salvo" (server error) and the person goes to another screen: the header keeps it and it is saved when the calculator answers again', async () => {
    const srv = servidorComVersao({ versao: 1, dados: { notas: ['a'] } });
    render(<Casca />);
    await esperarPromessas();
    srv.fora = true;
    act(() => api.definir({ notas: ['a', 'b'] }));
    await avancar(800);
    expect(cabeca()).toBe('erro');
    act(() => mostrar(false));
    await avancar(0);
    expect(cabeca()).toBe('erro');
    srv.fora = false;
    await act(async () => {
      await chamarApi('/api/info'); // the calculator answers again → what was left is sent
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(srv.dados).toEqual({ notas: ['a', 'b'] });
    expect(cabeca()).toBe('ocioso');
  });

  it('a conflict, then another company and back: the header keeps the conflict and the screen shows my version again', async () => {
    const srv = servidorComVersao({ versao: 1, dados: { notas: ['a'] } });
    render(<Casca />);
    await esperarPromessas();
    srv.versao = 2; // another tab saved
    srv.dados = { notas: ['a', 'outra-aba'] };
    act(() => api.definir({ notas: ['a', 'minha'] }));
    await avancar(800);
    expect(cabeca()).toBe('conflito');
    act(() => trocarEmpresa('e2'));
    await avancar(0);
    expect(cabeca()).toBe('conflito');
    act(() => trocarEmpresa('e1'));
    await avancar(0);
    await avancar(0);
    expect(api.valor).toEqual({ notas: ['a', 'minha'] });
    expect(api.info.status.tipo).toBe('conflito');
  });

  it('a change pending (not sent yet) when the screen closes is saved by the provider', async () => {
    const srv = servidorComVersao({ versao: 1, dados: { notas: [] } });
    render(<Casca />);
    await esperarPromessas();
    act(() => api.definir({ notas: ['rapida'] }));
    act(() => mostrar(false));
    await avancar(0);
    expect(srv.dados).toEqual({ notas: ['rapida'] });
    expect(cabeca()).toBe('ocioso');
  });
});

describe('resumirStatus (header)', () => {
  it('the most urgent wins; among "salvo", the latest', () => {
    expect(resumirStatus([])).toEqual({ tipo: 'ocioso' });
    expect(resumirStatus([{ tipo: 'salvo', em: '2026-11-28T10:00:00Z' }, { tipo: 'salvo', em: '2026-11-28T11:00:00Z' }])).toEqual({ tipo: 'salvo', em: '2026-11-28T11:00:00Z' });
    expect(resumirStatus([{ tipo: 'salvando' }, { tipo: 'erro', motivo: 'x', tentarDeNovo: () => {} }]).tipo).toBe('erro');
  });
});
