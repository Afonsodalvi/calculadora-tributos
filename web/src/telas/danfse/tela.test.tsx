// The "Gerar DANFSe" screen end to end in jsdom: files in, one POST /api/danfse per XML (mocked
// fetch), options per note, errors, cancel, downloads (PDF and ZIP). Public fixtures only.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { unzipSync } from 'fflate';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nfeValido from '../../../../test/fixtures/notas/oficiais/nfe_valido.xml?raw';
import comIbsCbs from '../../../../test/fixtures/danfse/oficiais/nfse_valido_com_IBSCBS.xml?raw';
import semIbsCbs from '../../../../test/fixtures/danfse/oficiais/nfse_valido_sem_IBSCBS.xml?raw';
import { esquecerToken } from '../../lib/api';
import { EmpresasProvider } from '../../lib/empresas';
import TelaDanfse from '.';

const CHAVE_228 = '41137002211111111000111000000000022826054848833960';
const EMPRESA = { id: 'e1', nome: 'Oficina Teste', cnpj: '11222333000181', regime: 'simples', criadaEm: '', atualizadaEm: '' };
const PDF = '%PDF-1.7 de teste';
const eventoCancelamento = `<?xml version="1.0" encoding="UTF-8"?><evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infEvento Id="EVT${CHAVE_228}1011010001"><pedRegEvento versao="1.00"><infPedReg Id="PRE${CHAVE_228}101101001"><tpAmb>1</tpAmb><chNFSe>${CHAVE_228}</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>1</cMotivo></e101101></infPedReg></pedRegEvento></infEvento></evento>`;

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const xml = (texto: string, nome: string) => new File([texto], nome, { type: 'text/xml' });

interface Pedido {
  metodo: string;
  url: string;
  corpo: unknown;
}
let pedidos: Pedido[];
let responderDanfse: (url: string, init: RequestInit) => Response | Promise<Response>;
let baixados: { nome: string; blob: Blob }[];

const pedidosDanfse = () => pedidos.filter((p) => p.url.startsWith('/api/danfse'));

beforeEach(() => {
  esquecerToken();
  pedidos = [];
  baixados = [];
  responderDanfse = () => new Response(PDF, { headers: { 'content-type': 'application/pdf' } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = init.method ?? 'GET';
      pedidos.push({ metodo, url, corpo: init.body });
      if (url === '/api/dados') return json({ pasta: '/tmp/dados', arquivo: '/tmp/dados/dados.db', empresas: [EMPRESA] });
      if (url === '/api/dados/empresas/e1/estado/danfse') return metodo === 'GET' ? json({ erro: 'Não encontrado.' }, 404) : json({ versao: 1, atualizadoEm: '2026-11-28T14:00:00.000Z' });
      if (url.startsWith('/api/danfse')) return responderDanfse(url, init);
      return json({ erro: 'Rota não encontrada.' }, 404);
    }),
  );
  localStorage.setItem('calculadora-empresa-atual', 'e1');
  let ultimo: Blob | null = null;
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    ultimo = b as Blob;
    return 'blob:teste';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (ultimo) baixados.push({ nome: this.download, blob: ultimo });
  });
});
afterEach(() => vi.unstubAllGlobals());

async function montar() {
  const u = userEvent.setup({ applyAccept: false });
  // StrictMode as in main.tsx: effects run, clean up and run again (a "mounted" flag must survive it)
  render(
    <StrictMode>
      <EmpresasProvider>
        <TelaDanfse />
      </EmpresasProvider>
    </StrictMode>,
  );
  await screen.findByText(/lembra o modelo e o canhoto para Oficina Teste/);
  const enviar = (arquivos: File[]) => u.upload(screen.getByTestId('danfse-arquivos'), arquivos);
  return { u, enviar };
}

