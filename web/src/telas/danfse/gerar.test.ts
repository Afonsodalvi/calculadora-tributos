// gerarPdf: the raw XML goes as the body of POST /api/danfse; every outcome comes back as a
// result with a plain message, except Cancelar (thrown, so the queue stops quietly).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroApi, esquecerToken } from '../../lib/api';
import { gerarPdf } from './gerar';

const OPCOES = { stc: 1 as const, canhoto: false, modo: 'corrigido' as const };
const xml = () => new File(['<NFSe/>'], 'nota.xml', { type: 'text/xml' });
const json = (corpo: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });

let responder: (url: string, init: RequestInit) => Response | Promise<Response>;
let pedidos: { url: string; init: RequestInit }[];

beforeEach(() => {
  esquecerToken();
  pedidos = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      pedidos.push({ url, init });
      return responder(url, init);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('gerarPdf', () => {
  it('sends the file as the raw body with the options in the query string; returns the PDF', async () => {
    responder = () => new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf' } });
    const arquivo = xml();
    const r = await gerarPdf(arquivo, OPCOES);
    expect(pedidos[0]?.url).toBe('/api/danfse?stc=1&canhoto=false&modo=corrigido');
    expect(pedidos[0]?.init.method).toBe('POST');
    expect(pedidos[0]?.init.body).toBe(arquivo);
    expect((pedidos[0]?.init.headers as Record<string, string>)['content-type']).toBe('application/xml');
    expect(r.ok && (await r.pdf.text())).toBe('%PDF-1.7');
  });

  it('a refusal of the generator becomes a plain message and keeps the original as detail', async () => {
    responder = () => json({ sucesso: false, mensagem: 'infNFSe Id is empty' }, 400);
    const r = await gerarPdf(xml(), OPCOES);
    expect(r).toMatchObject({ ok: false, parar: false, erro: { detalhe: 'infNFSe Id is empty' } });
    expect(!r.ok && r.erro.mensagem).toMatch(/^O XML não traz a chave de acesso da NFS-e/);
  });

  it('an answer that is not a PDF is an error, not a broken download', async () => {
    responder = () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
    const r = await gerarPdf(xml(), OPCOES);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.erro.mensagem).toMatch(/não devolveu o PDF/);
  });

  it('server down: stops the whole run (parar) with the shell message', async () => {
    responder = () => Promise.reject(new TypeError('Failed to fetch'));
    const r = await gerarPdf(xml(), OPCOES);
    expect(r).toMatchObject({ ok: false, parar: true });
    expect(!r.ok && r.erro.mensagem).toMatch(/Não foi possível falar com a calculadora/);
  });

  it('Cancelar while the PDF is still being read is a cancel, never an error on the note', async () => {
    const ctl = new AbortController();
    responder = () => {
      const resposta = new Response('%PDF', { headers: { 'content-type': 'application/pdf' } });
      // the abort lands between the headers and the body
      vi.spyOn(resposta, 'blob').mockImplementation(() => {
        ctl.abort();
        return Promise.reject(new DOMException('The user aborted a request.', 'AbortError'));
      });
      return resposta;
    };
    const e: unknown = await gerarPdf(xml(), OPCOES, { signal: ctl.signal }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroApi);
    expect((e as ErroApi).tipo).toBe('abortado');
  });

  it('429 (calculator published with a rate limit): counts down and sends again', async () => {
    vi.useFakeTimers();
    let vez = 0;
    responder = () => (vez++ === 0 ? json({ erro: 'Muitas requisições.' }, 429, { 'retry-after': '2' }) : new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }));
    const contagem: number[] = [];
    const promessa = gerarPdf(xml(), OPCOES, { aoPausar: (s) => contagem.push(s) });
    await vi.advanceTimersByTimeAsync(3000);
    const r = await promessa;
    expect(r.ok).toBe(true);
    expect(pedidos).toHaveLength(2);
    expect(contagem).toEqual([2, 1]); // the server's Retry-After
  });
});
