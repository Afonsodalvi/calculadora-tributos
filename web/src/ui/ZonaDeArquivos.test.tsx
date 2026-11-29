// "Cancelar o envio" also stops the batches waiting in the queue, and a failure to open the files
// says so instead of stopping in silence.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZonaDeArquivos } from './ZonaDeArquivos';

afterEach(() => vi.unstubAllGlobals());

const xml = (n: string) => new File(['<x/>'], n, { type: 'text/xml' });
const esperar = (ms: number) => act(async () => {
  await new Promise((ok) => setTimeout(ok, ms));
});

describe('ZonaDeArquivos', () => {
  it('Cancelar stops the batch being sent and skips the batch chosen meanwhile', async () => {
    const enviados: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit = {}) => {
        enviados.push(decodeURIComponent((init.headers as Record<string, string>)['x-filename'] ?? ''));
        return new Promise<Response>((ok, falha) => {
          init.signal?.addEventListener('abort', () => falha(new DOMException('abortado', 'AbortError')));
          setTimeout(() => ok(new Response(JSON.stringify({ erro: 'invalido' }), { status: 422, headers: { 'content-type': 'application/json' } })), 50);
        });
      }),
    );
    const { container } = render(<ZonaDeArquivos aoLer={() => ({})} />);
    const entrada = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [xml('a-1.xml'), xml('a-2.xml')] } });
    });
    await esperar(10);
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [xml('b-1.xml'), xml('b-2.xml')] } });
    });
    await esperar(5);
    await act(async () => {
      fireEvent.click(screen.getByText('Cancelar o envio'));
    });
    await esperar(300);
    expect(enviados).toEqual(['a-1.xml']);
    expect(screen.getAllByText('Envio cancelado: 2 arquivos ficaram sem enviar.').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Enviar os 2 arquivos que faltaram/ })).toBeTruthy();
  });
});
