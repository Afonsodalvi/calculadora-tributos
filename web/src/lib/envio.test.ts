// Ports F8 of test/notas/revisao-notas.test.js: the uploader pauses on 429 (Retry-After capped at
// 30 s), sends one file at a time and passes the cancellation events on.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enviarArquivos, mensagemLendo, mensagemPausa, resumoLeitura, type ProgressoEnvio } from './envio';

const CHAVE_NFE = '21250911111111000111558890000000051003360290';
const json = (corpo: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('enviarArquivos (F8)', () => {
  it('one file at a time, 30 s + 2 s of pause, events passed on, readable messages', async () => {
    vi.useFakeTimers();
    let emVoo = 0;
    let maxEmVoo = 0;
    let chamadas = 0;
    const nomes: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        emVoo++;
        maxEmVoo = Math.max(maxEmVoo, emVoo);
        try {
          await Promise.resolve();
          chamadas++;
          nomes.push(decodeURIComponent((init.headers as Record<string, string>)['x-filename'] ?? ''));
          // the 2nd and 3rd requests hit the per-minute limit
          if (chamadas === 2 || chamadas === 3) return json({ erro: 'Muitas requisições.' }, 429, { 'retry-after': chamadas === 2 ? '600' : '2' });
          const nome = nomes[nomes.length - 1] ?? '';
          if (nome === 'cancelamento.xml') return json({ evento: { tipo: 'cancelamento', chave: CHAVE_NFE, descricao: 'Cancelamento de NF-e/NFC-e' } });
          return json({ nota: { id: nome, tipo: 'NF-e', avisos: [], avisosSimples: [], ignorar: null } });
        } finally {
          emVoo--;
        }
      }),
    );
    const historico: string[] = [];
    const progresso: ProgressoEnvio[] = [];
    const arquivos = [new File(['<a/>'], 'a.xml'), new File(['<b/>'], 'nota de março 100%.xml'), new File(['<c/>'], 'cancelamento.xml')];
    const p = enviarArquivos(arquivos, {
      aoProgresso: (x) => {
        progresso.push(x);
        historico.push(x.pausa == null ? mensagemLendo(x) : mensagemPausa(x));
      },
    });
    await vi.runAllTimersAsync();
    const r = await p;
    expect(r.notas.map((n) => n.id)).toEqual(['a.xml', 'nota de março 100%.xml']);
    expect(r.eventos.map((e) => [e.tipo, e.chave])).toEqual([['cancelamento', CHAVE_NFE]]);
    expect(r.falhas).toEqual([]);
    expect(maxEmVoo).toBe(1);
    expect(progresso.filter((x) => x.pausa != null).length).toBe(30 + 2);
    expect(historico.some((t) => /Lendo 2 de 3/.test(t))).toBe(true);
    expect(historico.some((t) => /pausa.*continuando em 30 s/.test(t))).toBe(true);
    // x-filename percent-encoded
    expect(nomes).toContain('nota de março 100%.xml');
    expect(resumoLeitura({ lidas: r.notas.length, eventos: r.eventos.length })).toBe('2 notas lidas. 1 evento de cancelamento lido.');
  });

  it('a file error goes to the list and the next file goes on; a stopped server stops the batch', async () => {
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        n++;
        if (n === 1) return json({ erro: 'Invalid page request.', arquivo: 'x.pdf' }, 422);
        if (n === 2) return json({ nota: { id: 'ok' } });
        throw new TypeError('Failed to fetch');
      }),
    );
    const arquivos = ['x.pdf', 'y.xml', 'z.xml', 'w.xml'].map((nome) => new File(['x'], nome));
    const r = await enviarArquivos(arquivos);
    expect(r.falhas.map((f) => [f.nome, f.erro])).toEqual([
      ['x.pdf', 'Este PDF está danificado ou não é um DANFSe. Envie o XML da nota.'],
      ['z.xml', 'Não foi possível falar com a calculadora. Ela continua aberta no terminal?'],
    ]);
    expect(r.notas.length).toBe(1);
    expect(r.naoEnviados.map((f) => f.name)).toEqual(['w.xml']);
  });

  it('Cancelar stops before the next file', async () => {
    const ctl = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        ctl.abort();
        return json({ nota: { id: '1' } });
      }),
    );
    const r = await enviarArquivos([new File(['a'], 'a.xml'), new File(['b'], 'b.xml')], { signal: ctl.signal });
    expect(r.cancelado).toBe(true);
    expect(r.naoEnviados.map((f) => f.name)).toEqual(['b.xml']);
  });

  it('summary line in plain Portuguese', () => {
    expect(resumoLeitura({ lidas: 1, repetidas: 1, eventos: 2, canceladas: 1 })).toBe(
      '1 nota lida. 1 arquivo era a mesma nota de outro arquivo e foi contado uma vez só. 2 eventos de cancelamento lidos. 1 nota carregada marcada como cancelada.',
    );
    expect(resumoLeitura({ repetidas: 3 })).toBe('3 arquivos eram a mesma nota de outro arquivo e foram contados uma vez só.');
  });
});
