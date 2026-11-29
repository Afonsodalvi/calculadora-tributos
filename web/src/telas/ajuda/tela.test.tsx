// The Ajuda screen in jsdom: every section has its stable anchor, a link to a section or to a
// glossary entry moves the focus there, "Sobre" shows the versions from /api/info and the periods
// from /api/simples/info, and "Onde ficam meus dados" shows the folder (local use) or the defaults.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquecerToken } from '../../lib/api';
import { listaGlossario } from '../../lib/glossario';
import { InfoProvider } from '../../lib/info';
import TelaAjuda from '.';
import { alvoDaRota, hrefAjuda, idSecao, idTermo, SECOES_AJUDA, type SecaoAjuda } from '../../lib/ajuda';

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const PASTA = '/Users/exemplo/Library/Application Support/Calculadora de Tributos';

let info: Record<string, unknown>;
let falharSimples: boolean;

beforeEach(() => {
  esquecerToken();
  falharSimples = false;
  info = {
    versaoBase: { v: 'V0074', d: '2026-11-26 00:00:00' },
    modulos: [],
    autenticacao: false,
    versaoApp: '1.0.0',
    versaoNode: '22.13.0',
    calculadorasOficiais: { regimeRegular: '1.7.3', simplesNacional: '1.0.2' },
    modo: 'local',
    dadosSalvos: true,
    pastaDados: PASTA,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/info') return json(info);
      if (url === '/api/simples/info')
        return falharSimples
          ? json({ erro: 'Erro interno.' }, 500)
          : json({
              atividades: [],
              periodos: [
                { id: 'lc123-lc155-2018-2026', inicio: '2018-01', fim: '2026-12' },
                { id: 'lc214-2027-2028', inicio: '2027-01', fim: '2028-12' },
                { id: 'lc214-2033-em-diante', inicio: '2033-01', fim: null },
              ],
            });
      return json({ erro: 'Rota não encontrada.' }, 404);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function montar(hash = '#/ajuda') {
  history.replaceState(null, '', hash);
  const u = userEvent.setup();
  render(
    <StrictMode>
      <InfoProvider>
        <TelaAjuda />
      </InfoProvider>
    </StrictMode>,
  );
  return u;
}

describe('anchors', () => {
  it('hrefAjuda and alvoDaRota agree', () => {
    expect(hrefAjuda('fator-r')).toBe('#/ajuda/fator-r');
    expect(hrefAjuda('glossario', 'rbt12')).toBe('#/ajuda/glossario/rbt12');
    expect(alvoDaRota(['fator-r'])).toBe('ajuda-fator-r');
    expect(alvoDaRota(['glossario', 'rbt12'])).toBe('termo-rbt12');
    expect(alvoDaRota(['glossario'])).toBe('ajuda-glossario');
    expect(alvoDaRota(['nao-existe'])).toBeNull();
    expect(alvoDaRota([])).toBeNull();
  });

  it('every section and every glossary entry is on the page with its id and a focusable heading', async () => {
    montar();
    await screen.findByText(/V0074, de 26\/11\/2026/);
    for (const s of Object.keys(SECOES_AJUDA) as SecaoAjuda[]) {
      const el = document.getElementById(idSecao(s));
      expect(el, s).not.toBeNull();
      expect(el?.querySelector('[tabindex="-1"]'), s).not.toBeNull();
    }
    for (const v of listaGlossario()) expect(document.getElementById(idTermo(v.id)), v.id).not.toBeNull();
  });
});

describe('Ajuda', () => {
  it('primeiros passos (3), the formulas and the table of the bands in plain words', async () => {
    montar();
    const passos = document.querySelectorAll('.ajuda-passos > li');
    expect(passos).toHaveLength(3);
    expect(screen.getByText('alíquota efetiva = (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12')).toBeTruthy();
    expect(screen.getByText(/^r = folha dos 12 meses/)).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Faixas do Simples Nacional pelo RBT12' })).toBeTruthy();
    await screen.findByText(/V0074/);
  });

  it('"#/ajuda/fator-r" moves the focus to that section', async () => {
    montar('#/ajuda/fator-r');
    const titulo = await screen.findByRole('heading', { name: '5. O Fator "r" (Anexo III ou V)' });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(document.getElementById('ajuda-fator-r')?.classList.contains('ajuda-alvo')).toBe(true);
  });

  it('"#/ajuda/glossario/rbt12" moves the focus to the RBT12 entry; changing the hash moves it again', async () => {
    montar('#/ajuda/glossario/rbt12');
    const item = document.getElementById('termo-rbt12') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(item.querySelector('dt')));
    act(() => {
      history.replaceState(null, '', '#/ajuda/como-atualizar');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Como atualizar' })));
    expect(item.classList.contains('ajuda-alvo')).toBe(false);
    // the "Ajuda" link of the menu (#/ajuda) goes back to the top
    act(() => {
      history.replaceState(null, '', '#/ajuda');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Ajuda' })));
  });

  it('"Sobre": versions from /api/info, the periods of the Simples tables, license and how to update', async () => {
    montar();
    const sobre = document.getElementById('ajuda-sobre') as HTMLElement;
    expect(await within(sobre).findByText('V0074, de 26/11/2026')).toBeTruthy();
    expect(within(sobre).getByText('1.7.3')).toBeTruthy();
    expect(within(sobre).getByText('1.0.2')).toBeTruthy();
    expect(within(sobre).getByText('22.13.0')).toBeTruthy();
    expect(await within(sobre).findByText(/De janeiro de 2018 a dezembro de 2026/)).toBeTruthy();
    expect(within(sobre).getByText(/De janeiro de 2033 em diante/)).toBeTruthy();
    expect(sobre.textContent).toMatch(/tabelas da LC 214\/2025: a CBS no lugar do PIS e da Cofins/);
    expect(sobre.textContent).toMatch(/git pull.*npm ci/);
    expect(sobre.textContent).toMatch(/licença MIT/);
    expect(within(sobre).getByRole('link', { name: 'calculadora-rtc-gerador-danfse' }).getAttribute('href')).toBe('https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse');
  });

  it('the periods failing to load does not break the page', async () => {
    falharSimples = true;
    montar();
    expect(await screen.findByText(/Não foi possível ler os períodos das tabelas agora/)).toBeTruthy();
  });

  it('"Onde ficam meus dados": the folder of this computer, with "Copiar caminho"', async () => {
    const u = montar();
    const secao = document.getElementById('ajuda-onde-ficam-meus-dados') as HTMLElement;
    expect(await within(secao).findByText(PASTA)).toBeTruthy();
    await u.click(within(secao).getByRole('button', { name: /Copiar caminho/ }));
    expect(await navigator.clipboard.readText()).toBe(PASTA);
  });

  it('without the folder (published server) it does not show the defaults of this computer', async () => {
    info = { ...info, pastaDados: null, modo: 'servidor', autenticacao: true };
    montar();
    const secao = document.getElementById('ajuda-onde-ficam-meus-dados') as HTMLElement;
    expect(await within(secao).findByText(/roda em outro computador/)).toBeTruthy();
    expect(within(secao).queryByText('Windows')).toBeNull();
  });

  // native <details>: Enter/Space on the summary is checked in the browser (jsdom only toggles on click)
  it('common problems are collapsed answers', async () => {
    const u = montar();
    const resumo = screen.getByText('O PDF da nota não foi lido');
    const detalhes = resumo.closest('details') as HTMLDetailsElement;
    expect(detalhes.open).toBe(false);
    await u.click(resumo);
    await waitFor(() => expect(detalhes.open).toBe(true));
    await screen.findByText(/V0074/);
  });
});
