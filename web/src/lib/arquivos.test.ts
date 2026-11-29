import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { expandirArquivos, LIMITE_ARQUIVO, MSG_ARQUIVO_GRANDE, nomeDeOrigem } from './arquivos';

const zip = (entradas: Record<string, Uint8Array>, nome = 'notas.zip') => new File([zipSync(entradas) as BlobPart], nome, { type: 'application/zip' });

describe('expandirArquivos (zip, folders, other files)', () => {
  it('opens the XML and PDF entries of a zip, also in sub-folders', async () => {
    const z = zip({
      'novembro/nota 1.xml': strToU8('<NFe/>'),
      'novembro/nota 2.XML': strToU8('<NFe/>'),
      'danfse.pdf': strToU8('%PDF-1.4'),
      'leia-me.txt': strToU8('oi'),
      '__MACOSX/._nota 1.xml': strToU8('lixo'),
    });
    const { arquivos, ignorados } = await expandirArquivos([z, new File(['<a/>'], 'solta.xml'), new File(['x'], 'foto.jpg'), new File(['x'], '.DS_Store')]);
    expect(arquivos.map((f) => f.name).sort()).toEqual(['danfse.pdf', 'nota 1.xml', 'nota 2.XML', 'solta.xml']);
    expect(arquivos.find((f) => f.name === 'danfse.pdf')?.type).toBe('application/pdf');
    expect(await arquivos.find((f) => f.name === 'nota 1.xml')?.text()).toBe('<NFe/>');
    expect(ignorados.map((i) => i.nome)).toEqual(['notas.zip: leia-me.txt', 'foto.jpg']);
    // messages name the zip and the path inside it; loose files keep their name
    expect(nomeDeOrigem(arquivos.find((f) => f.name === 'nota 1.xml') as File)).toBe('notas.zip: novembro/nota 1.xml');
    expect(nomeDeOrigem(arquivos.find((f) => f.name === 'solta.xml') as File)).toBe('solta.xml');
  });
  it('an entry larger than 2 MB is listed, not sent', async () => {
    const z = zip({ 'grande.xml': new Uint8Array(LIMITE_ARQUIVO + 1) });
    const { arquivos, ignorados } = await expandirArquivos([z]);
    expect(arquivos).toEqual([]);
    expect(ignorados[0]?.motivo).toMatch(/maior que 2 MB/);
  });
  it('a broken zip says so', async () => {
    const { ignorados } = await expandirArquivos([new File(['não é zip'], 'quebrado.zip')]);
    expect(ignorados[0]).toMatchObject({ nome: 'quebrado.zip', motivo: expect.stringMatching(/danificado/) });
  });
});

describe('a loose file above 2 MB', () => {
  it('is refused here with the same reason as inside a ZIP (never sent to get a 413)', async () => {
    const grande = new File([new Uint8Array(LIMITE_ARQUIVO + 1)], 'danfse-grande.pdf', { type: 'application/pdf' });
    const ok = new File(['<x/>'], 'nota.xml', { type: 'text/xml' });
    const r = await expandirArquivos([grande, ok]);
    expect(r.arquivos).toEqual([ok]);
    expect(r.ignorados).toEqual([{ nome: 'danfse-grande.pdf', motivo: MSG_ARQUIVO_GRANDE }]);
  });
});
