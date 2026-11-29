import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listaGlossario } from '../lib/glossario';
import { Abas, CampoValor, Combobox, Dialogo, GuiaDoMes, Tabela, Termo, ZonaDeArquivos } from './index';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CampoValor', () => {
  function Teste({ inicial = '' }: { inicial?: string }) {
    const [v, setV] = useState(inicial);
    return (
      <>
        <CampoValor rotulo="Faturamento" valor={v} aoMudar={setV} />
        <output data-testid="valor">{v}</output>
      </>
    );
  }
  it('typing pt-BR gives the exact decimal text; formatted on blur', async () => {
    const u = userEvent.setup();
    render(<Teste />);
    const campo = screen.getByLabelText('Faturamento');
    await u.type(campo, '10.000,5');
    expect(screen.getByTestId('valor').textContent).toBe('10000.50');
    await u.tab();
    expect((campo as HTMLInputElement).value).toBe('10.000,50');
  });
  it('invalid text is reported on blur and reaches the screen as empty', async () => {
    const u = userEvent.setup();
    render(<Teste inicial="5.00" />);
    const campo = screen.getByLabelText('Faturamento');
    expect((campo as HTMLInputElement).value).toBe('5,00');
    await u.clear(campo);
    await u.type(campo, '12abc');
    await u.tab();
    expect(screen.getByText('Digite um valor como 10.000,00')).toBeTruthy();
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.getAttribute('aria-describedby')).toContain('erro');
    expect(screen.getByTestId('valor').textContent).toBe('');
  });
});

describe('Tabela', () => {
  const linhas = Array.from({ length: 1000 }, (_, i) => ({ id: `n${i}`, numero: String(i + 1), valor: String((i * 37) % 500) }));
  const colunas = [
    { id: 'numero', titulo: 'Nota', celula: (l: (typeof linhas)[0]) => `nº ${l.numero}`, ordenar: (l: (typeof linhas)[0]) => Number(l.numero), principal: true },
    { id: 'valor', titulo: 'Valor', alinhar: 'fim' as const, celula: (l: (typeof linhas)[0]) => l.valor, ordenar: (l: (typeof linhas)[0]) => Number(l.valor) },
  ];
  it('sorts by header (aria-sort) and windows above 300 rows', async () => {
    const u = userEvent.setup();
    render(<Tabela legenda="Notas" linhas={linhas} chave={(l) => l.id} colunas={colunas} />);
    const tabela = screen.getByRole('table', { name: 'Notas' });
    const renderizadas = within(tabela).getAllByRole('row').length;
    expect(renderizadas).toBeLessThan(200);
    expect(tabela.getAttribute('aria-rowcount')).toBe('1001');
    const cabecalho = screen.getByRole('columnheader', { name: /Nota/ });
    expect(cabecalho.getAttribute('aria-sort')).toBe('none');
    await u.click(within(cabecalho).getByRole('button'));
    expect(cabecalho.getAttribute('aria-sort')).toBe('ascending');
    await u.click(within(cabecalho).getByRole('button'));
    expect(cabecalho.getAttribute('aria-sort')).toBe('descending');
    expect(within(tabela).getAllByRole('row')[1]?.textContent).toContain('nº 1000');
  });
  it('small tables render every row with card labels; empty → the invitation', () => {
    const { rerender } = render(<Tabela legenda="Poucas" linhas={linhas.slice(0, 3)} chave={(l) => l.id} colunas={colunas} />);
    const celulas = screen.getAllByRole('cell');
    expect(celulas.length).toBe(6);
    expect(celulas[1]?.getAttribute('data-rotulo')).toBe('Valor');
    expect(celulas[0]?.getAttribute('data-rotulo')).toBeNull();
    rerender(<Tabela legenda="Poucas" linhas={[]} chave={(l) => l.id} colunas={colunas} vazio={<p>Nenhuma nota ainda</p>} />);
    expect(screen.getByText('Nenhuma nota ainda')).toBeTruthy();
  });
});

