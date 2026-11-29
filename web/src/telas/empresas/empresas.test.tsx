import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquecerToken } from '../../lib/api';
import { CHAVE_EMPRESA_ATUAL, EmpresasProvider, useEmpresas } from '../../lib/empresas';
import { InfoProvider } from '../../lib/info';
import type { Empresa } from '../../lib/tipos';
import TelaEmpresas from '.';
import { esquecerAviso } from './avisoPendente';

// Invented companies and folder (nothing from real data).
const PADARIA: Empresa = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', nome: 'Padaria Exemplo', cnpj: '11222333000181', regime: 'simples', criadaEm: '2026-02-03T10:00:00.000Z', atualizadaEm: '2026-02-03T10:00:00.000Z' };
const OFICINA: Empresa = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nome: 'Oficina Modelo', cnpj: null, regime: 'regular', criadaEm: '2026-03-04T10:00:00.000Z', atualizadaEm: '2026-03-04T10:00:00.000Z' };
const PASTA = '/home/teste/.local/share/calculadora-tributos';
const MSG_PUBLICO = 'Os dados salvos ficam desligados quando a calculadora é publicada sem token (PUBLIC_API=1, ALLOWED_HOSTS ou TRUST_PROXY sem API_TOKEN): defina API_TOKEN para usá-los.';

const json = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(corpo == null ? null : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });

interface Pedido {
  url: string;
  metodo: string;
  corpo: unknown;
  headers: Record<string, string>;
}

function servidor({ empresas = [PADARIA, OFICINA], dadosSalvos = true }: { empresas?: Empresa[]; dadosSalvos?: boolean } = {}) {
  let lista = [...empresas];
  const pedidos: Pedido[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = init.method ?? 'GET';
      const corpo = typeof init.body === 'string' ? JSON.parse(init.body) : null;
      pedidos.push({ url, metodo, corpo, headers: (init.headers ?? {}) as Record<string, string> });
      if (url === '/api/info') return json({ versaoBase: null, modulos: [], autenticacao: false, modo: dadosSalvos ? 'local' : 'servidor', dadosSalvos, pastaDados: dadosSalvos ? PASTA : null });
      if (!dadosSalvos && url.startsWith('/api/dados')) return json({ erro: MSG_PUBLICO }, 403);
      if (url === '/api/dados' && metodo === 'GET') return json({ pasta: PASTA, arquivo: `${PASTA}/dados.db`, empresas: lista });
      if (url === '/api/dados' && metodo === 'DELETE') {
        if ((init.headers as Record<string, string>)['x-confirmar'] !== 'apagar-tudo') return json({ erro: 'Para apagar todos os dados envie o cabeçalho x-confirmar: apagar-tudo.' }, 400);
        lista = [];
        return new Response(null, { status: 204 });
      }
      if (url === '/api/dados/empresas' && metodo === 'POST') {
        const nova = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', criadaEm: '2026-11-28T12:00:00.000Z', atualizadaEm: '2026-11-28T12:00:00.000Z', ...corpo };
        lista.push(nova);
        return json(nova, 201);
      }
      const m = /^\/api\/dados\/empresas\/([^/]+)$/.exec(url);
      if (m && metodo === 'PUT') {
        const e = { ...lista.find((x) => x.id === m[1])!, ...corpo };
        lista = lista.map((x) => (x.id === e.id ? e : x));
        return json(e);
      }
      if (m && metodo === 'DELETE') {
        lista = lista.filter((x) => x.id !== m[1]);
        return new Response(null, { status: 204 });
      }
      if (url === '/api/dados/backup' && metodo === 'GET') {
        return json({ formato: 'calculadora-tributos-backup', versao: 1, exportadoEm: '2026-11-28T12:00:00.000Z', empresas: lista }, 200, {
          'content-disposition': 'attachment; filename="calculadora-tributos-backup-2026-11-28.json"',
        });
      }
      if (url === '/api/dados/backup' && metodo === 'POST') {
        const vindas = (corpo as { empresas: Empresa[] }).empresas;
        lista = [...lista.filter((x) => !vindas.some((v) => v.id === x.id)), ...vindas];
        return json({ importadas: vindas.length });
      }
      return json({ erro: 'não encontrado' }, 404);
    }),
  );
  return pedidos;
}

