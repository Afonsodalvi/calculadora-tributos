// The API page in jsdom over the real docs/openapi.json (mocked server): groups, filter, curl and
// PowerShell lines, "Executar aqui" with a JSON answer, a file answer offered as a download, routes
// that change the saved data, and the token note.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquecerToken } from '../../lib/api';
import { InfoProvider } from '../../lib/info';
import docTexto from '../../../../docs/openapi.json?raw';
import TelaApi from '.';

const DOC = JSON.parse(docTexto) as unknown;
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface Pedido {
  metodo: string;
  url: string;
  corpo: unknown;
  cabecalhos: Record<string, string>;
}
let pedidos: Pedido[];
let info: Record<string, unknown>;
let baixados: { nome: string; blob: Blob }[];

beforeEach(() => {
  esquecerToken();
  pedidos = [];
  baixados = [];
  info = { versaoBase: { v: 'V0074', d: '2026-11-26 00:00:00' }, modulos: [], autenticacao: false, modo: 'local', dadosSalvos: true };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = init.method ?? 'GET';
      pedidos.push({ metodo, url, corpo: init.body, cabecalhos: (init.headers ?? {}) as Record<string, string> });
      if (url === '/api/openapi.json') return json(DOC);
      if (url === '/api/info') return json(info);
      if (url === '/api/calculadora/dados-abertos/ufs') return json([{ codigo: 41, sigla: 'PR', nome: 'Paraná' }]);
      if (url.startsWith('/api/danfse'))
        return new Response('%PDF-1.7 de teste', { headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="danfse.pdf"' } });
      return json({ erro: 'Rota não encontrada.' }, 404);
    }),
  );
  let ultimo: Blob | null = null;
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    ultimo = b as Blob;
    return 'blob:teste';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (ultimo) baixados.push({ nome: this.download, blob: ultimo });
  });
  history.replaceState(null, '', '#/api');
});
afterEach(() => vi.unstubAllGlobals());

function montar() {
  const u = userEvent.setup();
  render(
    <StrictMode>
      <InfoProvider>
        <TelaApi />
      </InfoProvider>
    </StrictMode>,
  );
  return u;
}

/** Opens the <details> of one route and returns it. */
async function abrirRota(u: ReturnType<typeof userEvent.setup>, metodo: string, caminho: string) {
  const resumo = (await screen.findAllByText(caminho, { selector: 'code.api-caminho' }))
    .map((c) => c.closest('summary') as HTMLElement)
    .find((s) => within(s).queryByText(metodo, { selector: '.api-metodo' }));
  if (!resumo) throw new Error(`rota ${metodo} ${caminho} não encontrada`);
  await u.click(resumo);
  const detalhes = resumo.closest('details') as HTMLDetailsElement;
  await waitFor(() => expect(detalhes.open).toBe(true));
  return detalhes;
}

