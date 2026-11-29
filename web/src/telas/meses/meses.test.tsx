import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquecerToken } from '../../lib/api';
import { EmpresasProvider } from '../../lib/empresas';
import type { Historico } from '../../lib/historico';
import type { Empresa } from '../../lib/tipos';
import TelaMeses from '.';

// Invented company (the CNPJ is the classic test number with valid check digits).
const EMPRESA: Empresa = {
  id: '0b6d1c1e-7d7a-4c49-9d65-3f1f2a6b9c10',
  nome: 'Padaria Exemplo',
  cnpj: '11222333000181',
  regime: 'simples',
  criadaEm: '2026-01-02T10:00:00.000Z',
  atualizadaEm: '2026-01-02T10:00:00.000Z',
};

const SIMPLES: Historico = {
  atualizadoEm: '2026-11-10T13:00:00.000Z',
  meses: [
    { competencia: '2025-12', situacao: 'calculado', notas: 2, receita: '9000.00', total: '400.00' },
    { competencia: '2026-01', situacao: 'calculado', notas: 3, receita: '10000.00', total: '410.09', vencimento: '2026-02-20', reforma: { cbs: '80.00', ibs: '1.00', total: '430.59' } },
    { competencia: '2026-02', situacao: 'pendente', notas: 1, receita: '5000.00', total: null, pendencia: 'Informe o RBT12 de fevereiro.' },
    { competencia: '2026-03', situacao: 'desatualizado', notas: 2, receita: '7000.00', total: '300.00', pendencia: 'Os dados mudaram depois do cálculo: calcule de novo.' },
  ],
};
const REGULAR: Historico = {
  atualizadoEm: '2026-10-05T13:00:00.000Z',
  meses: [{ competencia: '2026-09', situacao: 'calculado', notas: 1, receita: '18640.00', total: '186.40', reforma: { cbs: '167.76', ibs: '18.64', total: '186.40' } }],
};

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

interface Cenario {
  simples?: Historico | null;
  regular?: Historico | null;
  falhar?: boolean;
  empresa?: Empresa;
}

function servidor(c: Cenario) {
  const pedidos: { url: string; metodo: string }[] = [];
  const estado = { falhar: c.falhar ?? false };
  const empresa = c.empresa ?? EMPRESA;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      pedidos.push({ url, metodo: init.method ?? 'GET' });
      if (url === '/api/dados') return json({ pasta: '/tmp/dados-teste', arquivo: '/tmp/dados-teste/dados.db', empresas: [empresa] });
      const m = /\/api\/dados\/empresas\/([^/]+)\/estado\/([a-z]+)$/.exec(url);
      if (m) {
        if (estado.falhar) return json({ erro: 'Erro interno.' }, 500);
        const h = m[2] === 'simples' ? c.simples : m[2] === 'regular' ? c.regular : null;
        return h ? json({ versao: 4, dados: { notas: [], historico: h }, atualizadoEm: h.atualizadoEm }) : json({ erro: 'Nada salvo ainda.' }, 404);
      }
      return json({ erro: 'não encontrado' }, 404);
    }),
  );
  return { pedidos, estado };
}

const montar = () =>
  render(
    <EmpresasProvider>
      <TelaMeses />
    </EmpresasProvider>,
  );

beforeEach(() => {
  esquecerToken();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 3, 15, 10, 0, 0)); // 15/04/2026, local time
  location.hash = '#/meses';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  location.hash = '';
});