describe('Gerar DANFSe', () => {
  it('generates one PDF per XML as soon as the files come in; downloads each one or all in a ZIP named after the numbers', async () => {
    const { u, enviar } = await montar();
    expect(screen.getByText(/O DANFSe é só uma representação da NFS-e/)).toBeTruthy();
    expect(screen.getByText(/gerado neste computador/)).toBeTruthy();

    await enviar([xml(comIbsCbs, 'nota-228.xml'), xml(semIbsCbs, 'nota-223.xml')]);
    await screen.findByText('2 notas · 2 PDFs prontos');
    expect(pedidosDanfse().map((p) => [p.metodo, p.url])).toEqual([
      ['POST', '/api/danfse?stc=0&canhoto=true&modo=corrigido'],
      ['POST', '/api/danfse?stc=0&canhoto=true&modo=corrigido'],
    ]);
    // the raw XML is the body
    expect(pedidosDanfse()[0]?.corpo).toBeInstanceOf(File);
    expect(await (pedidosDanfse()[0]?.corpo as File).text()).toBe(comIbsCbs);
    expect(screen.getByText(/2 PDFs gerados\./)).toBeTruthy();
    // after the batch the focus is on the summary (screen readers hear it)
    await waitFor(() => expect(document.activeElement?.textContent).toBe('2 notas · 2 PDFs prontos'));

    await u.click(screen.getByRole('button', { name: 'Baixar PDF da NFS-e nº 228' }));
    expect(baixados.map((b) => b.nome)).toEqual(['DANFSe-228.pdf']);

    await u.click(screen.getByRole('button', { name: 'Baixar os 2 PDFs (ZIP)' }));
    await waitFor(() => expect(baixados).toHaveLength(2));
    const zip = baixados[1];
    expect(zip?.nome).toMatch(/^DANFSe-\d{4}-\d{2}-\d{2}\.zip$/);
    const conteudo = unzipSync(new Uint8Array(await (zip as { blob: Blob }).blob.arrayBuffer()));
    expect(Object.keys(conteudo).sort()).toEqual(['DANFSe-223.pdf', 'DANFSe-228.pdf']);
    expect(new TextDecoder().decode(conteudo['DANFSe-228.pdf'])).toBe(PDF);
  });

  it('situação and canhoto per note regenerate its PDF; the mode regenerates all and is remembered for the company', async () => {
    const { u, enviar } = await montar();
    await enviar([xml(comIbsCbs, 'nota-228.xml')]);
    await screen.findByText('1 nota · 1 PDF pronto');

    await u.selectOptions(screen.getByLabelText('Situação da NFS-e nº 228'), '2');
    await waitFor(() => expect(pedidosDanfse().at(-1)?.url).toBe('/api/danfse?stc=2&canhoto=true&modo=corrigido'));
    await screen.findByText('1 nota · 1 PDF pronto');
    await u.click(screen.getByRole('button', { name: 'Baixar PDF da NFS-e nº 228' }));
    expect(baixados.at(-1)?.nome).toBe('DANFSe-228-cancelada.pdf');

    await u.click(screen.getByLabelText('Com canhoto: NFS-e nº 228'));
    await waitFor(() => expect(pedidosDanfse().at(-1)?.url).toBe('/api/danfse?stc=2&canhoto=false&modo=corrigido'));
    // the general box shows "mixed": this note differs from it
    expect((screen.getByLabelText(/Com canhoto de recebimento/) as HTMLInputElement).indeterminate).toBe(true);

    await u.click(screen.getByLabelText(/Igual ao gerador oficial \(byte a byte\)/));
    await waitFor(() => expect(pedidosDanfse().at(-1)?.url).toBe('/api/danfse?stc=2&canhoto=false&modo=fiel'));
    await waitFor(
      () => {
        const put = pedidos.find((p) => p.metodo === 'PUT' && p.url === '/api/dados/empresas/e1/estado/danfse');
        // never saved before: the first save carries version 0 (409 if another tab saved first)
        expect(put && JSON.parse(String(put.corpo))).toEqual({ dados: { modo: 'fiel', canhoto: true }, versao: 0 });
      },
      { timeout: 3000 },
    );
  });

  it('a refused XML says why in plain words, with "Tentar de novo" and "Remover"', async () => {
    responderDanfse = () => json({ sucesso: false, mensagem: 'XML syntax error on line 71: unexpected EOF' }, 400);
    const { u, enviar } = await montar();
    await enviar([xml(comIbsCbs, 'nota-228.xml')]);
    await screen.findByText(/O XML termina no meio \(linha 71\): o arquivo está incompleto\./);
    expect(screen.getByText('1 nota · 0 PDFs prontos · 1 com erro')).toBeTruthy();
    expect(screen.getByText('Detalhe técnico')).toBeTruthy();

    responderDanfse = () => new Response(PDF, { headers: { 'content-type': 'application/pdf' } });
    const tentar = screen.getByRole('button', { name: 'Tentar de novo: NFS-e nº 228' });
    await u.click(tentar);
    await screen.findByText('1 nota · 1 PDF pronto');
    // the same button became "Baixar PDF": the focus stayed on it
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Baixar PDF da NFS-e nº 228' }));

    await u.click(screen.getByRole('button', { name: 'Remover NFS-e nº 228 da lista' }));
    expect(screen.queryByRole('table')).toBeNull();
    // the button is gone with its row: the focus lands on the list summary, not on the page body
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Nenhuma nota na lista.'));
  });

  it('a cancellation event in the same drop marks the note as Cancelada; NF-e and PDFs are set aside with the reason', async () => {
    const { u, enviar } = await montar();
    await enviar([xml(comIbsCbs, 'nota-228.xml'), xml(eventoCancelamento, 'canc.xml'), xml(nfeValido, 'nfe.xml'), new File(['%PDF'], 'danfse.pdf', { type: 'application/pdf' })]);
    await screen.findByText('1 nota · 1 PDF pronto');
    expect(pedidosDanfse().map((p) => p.url)).toEqual(['/api/danfse?stc=2&canhoto=true&modo=corrigido']);
    expect((screen.getByLabelText('Situação da NFS-e nº 228') as HTMLSelectElement).value).toBe('2');
    expect(screen.getByText('Cancelamento de NFS-e (arquivo canc.xml)')).toBeTruthy();
    expect(screen.getByText(/1 nota adicionada\. 1 evento de cancelamento lido\. 1 nota marcada como cancelada ou substituída\. 2 arquivos ignorados/)).toBeTruthy();

    await u.click(screen.getByText('2 arquivos ignorados (não viram DANFSe)'));
    const lista = screen.getByText('2 arquivos ignorados (não viram DANFSe)').closest('details') as HTMLElement;
    expect(within(lista).getByText(/NF-e ou NFC-e \(mercadorias\)/)).toBeTruthy();
    expect(within(lista).getByText(/É um PDF\. O DANFSe sai do XML da NFS-e/)).toBeTruthy();

    // the same note again: not added twice
    await enviar([xml(comIbsCbs, 'copia.xml')]);
    await screen.findByText(/1 arquivo era de uma nota que já estava na lista\./);
    expect(screen.getAllByRole('row')).toHaveLength(2); // header + one note
  });

  it('a broken copy of a note is replaced when the good file of the same note comes in', async () => {
    // cut in the middle: the browser cannot parse it, the number and key still come by pattern
    const truncado = comIbsCbs.slice(0, Math.floor(comIbsCbs.length / 2));
    responderDanfse = (_url, init) =>
      (init.body as File).text().then((t) => (t === truncado ? json({ sucesso: false, mensagem: 'XML syntax error on line 40: unexpected EOF' }, 400) : new Response(PDF, { headers: { 'content-type': 'application/pdf' } })));
    const { enviar } = await montar();
    await enviar([xml(truncado, 'nota-228-cortada.xml')]);
    await screen.findByText(/O XML termina no meio \(linha 40\)/);

    await enviar([xml(comIbsCbs, 'nota-228.xml')]);
    await screen.findByText('1 nota · 1 PDF pronto');
    expect(screen.getByText(/1 nota que estava com erro recebeu o arquivo novo\./)).toBeTruthy();
    expect(screen.getByText('Arquivo: nota-228.xml')).toBeTruthy();
    expect(screen.queryByText(/O XML termina no meio/)).toBeNull();
    // a good copy of a note that is fine is just a repeat
    await enviar([xml(comIbsCbs, 'copia.xml')]);
    await screen.findByText(/1 arquivo era de uma nota que já estava na lista\./);
    expect(pedidosDanfse()).toHaveLength(2);
  });

  it('files dropped during a run are read at once and join the running queue', async () => {
    let liberar: () => void = () => {};
    const portao = new Promise<void>((ok) => {
      liberar = ok;
    });
    responderDanfse = async () => {
      await portao;
      return new Response(PDF, { headers: { 'content-type': 'application/pdf' } });
    };
    const { enviar } = await montar();
    await enviar([xml(comIbsCbs, 'nota-228.xml')]);
    await screen.findByText('Gerando 1 de 1: NFS-e nº 228…');
    await enviar([xml(semIbsCbs, 'nota-223.xml')]);
    // still waiting for the first PDF: the second note is already listed and counted
    await screen.findByText('Gerando 1 de 2: NFS-e nº 228…');
    expect(screen.getAllByRole('row')).toHaveLength(3);
    liberar();
    await screen.findByText('2 notas · 2 PDFs prontos');
    expect(pedidosDanfse()).toHaveLength(2);
  });

  it('Cancelar stops a long run; what was left can be generated later', async () => {
    responderDanfse = (_url, init) =>
      new Promise((_ok, falha) => {
        init.signal?.addEventListener('abort', () => falha(new DOMException('Cancelado', 'AbortError')));
      });
    const { u, enviar } = await montar();
    await enviar([xml(comIbsCbs, 'nota-228.xml'), xml(semIbsCbs, 'nota-223.xml')]);
    await screen.findByText('Gerando 1 de 2: NFS-e nº 228…');
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    await screen.findByText('Geração cancelada. Nenhum PDF gerado. 2 notas ficaram sem PDF.');
    expect(screen.getAllByText('Ainda sem PDF.')).toHaveLength(2);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('2 notas · 0 PDFs prontos'));

    responderDanfse = () => new Response(PDF, { headers: { 'content-type': 'application/pdf' } });
    await u.click(screen.getByRole('button', { name: 'Gerar os 2 PDFs que faltam' }));
    await screen.findByText('2 notas · 2 PDFs prontos');
  });
});
