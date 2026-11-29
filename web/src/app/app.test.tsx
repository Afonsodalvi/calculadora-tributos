import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, esquecerToken } from '../lib/api';
import { EmpresasProvider } from '../lib/empresas';
import { FaixaServidor } from './FaixaServidor';
import { PrimeiraEmpresa } from './PrimeiraEmpresa';
import { SeletorEmpresa } from './SeletorEmpresa';
import { TelaToken } from './TelaToken';

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => esquecerToken());
afterEach(() => {
  vi.unstubAllGlobals();
  location.hash = '';
});

describe('token screen (B1: the page never dies on a 401)', () => {
  it('asks for the token in a form, says when it is invalid, and retries', async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        const auth = (init.headers as Record<string, string>).authorization;
        return auth === 'Bearer token-de-teste-123' ? json({ ok: true }) : json({ erro: 'Token ausente ou inválido.' }, 401);
      }),
    );
    render(<TelaToken />);
    let resposta: Promise<unknown> = Promise.resolve();
    act(() => {
      resposta = api('/api/dados');
    });
    const campo = await screen.findByLabelText('Token de acesso');
    // the field exists before the dialog is shown (showModal runs in an effect): wait for it
    expect(await screen.findByRole('dialog', { name: 'Este servidor pede um token de acesso' })).toBeTruthy();
    await u.type(campo, 'errado');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByText(/Token inválido/);
    await u.clear(screen.getByLabelText('Token de acesso'));
    await u.type(screen.getByLabelText('Token de acesso'), 'token-de-teste-123');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    await expect(resposta).resolves.toMatchObject({ status: 200 });
    expect(sessionStorage.getItem('calculadora-api-token')).toBe('token-de-teste-123');
  });
});

describe('server-down banner', () => {
  it('appears when a call fails and leaves when the server answers again', async () => {
    const u = userEvent.setup();
    let fora = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (fora) throw new TypeError('Failed to fetch');
        return json({ status: 'ok' });
      }),
    );
    const voltou = vi.fn();
    render(<FaixaServidor aoVoltar={voltou} />);
    await act(async () => {
      await api('/api/info').catch(() => {});
    });
    expect(screen.getByRole('alert').textContent).toMatch(/Não foi possível falar com a calculadora/);
    fora = false;
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(voltou).toHaveBeenCalled();
  });
});

describe('first run', () => {
  it('creates the first company and opens its regime', async () => {
    const u = userEvent.setup();
    const pedidos: { metodo: string; corpo: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        pedidos.push({ metodo: init.method ?? 'GET', corpo: init.body ? JSON.parse(String(init.body)) : null });
        if (url === '/api/dados') return json({ pasta: '/tmp/dados', arquivo: '/tmp/dados/dados.db', empresas: [] });
        return json({ id: 'e1', nome: 'Oficina Teste', cnpj: '11222333000181', regime: 'regular', criadaEm: '', atualizadaEm: '' }, 201);
      }),
    );
    render(
      <EmpresasProvider>
        <PrimeiraEmpresa />
      </EmpresasProvider>,
    );
    await screen.findByRole('heading', { name: 'Vamos começar pela sua empresa' });
    await u.type(screen.getByLabelText('Nome da empresa'), 'Oficina Teste');
    await u.type(screen.getByLabelText(/CNPJ ou CPF/), '11.222.333/0001-81');
    await u.click(screen.getByRole('button', { name: 'Não sei qual é' }));
    expect(screen.getByText(/Se recebe essa guia, é Simples/)).toBeTruthy();
    await u.click(screen.getByLabelText(/Lucro Presumido ou Lucro Real/));
    await u.click(screen.getByRole('button', { name: 'Criar empresa e começar' }));
    await waitFor(() => expect(location.hash).toBe('#/regular'));
    expect(pedidos[1]).toEqual({ metodo: 'POST', corpo: { nome: 'Oficina Teste', cnpj: '11222333000181', regime: 'regular' } });
  });
});