describe('Meses (read-only year view)', () => {
  it('shows each month of the year with its situação, values, differences and a link to open it', async () => {
    const { pedidos } = servidor({ simples: SIMPLES, regular: null });
    montar();
    const tabela = await screen.findByRole('table', { name: 'DAS de cada mês de 2026' });
    expect(screen.getByRole('heading', { level: 2, name: 'Simples Nacional em 2026' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Regime regular/ })).toBeNull();

    const linhas = within(tabela).getAllByRole('row');
    // header + Jan..Apr (current month) + footer
    expect(linhas).toHaveLength(6);
    const jan = within(tabela).getByRole('row', { name: /Janeiro de 2026/ });
    expect(jan.textContent).toMatch(/Calculado/);
    expect(jan.textContent).toMatch(/R\$\s10\.000,00/);
    expect(jan.textContent).toMatch(/R\$\s410,09/);
    expect(jan.textContent).toMatch(/20\/02\/2026/);
    expect(jan.textContent).toMatch(/\+R\$\s10,09/); // vs December 2025
    expect(jan.textContent).toMatch(/R\$\s430,59/); // DAS with the 2027 rules
    expect(jan.textContent).toMatch(/\+R\$\s20,50/); // difference with the reform
    expect(within(jan).getByRole('link', { name: 'Janeiro de 2026: abrir no Simples Nacional' }).getAttribute('href')).toBe('#/simples?competencia=2026-01');

    const fev = within(tabela).getByRole('row', { name: /Fevereiro de 2026/ });
    expect(fev.textContent).toMatch(/Pendente/);
    expect(fev.textContent).toMatch(/Informe o RBT12 de fevereiro/);
    const mar = within(tabela).getByRole('row', { name: /Março de 2026/ });
    expect(mar.textContent).toMatch(/Desatualizado/);
    expect(mar.textContent).toMatch(/calcule de novo/);
    const abr = within(tabela).getByRole('row', { name: /Abril de 2026/ });
    expect(abr.textContent).toMatch(/Sem notas/);
    expect(within(abr).getByRole('link', { name: 'Abril de 2026: calcular no Simples Nacional' })).toBeTruthy();

    const total = linhas.at(-1)!;
    expect(total.textContent).toMatch(/Total de 2026/);
    expect(total.textContent).toMatch(/R\$\s22\.000,00/);
    expect(total.textContent).toMatch(/R\$\s710,09/);

    // what needs attention, with links to the months
    const atencao = screen.getByText('2 meses precisam de atenção').closest('.aviso') as HTMLElement;
    expect(within(atencao).getByRole('link', { name: 'Fevereiro de 2026' }).getAttribute('href')).toBe('#/simples?competencia=2026-02');

    // read-only: never PUT/POST/DELETE
    expect(pedidos.every((p) => p.metodo === 'GET')).toBe(true);
  });

  it('changes the year through the address (#/meses?ano=2025)', async () => {
    const u = userEvent.setup();
    servidor({ simples: SIMPLES });
    montar();
    await screen.findByRole('table', { name: 'DAS de cada mês de 2026' });
    await u.selectOptions(screen.getByLabelText('Ano'), '2025');
    expect(location.hash).toBe('#/meses?ano=2025');
    const tabela = await screen.findByRole('table', { name: 'DAS de cada mês de 2025' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(14); // header + 12 months + footer
    expect(within(tabela).getByRole('row', { name: /Dezembro de 2025/ }).textContent).toMatch(/R\$\s400,00/);
  });

  it('invites to calculate when nothing was saved yet', async () => {
    servidor({ simples: null, regular: null });
    montar();
    await screen.findByRole('heading', { name: 'Nenhum mês calculado ainda' });
    expect(screen.getByRole('link', { name: 'Calcular o DAS de um mês' }).getAttribute('href')).toBe('#/simples');
    expect(screen.queryByRole('button', { name: 'Baixar planilha (CSV)' })).toBeNull();
  });

  it("does not hide months saved in the other regime", async () => {
    servidor({ simples: null, regular: REGULAR });
    montar();
    await screen.findByRole('heading', { name: 'Regime regular em 2026' });
    expect(screen.getByRole('heading', { name: 'Simples Nacional em 2026' })).toBeTruthy();
    expect(screen.getByText(/Esta empresa está cadastrada no Simples Nacional, mas há meses salvos no regime regular/)).toBeTruthy();
    const tabela = screen.getByRole('table', { name: 'CBS, IBS e IS de cada mês de 2026' });
    const set = within(tabela).getByRole('row', { name: /Setembro de 2026/ });
    expect(set.textContent).toMatch(/CBS R\$\s167,76/);
    expect(set.textContent).toMatch(/IBS R\$\s18,64/);
    expect(within(set).getByRole('link').getAttribute('href')).toBe('#/regular?competencia=2026-09');
  });

  it('downloads the year as CSV (Excel pt-BR)', async () => {
    const u = userEvent.setup();
    servidor({ simples: SIMPLES });
    let blob: Blob | null = null;
    let nome = '';
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => ((blob = b), 'blob:teste')), revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      nome = this.download;
    });
    montar();
    await screen.findByRole('table', { name: 'DAS de cada mês de 2026' });
    await u.click(screen.getByRole('button', { name: 'Baixar planilha (CSV)' }));
    expect(nome).toBe('meses-padaria-exemplo-2026.csv');
    const bytes = new Uint8Array(await (blob as unknown as Blob).arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM: Excel opens it as UTF-8
    const texto = new TextDecoder().decode(bytes);
    expect(texto).toMatch(/Simples Nacional;01\/2026;Calculado;;3;10000,00;410,09;20\/02\/2026;10,09;80,00;1,00;430,59;20,50;/);
    expect(texto).toMatch(/Simples Nacional;Total de 2026;/);
  });

  it('says what went wrong and tries again', async () => {
    const u = userEvent.setup();
    const { estado } = servidor({ simples: SIMPLES, falhar: true });
    montar();
    await screen.findByText('Não foi possível abrir os meses salvos.');
    estado.falhar = false;
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('table', { name: 'DAS de cada mês de 2026' });
  });

  it('reads the saved states again when the tab comes back', async () => {
    const { pedidos } = servidor({ simples: SIMPLES });
    montar();
    await screen.findByRole('table', { name: 'DAS de cada mês de 2026' });
    const antes = pedidos.filter((p) => p.url.includes('/estado/simples')).length;
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pedidos.filter((p) => p.url.includes('/estado/simples')).length).toBe(antes + 1));
  });
});