describe('Combobox', () => {
  const opcoes = ['São Paulo/SP', 'São José dos Campos/SP', 'Londrina/PR', 'Porto Alegre/RS'].map((r, i) => ({ valor: String(i), rotulo: r }));
  function Teste() {
    const [v, setV] = useState<string | null>(null);
    return (
      <>
        <Combobox rotulo="Município" opcoes={opcoes} valor={v} aoMudar={setV} aceitarTexto={(t) => (/^\d{7}$/.test(t) ? t : null)} />
        <output data-testid="v">{v ?? ''}</output>
      </>
    );
  }
  it('filters ignoring accents, chooses with the keyboard, accepts typed codes', async () => {
    const u = userEvent.setup();
    render(<Teste />);
    const campo = screen.getByRole('combobox', { name: 'Município' });
    await u.type(campo, 'sao jose');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['São José dos Campos/SP']);
    await u.keyboard('{Enter}');
    expect(screen.getByTestId('v').textContent).toBe('1');
    expect((campo as HTMLInputElement).value).toBe('São José dos Campos/SP');
    expect(campo.getAttribute('aria-expanded')).toBe('false');
    await u.clear(campo);
    await u.type(campo, '4113700');
    await u.tab();
    expect(screen.getByTestId('v').textContent).toBe('4113700');
  });
  it('Esc closes the list and restores the text', async () => {
    const u = userEvent.setup();
    render(<Teste />);
    const campo = screen.getByRole('combobox');
    await u.type(campo, 'lon');
    expect(campo.getAttribute('aria-expanded')).toBe('true');
    await u.keyboard('{Escape}');
    expect(campo.getAttribute('aria-expanded')).toBe('false');
    await u.keyboard('{Escape}');
    expect((campo as HTMLInputElement).value).toBe('');
  });
});

describe('Abas', () => {
  it('arrow keys move between tabs (roving tabindex)', async () => {
    const u = userEvent.setup();
    function Teste() {
      const [a, setA] = useState('um');
      return <Abas rotulo="Teste" ativa={a} aoMudar={setA} abas={[{ id: 'um', rotulo: 'Um', conteudo: 'Painel um' }, { id: 'dois', rotulo: 'Dois', conteudo: 'Painel dois' }]} />;
    }
    render(<Teste />);
    const [um, dois] = screen.getAllByRole('tab');
    expect(um?.tabIndex).toBe(0);
    expect(dois?.tabIndex).toBe(-1);
    um?.focus();
    await u.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(dois);
    expect(screen.getByRole('tabpanel').textContent).toBe('Painel dois');
  });
});

describe('Dialogo and Termo', () => {
  it('the dialog focuses its first field and Esc calls aoFechar', async () => {
    const fechar = vi.fn();
    render(
      <Dialogo aberto aoFechar={fechar} titulo="Nova empresa">
        <input aria-label="Nome" />
      </Dialogo>,
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Nome'));
    const d = screen.getByRole('dialog', { name: 'Nova empresa' });
    fireEvent(d, new Event('cancel', { cancelable: true }));
    expect(fechar).toHaveBeenCalledTimes(1);
  });
  it('the term opens its definition and closes with Esc', async () => {
    const u = userEvent.setup();
    render(
      <p>
        Informe o <Termo id="rbt12" />.
      </p>,
    );
    const botao = screen.getByRole('button', { name: 'O que é RBT12?' });
    await u.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('note').textContent).toMatch(/Receita bruta dos 12 meses anteriores/);
    await u.keyboard('{Escape}');
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(botao);
  });
  it('the term links to its entry in the Ajuda glossary', async () => {
    const u = userEvent.setup();
    render(<Termo id="sublimite" />);
    await u.click(screen.getByRole('button', { name: /^O que é/ }));
    const link = screen.getByRole('link', { name: /^Ver na Ajuda/ });
    expect(link.getAttribute('href')).toBe('#/ajuda/glossario/sublimite');
    await u.click(link);
    expect(screen.getByRole('button', { name: /^O que é/ }).getAttribute('aria-expanded')).toBe('false');
  });
  it('glossary amounts keep "R$" with the number (non-breaking space)', () => {
    for (const v of listaGlossario()) {
      for (const texto of [v.termo, v.definicao, v.onde ?? '']) expect(texto, v.id).not.toMatch(/R\$[ \t]/);
    }
  });
});

describe('GuiaDoMes', () => {
  it('amount, due date, and a legend table in fixed tribute order (zeros left out)', () => {
    render(
      <GuiaDoMes
        titulo="DAS do Simples Nacional"
        competencia="2027-02"
        vencimento={{ data: '2027-03-22', ajustado: true, original: '2027-03-20' }}
        valor="410.09"
        divisao={[
          { chave: 'ISS', rotulo: 'ISS', valor: '100.00' },
          { chave: 'IRPJ', rotulo: 'IRPJ', valor: '10.09' },
          { chave: 'IPI', rotulo: 'IPI', valor: '0.00' },
          { chave: 'CPP', rotulo: 'INSS patronal (CPP)', valor: '300.00' },
        ]}
      />,
    );
    expect(screen.getByRole('heading', { name: /DAS do Simples Nacional, fevereiro de 2027/ })).toBeTruthy();
    expect(screen.getByText(/^R\$\s410,09$/)).toBeTruthy();
    expect(screen.getByText('22/03/2027')).toBeTruthy();
    expect(screen.getByText('dia 20/03 não é dia útil')).toBeTruthy();
    const legenda = screen.getByRole('table', { name: 'Divisão por tributo' });
    const linhas = within(legenda).getAllByRole('row').slice(1);
    expect(linhas.map((l) => l.textContent)).toEqual(['IRPJR$ 10,092,5%', 'INSS patronal (CPP)R$ 300,0073,2%', 'ISSR$ 100,0024,4%']);
  });
});

