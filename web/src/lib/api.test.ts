import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aoMudarConexao, api, apiArquivo, apiComPausa, apiJson, CHAVE_TOKEN, ErroApi, esquecerToken, estadoConexao, registrarPedidoDeToken, segundosDePausa } from './api';

const resposta = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(corpo == null ? null : typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });

let fetchFalso: ReturnType<typeof vi.fn>;
beforeEach(() => {
  esquecerToken();
  fetchFalso = vi.fn();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api()', () => {
  it('sends JSON, raw bytes as they are, and never throws for an HTTP error', async () => {
    fetchFalso.mockResolvedValueOnce(resposta({ ok: 1 })).mockResolvedValueOnce(resposta({ erro: 'Formato não reconhecido.' }, 422));
    const r = await api<{ ok: number }>('/api/x', { method: 'POST', body: { a: 1 } });
    expect(r).toMatchObject({ ok: true, status: 200, body: { ok: 1 } });
    const [, init] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe('{"a":1}');
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
    const arquivo = new Blob(['<x/>']);
    const r2 = await api('/api/notas', { method: 'POST', body: arquivo, headers: { 'x-filename': 'a%20b.xml' } });
    expect(r2.status).toBe(422);
    const [, init2] = fetchFalso.mock.calls[1] as [string, RequestInit];
    expect(init2.body).toBe(arquivo);
    expect(init2.headers).toEqual({ 'x-filename': 'a%20b.xml' });
  });

  it('{ binario: true }: a file answer comes as a Blob in the same request; text answers stay text', async () => {
    fetchFalso
      .mockResolvedValueOnce(new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf', 'content-disposition': "attachment; filename*=UTF-8''danfse%20n%C2%BA%201.pdf" } }))
      .mockResolvedValueOnce(resposta({ ok: 1 }));
    const pdf = await api('/api/danfse', { method: 'POST', body: new Blob(['<NFSe/>']), binario: true });
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(pdf.texto).toBe('');
    expect(await pdf.blob?.text()).toBe('%PDF-1.7');
    expect(pdf.nomeArquivo).toBe('danfse nº 1.pdf');
    const j = await api<{ ok: number }>('/api/info', { binario: true });
    expect(j.body).toEqual({ ok: 1 });
    expect(j.blob).toBeNull();
  });

  it('an HTTP ErroApi keeps the Retry-After of a 429', async () => {
    fetchFalso.mockResolvedValueOnce(resposta({ erro: 'Muitas requisições.' }, 429, { 'retry-after': '7' }));
    const e = (await apiArquivo('/api/danfse', { method: 'POST', body: new Blob(['x']) }).catch((x: unknown) => x)) as ErroApi;
    expect(e).toBeInstanceOf(ErroApi);
    expect(e.status).toBe(429);
    expect(e.retryAfter).toBe('7');
    fetchFalso.mockResolvedValueOnce(resposta({ erro: 'Muitas requisições.' }, 429, { 'retry-after': '3' }));
    const e2 = (await apiJson('/api/x').catch((x: unknown) => x)) as ErroApi;
    expect(e2.retryAfter).toBe('3');
    expect(new ErroApi('rede', 'fora').retryAfter).toBeNull();
  });

  it('apiJson throws ErroApi with a plain message', async () => {
    fetchFalso.mockResolvedValueOnce(resposta({ erro: 'Conteúdo grande demais.' }, 413));
    await expect(apiJson('/api/simples/calcular', { body: {} })).rejects.toMatchObject({ tipo: 'http', status: 413, message: expect.stringMatching(/Envie menos notas por vez/) });
    fetchFalso.mockResolvedValueOnce(resposta({ errors: [{ code: 'REG-005', detail: 'Classificação não encontrada' }] }, 422));
    await expect(apiJson('/api/calculadora/x')).rejects.toThrow('REG-005: Classificação não encontrada');
  });

  it('network failure → ErroApi("rede") and the connection state goes "fora", then back to "ok"', async () => {
    const estados: string[] = [];
    const sair = aoMudarConexao((e) => estados.push(e));
    fetchFalso.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(resposta({ status: 'ok' }));
    await expect(api('/api/info')).rejects.toMatchObject({ tipo: 'rede', message: expect.stringMatching(/Não foi possível falar com a calculadora/) });
    expect(estadoConexao()).toBe('fora');
    await api('/api/saude');
    expect(estados).toEqual(['fora', 'ok']);
    sair();
  });

  it('401 asks the token screen, retries with Authorization, and says when the token was refused', async () => {
    const pedidos: boolean[] = [];
    const respostas = ['errado', 'certo'];
    const sair = registrarPedidoDeToken(async (invalido) => {
      pedidos.push(invalido);
      return respostas.shift() ?? null;
    });
    fetchFalso.mockImplementation(async (_url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>).authorization;
      return auth === 'Bearer certo' ? resposta({ ok: true }) : resposta({ erro: 'Token ausente ou inválido.' }, 401);
    });
    const r = await api('/api/dados');
    expect(r.status).toBe(200);
    expect(pedidos).toEqual([false, true]);
    expect(sessionStorage.getItem(CHAVE_TOKEN)).toBe('certo');
    sair();
  });

  it('giving up the token → ErroApi("token")', async () => {
    const sair = registrarPedidoDeToken(async () => null);
    fetchFalso.mockResolvedValue(resposta({ erro: 'Token ausente ou inválido.' }, 401));
    await expect(api('/api/dados')).rejects.toBeInstanceOf(ErroApi);
    await expect(api('/api/dados')).rejects.toMatchObject({ tipo: 'token', message: 'Acesso sem token recusado pelo servidor.' });
    sair();
    // without a token screen the 401 comes back as an answer
    expect((await api('/api/dados')).status).toBe(401);
  });

  it('concurrent 401s share one question', async () => {
    let perguntas = 0;
    const sair = registrarPedidoDeToken(async () => {
      perguntas++;
      await new Promise((r) => setTimeout(r, 10));
      return 'tok';
    });
    fetchFalso.mockImplementation(async (_u: string, init: RequestInit) => ((init.headers as Record<string, string>).authorization ? resposta({}) : resposta({}, 401)));
    await Promise.all([api('/a'), api('/b'), api('/c')]);
    expect(perguntas).toBe(1);
    sair();
  });
});