describe('company form and header switcher: messages and focus', () => {
  it('the name error goes away once a name is typed', async () => {
    const u = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async () => json({ pasta: null, arquivo: null, empresas: [] })));
    render(
      <EmpresasProvider>
        <PrimeiraEmpresa />
      </EmpresasProvider>,
    );
    await u.click(await screen.findByRole('button', { name: 'Criar empresa e começar' }));
    expect(screen.getByText('Digite o nome da empresa.')).toBeTruthy();
    await u.type(screen.getByLabelText('Nome da empresa'), 'Padaria Exemplo Ltda');
    expect(screen.queryByText('Digite o nome da empresa.')).toBeNull();
  });

  it('after "Editar esta empresa" → Cancelar, the focus goes back to the "Empresa" button', async () => {
    const u = userEvent.setup();
    const empresa = { id: '5c1f9a2e-0d7b-4c33-9e61-2a7d4b8c1f00', nome: 'Padaria Exemplo Ltda', cnpj: '11222333000181', regime: 'simples', criadaEm: '', atualizadaEm: '' };
    vi.stubGlobal('fetch', vi.fn(async () => json({ pasta: null, arquivo: null, empresas: [empresa] })));
    render(
      <EmpresasProvider>
        <SeletorEmpresa />
      </EmpresasProvider>,
    );
    const botao = await screen.findByRole('button', { name: /Empresa/ });
    await u.click(botao);
    await u.click(screen.getByRole('button', { name: 'Editar esta empresa' }));
    await u.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(document.activeElement).toBe(botao));
  });
});

describe('whole app: company onboarding and navigation', () => {
  it.each(['', '#/simples', '#/regular', '#/meses'])('opens the same onboarding from %s, then focuses the selected regime', async (hash) => {
    const u = userEvent.setup();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { Aplicativo } = await import('./Aplicativo');
    const { INFO } = await import('../telas/simples/dadosDeTeste');
    let empresas: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const metodo = init.method ?? 'GET';
        if (url === '/api/info') return json({ versaoBase: null, modulos: [], autenticacao: false, modo: 'local', dadosSalvos: true, pastaDados: null });
        if (url === '/api/dados') return json({ pasta: null, arquivo: null, empresas });
        if (url === '/api/dados/empresas' && metodo === 'POST') {
          const nova = { id: '5c1f9a2e-0d7b-4c33-9e61-2a7d4b8c1f00', cnpj: null, criadaEm: '', atualizadaEm: '', ...JSON.parse(String(init.body)) };
          empresas = [nova];
          return json(nova, 201);
        }
        if (url.includes('/estado/')) return json({ versao: 0, dados: null, atualizadoEm: null });
        if (url === '/api/simples/info') return json(INFO);
        return json({ erro: 'não encontrado' }, 404);
      }),
    );
    location.hash = hash;
    render(<Aplicativo />);
    const nome = await screen.findByLabelText('Nome da empresa');
    expect(location.hash).toBe('#/inicio');
    const nav = within(screen.getByRole('navigation', { name: 'Principal' }));
    expect(nav.getByRole('link', { name: 'Cadastrar empresa' }).getAttribute('aria-current')).toBe('page');
    expect(nav.getByRole('link', { name: 'Empresas' }).getAttribute('href')).toBe('#/empresas');
    expect(nav.getByRole('link', { name: 'API' }).getAttribute('href')).toBe('#/api');
    expect(nav.queryByRole('link', { name: /Simples|regular|Meses|Cálculos/ })).toBeNull();
    await u.type(nome, 'Padaria Exemplo Ltda');
    await u.click(screen.getByLabelText(/Simples Nacional/));
    await u.click(screen.getByRole('button', { name: 'Criar empresa e começar' }));
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Simples Nacional' }, { timeout: 5000 });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(nav.getByRole('link', { name: 'Cálculos' }).getAttribute('href')).toBe('#/simples');
    expect(nav.getByRole('link', { name: 'Meses' })).toBeTruthy();
    expect(nav.queryByRole('link', { name: 'Cadastrar empresa' })).toBeNull();
    expect(screen.getByRole('link', { name: /fora do DAS/ }).getAttribute('href')).toBe('#/regular');
  });

  it('keeps the public server usable when company data is disabled', async () => {
    const { Aplicativo } = await import('./Aplicativo');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/info') return json({ modo: 'servidor', dadosSalvos: false });
      if (url === '/api/dados') return json({ erro: 'Dados desligados' }, 403);
      return json([]);
    }));
    render(<Aplicativo />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Consultas' })).toBeTruthy();
    const nav = within(screen.getByRole('navigation', { name: 'Principal' }));
    expect(nav.queryByRole('link', { name: 'Cadastrar empresa' })).toBeNull();
    expect(nav.getByRole('link', { name: 'API' }).getAttribute('href')).toBe('#/api');
  });
});