describe('ZonaDeArquivos', () => {
  it('sends the chosen files one by one, lists failures with "Tentar de novo"', async () => {
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init: RequestInit) => {
        n++;
        const nome = decodeURIComponent((init.headers as Record<string, string>)['x-filename'] ?? '');
        if (nome === 'ruim.pdf' && n < 3) return new Response(JSON.stringify({ erro: 'O PDF não parece ser um DANFSe (Documento Auxiliar da NFS-e).' }), { status: 422 });
        return new Response(JSON.stringify({ nota: { id: nome } }), { status: 200 });
      }),
    );
    const lidas: string[] = [];
    const { container } = render(<ZonaDeArquivos aoLer={(notas) => { lidas.push(...notas.map((x) => x.id)); return { lidas: notas.length }; }} />);
    const entrada = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [new File(['<a/>'], 'boa.xml'), new File(['%PDF'], 'ruim.pdf')] } });
    });
    await screen.findAllByText(/1 nota lida\./);
    expect(lidas).toEqual(['boa.xml']);
    expect(screen.getByText('ruim.pdf')).toBeTruthy();
    expect(screen.getByText(/não parece ser um DANFSe/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo: ruim.pdf' }));
    });
    await waitFor(() => expect(lidas).toEqual(['boa.xml', 'ruim.pdf']));
    expect(lidas).toEqual(['boa.xml', 'ruim.pdf']);
    expect(screen.queryByText(/não parece ser um DANFSe/)).toBeNull();
  });
  it('under <StrictMode> (as in main.tsx) the chosen file is really sent', async () => {
    const chamadas: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (u: string, init: RequestInit) => {
        chamadas.push(`${init.method ?? 'GET'} ${u}`);
        const nome = decodeURIComponent((init.headers as Record<string, string>)['x-filename'] ?? '');
        return new Response(JSON.stringify({ nota: { id: nome } }), { status: 200 });
      }),
    );
    const lidas: string[] = [];
    const { container } = render(
      <StrictMode>
        <ZonaDeArquivos aoLer={(notas) => { lidas.push(...notas.map((x) => x.id)); return { lidas: notas.length }; }} />
      </StrictMode>,
    );
    const entrada = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [new File(['<a/>'], 'nfse-exemplo.xml')] } });
    });
    await screen.findAllByText(/1 nota lida\./);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toMatch(/^POST .*\/api\/notas/);
    expect(lidas).toEqual(['nfse-exemplo.xml']);
  });
});

describe('AvisoTamanhoSalvo (saved work near the 16 MB limit)', () => {
  it('only between 12 MB and 16 MB, with the size and what to do', async () => {
    const { AvisoTamanhoSalvo } = await import('./AvisoTamanhoSalvo');
    const { container, rerender } = render(<AvisoTamanhoSalvo bytes={1024} />);
    expect(container.textContent).toBe('');
    rerender(<AvisoTamanhoSalvo bytes={13 * 1024 * 1024} />);
    expect(container.textContent).toMatch(/13,0 MB de 16,0 MB/);
    expect(container.textContent).toMatch(/remova as notas de meses já fechados/);
  });
});

describe('Combobox inside a dialog', () => {
  it('the open list is placed fixed on the screen (the dialog does not cut it), above the field when there is no room below', async () => {
    const { Combobox } = await import('./Combobox');
    const u = userEvent.setup();
    const espiao = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: 600, bottom: 640, left: 20, right: 320, width: 300, height: 40, x: 20, y: 600, toJSON: () => ({}) } as DOMRect;
    });
    const altura = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });
    try {
      render(
        <dialog open>
          <Combobox rotulo="Classificação" opcoes={[{ valor: '200028', rotulo: '200028' }, { valor: '000001', rotulo: '000001' }]} valor={null} aoMudar={() => {}} />
        </dialog>,
      );
      await u.click(screen.getByRole('combobox', { name: 'Classificação' }));
      const lista = screen.getByRole('listbox');
      expect(lista.style.position).toBe('fixed');
      expect(lista.style.bottom).toBe('102px'); // 700 − 600 + 2: opens upward
      expect(Number.parseFloat(lista.style.maxHeight)).toBeLessThanOrEqual(592);
    } finally {
      espiao.mockRestore();
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: altura });
    }
  });
});