describe('apiComPausa (429)', () => {
  it('Retry-After is clamped to 1–30 s (5 s when missing)', () => {
    expect(segundosDePausa('600')).toBe(30);
    expect(segundosDePausa('2')).toBe(2);
    expect(segundosDePausa('0')).toBe(5);
    expect(segundosDePausa(null)).toBe(5);
    expect(segundosDePausa('abc')).toBe(5);
  });

  it('waits second by second, resends, and gives up after 6 pauses', async () => {
    vi.useFakeTimers();
    try {
      fetchFalso
        .mockResolvedValueOnce(resposta({ erro: 'Muitas requisições.' }, 429, { 'retry-after': '600' }))
        .mockResolvedValueOnce(resposta({ erro: 'Muitas requisições.' }, 429, { 'retry-after': '2' }))
        .mockResolvedValueOnce(resposta({ ok: true }));
      const contagem: number[] = [];
      const p = apiComPausa('/api/notas', { body: new Blob(['x']) }, (s) => contagem.push(s));
      await vi.runAllTimersAsync();
      const r = await p;
      expect(r.status).toBe(200);
      expect(contagem.length).toBe(30 + 2);
      expect(contagem.slice(0, 2)).toEqual([30, 29]);
      expect(contagem.slice(-2)).toEqual([2, 1]);

      fetchFalso.mockReset();
      fetchFalso.mockImplementation(async () => resposta({}, 429, { 'retry-after': '1' }));
      const p2 = apiComPausa('/api/x');
      await vi.runAllTimersAsync();
      expect((await p2).status).toBe(429);
      expect(fetchFalso).toHaveBeenCalledTimes(7);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a cancelled pause stops with ErroApi("abortado")', async () => {
    const ctl = new AbortController();
    fetchFalso.mockResolvedValue(resposta({}, 429, { 'retry-after': '30' }));
    const p = apiComPausa('/api/x', { signal: ctl.signal }, () => ctl.abort());
    await expect(p).rejects.toMatchObject({ tipo: 'abortado' });
  });
});