describe('API page', () => {
  it('three groups of routes and the main example in curl and PowerShell', async () => {
    montar();
    expect(await screen.findByRole('heading', { level: 3, name: /^Aplicação/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /^Regime regular \(contrato oficial\)/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /^Simples Nacional \(contrato oficial\)/ })).toBeTruthy();
    expect(screen.getByText(/^78 rotas$/)).toBeTruthy();
    expect(screen.getByText('Modo local')).toBeTruthy();
    const codigo = screen.getAllByText(/observabilidade\/regime-geral/, { selector: 'pre' }).map((p) => p.textContent ?? '');
    expect(codigo[0]).toMatch(/^curl -s -X POST 'http:\/\/localhost(:\d+)?\/api\/calculadora\/observabilidade\/regime-geral' -H 'Content-Type: application\/json' -d '/);
    expect(codigo[1]).toMatch(/^Invoke-RestMethod -Method Post -Uri '.*' -ContentType 'application\/json; charset=utf-8' -Body '/);
  });

  it('the filter narrows the list and says how many routes are left', async () => {
    const u = montar();
    await screen.findByText(/^78 rotas$/);
    await u.type(screen.getByRole('searchbox', { name: /Filtrar rotas/ }), 'danfse');
    expect(screen.getByText(/^2 de 78 rotas$/)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: /^Regime regular/ })).toBeNull();
    await u.clear(screen.getByRole('searchbox', { name: /Filtrar rotas/ }));
    await u.type(screen.getByRole('searchbox', { name: /Filtrar rotas/ }), 'nada disso');
    expect(screen.getByText('Nenhuma rota com "nada disso"')).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Limpar o filtro' }));
    expect(screen.getByText(/^78 rotas$/)).toBeTruthy();
  });

  it('"Executar aqui" on a GET: status and the JSON body, on this same server', async () => {
    const u = montar();
    const rota = await abrirRota(u, 'GET', '/calculadora/dados-abertos/ufs');
    const pres = within(rota).getAllByText(/dados-abertos\/ufs/, { selector: 'pre' });
    expect(pres.map((p) => p.textContent)).toEqual([
      expect.stringMatching(/^curl -s -X GET '.*\/api\/calculadora\/dados-abertos\/ufs'$/),
      expect.stringMatching(/^Invoke-RestMethod -Method Get -Uri '.*\/api\/calculadora\/dados-abertos\/ufs'$/),
    ]);
    expect((within(rota).getByRole('textbox', { name: /Endereço/ }) as HTMLInputElement).value).toBe('/calculadora/dados-abertos/ufs');
    await u.click(within(rota).getByRole('button', { name: 'Executar aqui' }));
    const titulo = await within(rota).findByRole('heading', { name: /Resposta 200 OK/ });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(within(rota).getByLabelText('Corpo da resposta').textContent).toContain('"sigla": "PR"');
    expect(pedidos.at(-1)).toMatchObject({ metodo: 'GET', url: '/api/calculadora/dados-abertos/ufs' });
  });

  it('an address with a placeholder is refused before sending', async () => {
    const u = montar();
    const rota = await abrirRota(u, 'GET', '/calculadora/simples-nacional/atividades/{codigo}');
    const endereco = within(rota).getByRole('textbox', { name: /Endereço/ }) as HTMLInputElement;
    await u.clear(endereco);
    await u.type(endereco, '/calculadora/simples-nacional/atividades/{{codigo}');
    const antes = pedidos.length;
    await u.click(within(rota).getByRole('button', { name: 'Executar aqui' }));
    expect(await within(rota).findByText(/Troque o que está entre < > ou \{ \} por um valor antes de executar\./)).toBeTruthy();
    expect(pedidos.length).toBe(antes);
  });

  it('the DANFSe PDF: asks for the XML file, sends it and offers the PDF as a download', async () => {
    const u = montar();
    const rota = await abrirRota(u, 'POST', '/danfse');
    expect(within(rota).getAllByText(/-o 'danfse\.pdf'|-OutFile 'danfse\.pdf'/, { selector: 'pre' })).toHaveLength(2);
    // the hints fit where they are: no curl flag in the form, no "< > ou { }" when the command has none
    expect(within(rota).queryByText(/Acrescente -o/)).toBeNull();
    expect(within(rota).queryByText(/Troque o que está entre/)).toBeNull();
    expect(within(rota).getByText('Crie o arquivo nfse.xml (vai com @ no curl e em -InFile no PowerShell) antes de rodar.')).toBeTruthy();
    await u.click(within(rota).getByRole('button', { name: 'Executar aqui' }));
    expect(await within(rota).findByText(/Escolha o arquivo a enviar/)).toBeTruthy();
    const xml = new File(['<NFSe/>'], 'nota.xml', { type: 'text/xml' });
    await u.upload(within(rota).getByLabelText(/Arquivo para enviar/), xml);
    await u.click(within(rota).getByRole('button', { name: 'Executar aqui' }));
    expect(await within(rota).findByText('O servidor devolveu um arquivo.')).toBeTruthy();
    const enviados = pedidos.filter((p) => p.url.startsWith('/api/danfse'));
    expect(enviados).toHaveLength(1); // the PDF is generated once (api() with binario)
    const enviado = enviados.at(-1);
    expect(enviado?.metodo).toBe('POST');
    expect(enviado?.corpo).toBe(xml);
    await u.click(within(rota).getByRole('button', { name: 'Baixar danfse.pdf' }));
    expect(baixados.map((b) => b.nome)).toEqual(['danfse.pdf']);
    expect(await baixados[0]?.blob.text()).toBe('%PDF-1.7 de teste');
  });

  it('routes that change the saved data do not run from the page', async () => {
    const u = montar();
    const rota = await abrirRota(u, 'DELETE', '/dados');
    expect(within(rota).getByText(/altera ou apaga os dados salvos neste computador/)).toBeTruthy();
    expect(within(rota).queryByRole('button', { name: 'Executar aqui' })).toBeNull();
  });

  it('with a token: a note on the header and the examples carry it', async () => {
    info = { ...info, autenticacao: true, modo: 'servidor' };
    const u = montar();
    expect(await screen.findByText('Este servidor pede um token')).toBeTruthy();
    const rota = await abrirRota(u, 'GET', '/calculadora/dados-abertos/ufs');
    const [curl, ps] = within(rota).getAllByText(/dados-abertos\/ufs/, { selector: 'pre' }).map((p) => p.textContent);
    expect(curl).toContain(`-H 'Authorization: Bearer SEU_TOKEN'`);
    expect(ps).toContain(`-Headers @{ Authorization = 'Bearer SEU_TOKEN' }`);
  });

  it('published without a token (also behind a proxy, where modo is still "local")', async () => {
    info = { ...info, dadosSalvos: false };
    montar();
    expect(await screen.findByText('Este servidor foi publicado sem token')).toBeTruthy();
  });
});