/** Like the shell: the screen is mounted again when the current company changes. */
function ComChave() {
  const { atual } = useEmpresas();
  return <TelaEmpresas key={atual?.id ?? 'nenhuma'} />;
}

const montar = () =>
  render(
    <InfoProvider>
      <EmpresasProvider>
        <ComChave />
      </EmpresasProvider>
    </InfoProvider>,
  );

let baixados: { nome: string; blob: Blob }[] = [];
beforeEach(() => {
  esquecerToken();
  esquecerAviso();
  baixados = [];
  let ultimo: Blob | null = null;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => ((ultimo = b), 'blob:teste')), revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download && ultimo) baixados.push({ nome: this.download, blob: ultimo });
  });
});
afterEach(() => vi.unstubAllGlobals());

const linhaDe = (nome: string) => screen.getByRole('row', { name: new RegExp(nome) });

describe('Empresas: list, create, edit, switch, delete', () => {
  it('shows the registration day on the local calendar, not the UTC one', async () => {
    // 22:30 local time is already the next day in UTC for Brazil (UTC−3)
    const noite = new Date(2026, 10, 28, 22, 30).toISOString();
    servidor({ empresas: [{ ...PADARIA, criadaEm: noite, atualizadaEm: noite }] });
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    expect(linhaDe('Padaria Exemplo').textContent).toMatch(/28\/11\/2026/);
  });

  it('lists the companies and switches the one in use (the message survives the remount)', async () => {
    const u = userEvent.setup();
    servidor();
    montar();
    const tabela = await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    // sorted by name; the first one is in use when nothing was chosen
    const [, oficina, padaria] = within(tabela).getAllByRole('row');
    expect(oficina?.textContent).toMatch(/Oficina Modelo.*Em uso/);
    expect(oficina?.textContent).toMatch(/não informado/);
    expect(padaria?.textContent).toMatch(/11\.222\.333\/0001-81/);
    expect(padaria?.textContent).toMatch(/Simples Nacional/);
    expect(padaria?.textContent).toMatch(/03\/02\/2026/);

    await u.click(within(linhaDe('Padaria Exemplo')).getByRole('button', { name: 'Usar esta empresa Padaria Exemplo' }));
    await screen.findByText('Agora você está trabalhando com Padaria Exemplo.');
    expect(localStorage.getItem(CHAVE_EMPRESA_ATUAL)).toBe(PADARIA.id);
    expect(linhaDe('Padaria Exemplo').textContent).toMatch(/Em uso/);
    expect(within(linhaDe('Padaria Exemplo')).getByRole('link', { name: /Ir para o cálculo de Padaria Exemplo/ }).getAttribute('href')).toBe('#/simples');
  });

  it('creates a company in a dialog', async () => {
    const u = userEvent.setup();
    const pedidos = servidor();
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    await u.click(screen.getByRole('button', { name: 'Nova empresa' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nova empresa' });
    await u.type(within(dialogo).getByLabelText('Nome da empresa'), 'Studio Teste');
    await u.click(within(dialogo).getByLabelText(/Simples Nacional/));
    await u.click(within(dialogo).getByRole('button', { name: 'Cadastrar empresa' }));
    await screen.findByText('Studio Teste foi cadastrada e é a empresa em uso agora.');
    expect(pedidos.find((p) => p.metodo === 'POST')?.corpo).toEqual({ nome: 'Studio Teste', cnpj: null, regime: 'simples' });
    expect(linhaDe('Studio Teste').textContent).toMatch(/Em uso/);
  });

  it('edits a company', async () => {
    const u = userEvent.setup();
    const pedidos = servidor();
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    await u.click(within(linhaDe('Padaria Exemplo')).getByRole('button', { name: 'Editar Padaria Exemplo' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar Padaria Exemplo' });
    expect(within(dialogo).getByText(/Mudar o regime não apaga nada/)).toBeTruthy();
    const nome = within(dialogo).getByLabelText('Nome da empresa');
    await u.clear(nome);
    await u.type(nome, 'Padaria Exemplo Ltda');
    await u.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }));
    await screen.findByText('Cadastro de Padaria Exemplo Ltda salvo.');
    expect(pedidos.find((p) => p.metodo === 'PUT')).toMatchObject({ url: `/api/dados/empresas/${PADARIA.id}`, corpo: { nome: 'Padaria Exemplo Ltda', cnpj: '11222333000181', regime: 'simples' } });
  });

  it('deletes a company after a dialog that says what is lost', async () => {
    const u = userEvent.setup();
    const pedidos = servidor();
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    await u.click(within(linhaDe('Padaria Exemplo')).getByRole('button', { name: 'Apagar Padaria Exemplo' }));
    const dialogo = screen.getByRole('alertdialog', { name: 'Apagar Padaria Exemplo?' });
    expect(dialogo.textContent).toMatch(/as notas lidas, as escolhas e os cálculos/);
    expect(dialogo.textContent).toMatch(/Não dá para desfazer/);
    // a backup can be exported right there
    await u.click(within(dialogo).getByRole('button', { name: 'Exportar backup antes' }));
    await within(dialogo).findByText(/Backup salvo como calculadora-tributos-backup-2026-11-28\.json/);
    await u.click(within(dialogo).getByRole('button', { name: 'Apagar a empresa' }));
    await screen.findByText('Padaria Exemplo foi apagada deste computador.');
    expect(pedidos.some((p) => p.metodo === 'DELETE' && p.url === `/api/dados/empresas/${PADARIA.id}`)).toBe(true);
    expect(screen.queryByRole('row', { name: /Padaria Exemplo/ })).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Empresas cadastradas'));
  });

  it('invites to register or import when there is no company', async () => {
    servidor({ empresas: [] });
    montar();
    await screen.findByRole('heading', { name: 'Nenhuma empresa cadastrada' });
    expect(screen.getByRole('button', { name: 'Cadastrar uma empresa' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Importar backup' })).toBeTruthy();
  });
});

describe('Seus dados', () => {
  it('says where the file is and exports the backup', async () => {
    const u = userEvent.setup();
    servidor();
    montar();
    await screen.findByText(PASTA);
    expect(screen.getByText('dados.db')).toBeTruthy();
    expect(screen.getByText(/Nada disso é enviado para a internet/)).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Exportar backup' }));
    await screen.findByText('Backup salvo como calculadora-tributos-backup-2026-11-28.json, na pasta de downloads do navegador.');
    expect(baixados[0]?.nome).toBe('calculadora-tributos-backup-2026-11-28.json');
    expect(JSON.parse(await baixados[0]!.blob.text()).empresas).toHaveLength(2);
  });

  it('imports a backup after showing which companies come in and which are replaced', async () => {
    const u = userEvent.setup();
    const pedidos = servidor({ empresas: [PADARIA] });
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    const conteudo = {
      formato: 'calculadora-tributos-backup',
      versao: 1,
      exportadoEm: '2026-11-20T15:30:00.000Z',
      empresas: [
        { ...PADARIA, nome: 'Padaria Exemplo (cópia)', estados: { simples: { notas: [] } } },
        { ...OFICINA, estados: {} },
      ],
    };
    fireEvent.change(screen.getByTestId('arquivo-backup'), { target: { files: [new File([JSON.stringify(conteudo)], 'backup.json', { type: 'application/json' })] } });
    const dialogo = await screen.findByRole('dialog', { name: 'Importar este backup?' });
    expect(dialogo.textContent).toMatch(/com 2 empresas/);
    expect(dialogo.textContent).toMatch(/Substitui a empresa Padaria Exemplo deste computador\. Traz: Simples Nacional\./);
    expect(dialogo.textContent).toMatch(/Oficina Modelo.*Nova neste computador/);
    expect(dialogo.textContent).toMatch(/o que foi feito depois do backup se perde/);
    expect(pedidos.some((p) => p.url === '/api/dados/backup' && p.metodo === 'POST')).toBe(false);
    await u.click(within(dialogo).getByRole('button', { name: 'Importar 2 empresas' }));
    await screen.findByText('Backup importado: 2 empresas (Padaria Exemplo (cópia) e Oficina Modelo). Uma delas substituiu o cadastro que já existia aqui.');
    expect(pedidos.find((p) => p.url === '/api/dados/backup' && p.metodo === 'POST')?.corpo).toEqual(conteudo);
    expect(screen.getByRole('row', { name: /Oficina Modelo/ })).toBeTruthy();
  });

  it('refuses a file that is not a backup without sending it', async () => {
    const pedidos = servidor();
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    fireEvent.change(screen.getByTestId('arquivo-backup'), { target: { files: [new File(['<nfse/>'], 'nota.xml')] } });
    await screen.findByText(/Este arquivo não é um backup da calculadora de tributos/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pedidos.some((p) => p.url === '/api/dados/backup' && p.metodo === 'POST')).toBe(false);
  });

  it('erases everything only after the phrase is typed', async () => {
    const u = userEvent.setup();
    const pedidos = servidor();
    montar();
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    await u.click(screen.getByRole('button', { name: 'Apagar todos os dados' }));
    const dialogo = screen.getByRole('alertdialog', { name: 'Apagar todos os dados deste computador?' });
    expect(dialogo.textContent).toMatch(/2 empresas, com as notas lidas e os cálculos guardados, serão apagadas do arquivo dados\.db/);
    const campo = within(dialogo).getByLabelText(/Para confirmar, digite/);
    expect(document.activeElement).toBe(campo);
    await u.type(campo, 'apagar');
    await u.click(within(dialogo).getByRole('button', { name: 'Apagar tudo' }));
    expect(within(dialogo).getByText('Digite apagar tudo para confirmar.')).toBeTruthy();
    expect(pedidos.some((p) => p.url === '/api/dados' && p.metodo === 'DELETE')).toBe(false);
    await u.type(campo, ' tudo');
    await u.click(within(dialogo).getByRole('button', { name: 'Apagar tudo' }));
    await screen.findByText('Todos os dados deste computador foram apagados.');
    expect(pedidos.find((p) => p.url === '/api/dados' && p.metodo === 'DELETE')?.headers['x-confirmar']).toBe('apagar-tudo');
    await screen.findByRole('heading', { name: 'Nenhuma empresa cadastrada' });
  });

  it('after "apagar tudo" the old message of a deleted company goes away and the remembered company is forgotten (screen mounted once, as in the shell)', async () => {
    const u = userEvent.setup();
    servidor();
    localStorage.setItem(CHAVE_EMPRESA_ATUAL, OFICINA.id);
    render(
      <InfoProvider>
        <EmpresasProvider>
          <TelaEmpresas />
        </EmpresasProvider>
      </InfoProvider>,
    );
    await screen.findByRole('table', { name: 'Empresas cadastradas neste computador' });
    await u.click(within(linhaDe('Padaria Exemplo')).getByRole('button', { name: 'Apagar Padaria Exemplo' }));
    await u.click(within(screen.getByRole('alertdialog', { name: 'Apagar Padaria Exemplo?' })).getByRole('button', { name: 'Apagar a empresa' }));
    await screen.findByText('Padaria Exemplo foi apagada deste computador.');
    await u.click(screen.getByRole('button', { name: 'Apagar todos os dados' }));
    const dialogo = screen.getByRole('alertdialog', { name: 'Apagar todos os dados deste computador?' });
    await u.type(within(dialogo).getByLabelText(/Para confirmar, digite/), 'apagar tudo');
    await u.click(within(dialogo).getByRole('button', { name: 'Apagar tudo' }));
    await screen.findByRole('heading', { name: 'Nenhuma empresa cadastrada' });
    expect(screen.queryByText('Padaria Exemplo foi apagada deste computador.')).toBeNull();
    await waitFor(() => expect(localStorage.getItem(CHAVE_EMPRESA_ATUAL)).toBeNull());
  });

  it('explains in plain words why nothing is saved on a server published without token', async () => {
    servidor({ dadosSalvos: false });
    montar();
    await screen.findByText('Esta calculadora não está guardando dados');
    expect(screen.getByText(/foi publicada na rede sem um token de acesso/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nova empresa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exportar backup' })).toBeNull();
  });
});
