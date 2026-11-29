// The piece that opens ZIPs may fail to load (calculator closed, or updated with the page open):
// the ZIP shows up as ignored with a clear reason and the other files still go.
import { describe, expect, it, vi } from 'vitest';
import { expandirArquivos } from './arquivos';

vi.mock('fflate', () => {
  throw new TypeError('Failed to fetch dynamically imported module');
});

describe('expandirArquivos without fflate', () => {
  it('keeps the XML and lists the ZIP as ignored, asking to reload', async () => {
    const zip = new File([new Uint8Array([80, 75, 3, 4])], 'notas-novembro.zip', { type: 'application/zip' });
    const xml = new File(['<x/>'], 'nota-1.xml', { type: 'text/xml' });
    const r = await expandirArquivos([zip, xml]);
    expect(r.arquivos).toEqual([xml]);
    expect(r.ignorados).toEqual([{ nome: 'notas-novembro.zip', motivo: expect.stringMatching(/Recarregue a página/) }]);
  });
});
