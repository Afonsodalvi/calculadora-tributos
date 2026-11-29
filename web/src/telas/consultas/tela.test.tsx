// The Consultas screen in jsdom with a mocked server (invented data): classification search with
// everyday words, pagination and "Copiar código"; reference rates with the município by name, a
// code that does not exist and a date without an official rate; NCM/NBS length check before the
// request; the database version in plain words.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aoAnunciar } from '../../lib/anunciar';
import { esquecerToken } from '../../lib/api';
import { InfoProvider } from '../../lib/info';
import { limparCacheReferencia } from '../../lib/referencia';
import type { ClassificacaoTributaria } from '../../lib/tipos';
import TelaConsultas from '.';

const DA = '/api/calculadora/dados-abertos';
const json = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });
const problema = (detail: string, status = 404) => json({ title: 'Não encontrado', status, detail }, status);

// 41 invented classifications: 3 pages of 20
const CLASSIFICACOES: ClassificacaoTributaria[] = [
  {
    codigo: '000001',
    descricao: 'Situações tributadas integralmente pelo IBS e CBS.',
    descricaoTratamentoTributario: 'Tributação integral',
    nomenclatura: 'NBS ou NCM',
    tipoAliquota: 'Padrão',
    percentualReducaoCbs: 0,
    percentualReducaoIbsUf: 0,
    percentualReducaoIbsMun: 0,
    tiposDfeClassificacao: [
      { tipo: 55, sigla: 'NF-e', descricao: '' },
      { tipo: 91, sigla: 'NFS-e', descricao: '' },
    ],
  },
  {
    codigo: '200003',
    descricao: 'Vendas de produtos destinados à alimentação humana (Anexo I)',
    descricaoTratamentoTributario: 'Alíquota reduzida em 100%',
    nomenclatura: 'NCM',
    tipoAliquota: 'Padrão',
    percentualReducaoCbs: 100,
    percentualReducaoIbsUf: 100,
    percentualReducaoIbsMun: 100,
    indicaCreditoPresumidoAdquirente: true,
    tiposDfeClassificacao: [{ tipo: 55, sigla: 'NF-e', descricao: '' }],
  },
  {
    codigo: '200028',
    descricao: 'Fornecimento dos serviços de educação (Anexo II)',
    descricaoTratamentoTributario: 'Alíquota reduzida em 60%',
    nomenclatura: 'NBS',
    tipoAliquota: 'Padrão',
    percentualReducaoCbs: 60,
    percentualReducaoIbsUf: 60,
    percentualReducaoIbsMun: 60,
    tiposDfeClassificacao: [{ tipo: 91, sigla: 'NFS-e', descricao: '' }],
  },
  ...Array.from({ length: 38 }, (_, i) => ({
    codigo: String(900001 + i),
    descricao: `Operação inventada número ${i + 1}`,
    descricaoTratamentoTributario: 'Tributação integral',
    nomenclatura: 'Não possui',
    tipoAliquota: 'Uniforme setorial',
  })),
];

let pedidos: string[];
let falharClassificacoes: boolean;
let anuncios: string[];
let pararAnuncios: () => void;

function responder(url: string): Response {
  const u = new URL(url, 'http://localhost');
  const p = u.pathname;
  const q = u.searchParams;
  if (p === '/api/info') return json({ versaoBase: { v: 'V0074', d: '2026-11-26 00:00:00' }, modulos: [], autenticacao: false });
  if (p === `${DA}/classificacoes-tributarias/cbs-ibs`) return falharClassificacoes ? json({ erro: 'Erro interno.' }, 500) : json(CLASSIFICACOES);
  if (p === `${DA}/ufs`)
    return json([
      { codigo: 41, sigla: 'PR', nome: 'Paraná' },
      { codigo: 35, sigla: 'SP', nome: 'São Paulo' },
      { codigo: 99, sigla: 'EX', nome: 'Exterior' },
    ]);
  if (p === `${DA}/ufs/municipios`) {
    const uf = q.get('siglaUf');
    if (uf === 'PR') return json([{ codigo: 4113700, nome: 'Londrina' }, { codigo: 4106902, nome: 'Curitiba' }]);
    if (uf === 'SP') return json([{ codigo: 3550308, nome: 'São Paulo' }]);
    return json([{ codigo: 9999999, nome: 'EXTERIOR' }]);
  }
  const ano = (q.get('data') ?? '').slice(0, 4);
  const semAliquota = () => problema(`Alíquota de referencia ou padrão não encontrada para o tributo com id 2, UF null, município null e data ${q.get('data')}`);
  if (p === `${DA}/aliquota-uniao`) return ano === '2026' ? json({ aliquotaReferencia: 0.9 }) : semAliquota();
  if (p === `${DA}/aliquota-uf`) return ano === '2026' ? json({ aliquotaReferencia: 0.1 }) : semAliquota();
  if (p === `${DA}/aliquota-municipio`) return ano === '2026' ? json({ aliquotaReferencia: 0 }) : semAliquota();
  if (p === `${DA}/ncm`) {
    if (q.get('ncm') === '10063021') return json({ capitulo: 'Cereais.', posicao: 'Arroz.', subitem: 'Polido ou brunido', tributadoPeloImpostoSeletivo: false, temAliquotaAdRem: false, temAliquotaAdValorem: false });
    if (q.get('ncm') === '22030000')
      return json({ capitulo: 'Bebidas, líquidos alcoólicos e vinagres.', subitem: 'Cervejas de malte.', tributadoPeloImpostoSeletivo: true, temAliquotaAdRem: false, temAliquotaAdValorem: true }, 200, {
        'x-warning-dados-simulados': '1',
      });
    return problema(`NCM de código ${q.get('ncm')} não encontrada para a data ${q.get('data')}`);
  }
  if (p === `${DA}/nbs`) return json({ capitulo: 'Serviços de construção de edificações', item: 'Serviços de construção de edificações residenciais', tributadoPeloImpostoSeletivo: false, temAliquotaAdValorem: false });
  return json({ erro: 'Rota não encontrada.' }, 404);
}

beforeEach(() => {
  esquecerToken();
  limparCacheReferencia();
  pedidos = [];
  falharClassificacoes = false;
  anuncios = [];
  pararAnuncios = aoAnunciar((t) => anuncios.push(t));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      pedidos.push(url);
      return responder(url);
    }),
  );
  history.replaceState(null, '', '#/consultas');
});
afterEach(() => {
  pararAnuncios();
  vi.unstubAllGlobals();
});

function montar(hash = '#/consultas') {
  history.replaceState(null, '', hash);
  const u = userEvent.setup();
  render(
    <StrictMode>
      <InfoProvider>
        <TelaConsultas />
      </InfoProvider>
    </StrictMode>,
  );
  return u;
}

const tituloClassificacoes = () => screen.findByRole('heading', { level: 2, name: /classifica(ção|ções) (vigente|encontrada)/ });

describe('Consultas: classification search', () => {
  it('lists the classifications in force today, 20 per page, and pages with the buttons', async () => {
    const u = montar();
    expect(await screen.findByText(/versão V0074, de 26\/11\/2026/)).toBeTruthy();
    expect((await tituloClassificacoes()).textContent).toMatch(/^41 classificações vigentes em \d{2}\/\d{2}\/\d{4}$/);
    const nav = screen.getByRole('navigation', { name: 'Páginas do resultado' });
    expect(within(nav).getByText(/Página 1 de 3 · 1 a 20 de 41/)).toBeTruthy();
    expect((within(nav).getByRole('button', { name: 'Página anterior' }) as HTMLButtonElement).disabled).toBe(true);
    await u.click(within(nav).getByRole('button', { name: 'Próxima página' }));
    expect(within(nav).getByText(/Página 2 de 3 · 21 a 40 de 41/)).toBeTruthy();
    expect(anuncios).toContain('Página 2 de 3.');
    await u.click(within(nav).getByRole('button', { name: 'Próxima página' }));
    expect(within(nav).getByText(/Página 3 de 3 · 41 a 41 de 41/)).toBeTruthy();
    // the button that became disabled hands the focus to the other one
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Página anterior'));
  });

  it('on paper every classification found is printed, not only the page on screen', async () => {
    montar();
    await tituloClassificacoes();
    const linhas = () => within(screen.getByRole('table')).getAllByRole('row').length - 1;
    expect(linhas()).toBe(20);
    act(() => {
      window.dispatchEvent(new Event('beforeprint'));
    });
    expect(linhas()).toBe(41);
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(linhas()).toBe(20);
  });

  it('"cesta básica" finds the food classification and says which official words it used', async () => {
    const u = montar();
    await tituloClassificacoes();
    await u.type(screen.getByRole('searchbox', { name: /Buscar por código ou palavra/ }), 'cesta básica');
    expect((await tituloClassificacoes()).textContent).toMatch(/^1 classificação encontrada para "cesta básica"/);
    expect(screen.getByText(/Também buscamos pelos termos da tabela oficial/)).toBeTruthy();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getByText('200003')).toBeTruthy();
    expect(within(tabela).getByText('100% na CBS e no IBS')).toBeTruthy();
    expect(within(tabela).getByText('para quem compra')).toBeTruthy();
    expect(within(tabela).getByText('Para mercadorias (NCM)')).toBeTruthy();
    // no new request for the same date: the list is filtered here
    await u.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(pedidos.filter((p) => p.includes('classificacoes-tributarias')).length).toBe(1);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: /cesta básica/ })));
    expect(anuncios.at(-1)).toMatch(/^1 classificação encontrada para "cesta básica"/);
  });

  it('nothing found: an empty state that clears the search', async () => {
    const u = montar();
    await tituloClassificacoes();
    await u.type(screen.getByRole('searchbox', { name: /Buscar por código ou palavra/ }), 'xyzzy');
    expect(await screen.findByText('Nenhuma classificação com "xyzzy"')).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Limpar a busca' }));
    expect((await tituloClassificacoes()).textContent).toMatch(/^41 classificações vigentes/);
  });

  it('"Copiar código" puts the code on the clipboard and says so', async () => {
    const u = montar();
    await tituloClassificacoes();
    await u.click(screen.getByRole('button', { name: 'Copiar código: o código 200028' }));
    expect(await navigator.clipboard.readText()).toBe('200028');
    expect(anuncios).toContain('O código 200028 copiado.');
    expect(screen.getByRole('button', { name: 'Copiar código: o código 200028' }).textContent).toBe('Copiado');
  });

  it('a link can open the search with a word typed (#/consultas?aba=classificacao&busca=200028)', async () => {
    montar('#/consultas?aba=classificacao&busca=200028');
    expect((await tituloClassificacoes()).textContent).toMatch(/^1 classificação encontrada para "200028"/);
  });

  it('a new word in the address while the screen is open replaces the search', async () => {
    montar('#/consultas?busca=200028');
    expect((await tituloClassificacoes()).textContent).toMatch(/^1 classificação encontrada para "200028"/);
    act(() => {
      history.replaceState(null, '', '#/consultas?busca=cesta%20b%C3%A1sica');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect((await tituloClassificacoes()).textContent).toMatch(/^1 classificação encontrada para "cesta básica"/);
    // switching tabs drops ?busca from the address but keeps what was typed
    act(() => {
      history.replaceState(null, '', '#/consultas?aba=classificacao');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect((screen.getByRole('searchbox', { name: /Buscar por código ou palavra/ }) as HTMLInputElement).value).toBe('cesta básica');
  });

  it('server error: says what happened and offers to try again', async () => {
    falharClassificacoes = true;
    const u = montar();
    expect(await screen.findByText('Não foi possível carregar as classificações.')).toBeTruthy();
    falharClassificacoes = false;
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect((await tituloClassificacoes()).textContent).toMatch(/^41 classificações vigentes/);
  });

  it('an invalid date is refused before asking the server', async () => {
    const u = montar();
    await tituloClassificacoes();
    const data = screen.getByLabelText(/Vigente em/) as HTMLInputElement;
    await u.clear(data);
    await u.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Escolha uma data válida, como 01/06/2026.')).toBeTruthy();
    expect(document.activeElement).toBe(data);
    expect(pedidos.filter((p) => p.includes('classificacoes-tributarias')).length).toBe(1);
  });
});

async function abrirAba(u: ReturnType<typeof userEvent.setup>, nome: RegExp) {
  await u.click(screen.getByRole('tab', { name: nome }));
  return screen.getByRole('tabpanel', { name: nome });
}

describe('Consultas: reference rates', () => {
  it('município by name: CBS, IBS of the state and of the município on the date', async () => {
    const u = montar();
    const painel = await abrirAba(u, /Alíquotas de referência/);
    const data = within(painel).getByLabelText(/^Data/) as HTMLInputElement;
    await u.clear(data);
    await u.type(data, '2026-06-01');
    const municipio = within(painel).getByRole('combobox', { name: /Município/ });
    await waitFor(() => expect(pedidos.some((p) => p.includes('siglaUf=SP'))).toBe(true));
    await u.type(municipio, 'londrina');
    await u.click(await within(painel).findByRole('option', { name: 'Londrina/PR' }));
    await u.click(within(painel).getByRole('button', { name: 'Consultar alíquotas' }));
    const titulo = await within(painel).findByRole('heading', { name: 'Alíquotas em 01/06/2026 · Londrina/PR' });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(pedidos).toContain(`${DA}/aliquota-uf?codigoUf=41&data=2026-06-01`);
    expect(pedidos).toContain(`${DA}/aliquota-municipio?codigoMunicipio=4113700&data=2026-06-01`);
    expect(within(painel).getByText('CBS (União)')).toBeTruthy();
    expect(within(painel).getByText('0,90%')).toBeTruthy();
    expect(within(painel).getByText('IBS estadual (PR)')).toBeTruthy();
    expect(within(painel).getByText('IBS municipal (Londrina)')).toBeTruthy();
    expect(within(painel).getByText(/Em 2026 a CBS \(0,9%\) e o IBS \(0,1%\) estão em fase de teste/)).toBeTruthy();
    expect(anuncios.at(-1)).toBe('CBS (União): 0,90%; IBS estadual (PR): 0,10%; IBS municipal (Londrina): 0,00%');
  });

  it('a code that does not exist (B11) and the abroad code are refused with a clear message', async () => {
    const u = montar();
    const painel = await abrirAba(u, /Alíquotas de referência/);
    const municipio = within(painel).getByRole('combobox', { name: /Município/ });
    await waitFor(() => expect(pedidos.some((p) => p.includes('siglaUf=SP'))).toBe(true));
    await u.type(municipio, '1234567{Enter}');
    await u.click(within(painel).getByRole('button', { name: 'Consultar alíquotas' }));
    expect(await within(painel).findByText('Não existe município com o código IBGE 1234567. Digite o nome da cidade e escolha na lista.')).toBeTruthy();
    expect(municipio.getAttribute('aria-invalid')).toBe('true');
    // the button was clicked: focus goes back to the field with the problem
    expect(document.activeElement).toBe(municipio);
    await u.clear(municipio);
    await u.type(municipio, '9999999{Enter}');
    await u.click(within(painel).getByRole('button', { name: 'Consultar alíquotas' }));
    expect(await within(painel).findByText(/O código 9999999 não é de um município: é o que as notas usam para o exterior/)).toBeTruthy();
    expect(pedidos.some((p) => p.includes('aliquota-'))).toBe(false);
  });

  it('a typed IBGE code of the list is the same as choosing the city', async () => {
    const u = montar();
    const painel = await abrirAba(u, /Alíquotas de referência/);
    await waitFor(() => expect(pedidos.some((p) => p.includes('siglaUf=SP'))).toBe(true));
    await u.type(within(painel).getByRole('combobox', { name: /Município/ }), '4106902{Enter}');
    expect((within(painel).getByRole('combobox', { name: /Município/ }) as HTMLInputElement).value).toBe('Curitiba/PR');
  });

  it('2027: a plain message instead of the raw 404 ("tributo com id 2, UF null…")', async () => {
    const u = montar();
    const painel = await abrirAba(u, /Alíquotas de referência/);
    const data = within(painel).getByLabelText(/^Data/) as HTMLInputElement;
    await u.clear(data);
    await u.type(data, '2027-06-01');
    await u.click(within(painel).getByRole('button', { name: 'Consultar alíquotas' }));
    expect(await within(painel).findByText('Sem alíquota oficial para esta data')).toBeTruthy();
    expect(within(painel).getByText(/Ainda não há alíquota de referência oficial para 2027/)).toBeTruthy();
    expect(painel.textContent).not.toMatch(/tributo com id|null/);
  });
});

describe('Consultas: NCM or NBS', () => {
  it('checks the length before asking the server', async () => {
    const u = montar();
    const painel = await abrirAba(u, /NCM ou NBS/);
    const codigo = within(painel).getByRole('textbox', { name: /Código/ });
    await u.type(codigo, '123');
    await u.click(within(painel).getByRole('button', { name: 'Consultar' }));
    expect(await within(painel).findByText('O código tem 3 dígitos. O NCM tem 8 dígitos (mercadorias) e a NBS tem 9 (serviços).')).toBeTruthy();
    expect(document.activeElement).toBe(codigo);
    expect(pedidos.some((p) => p.includes(`${DA}/ncm`) || p.includes(`${DA}/nbs`))).toBe(false);
  });

  it('NCM with dots: the official description at each level', async () => {
    const u = montar();
    const painel = await abrirAba(u, /NCM ou NBS/);
    await u.type(within(painel).getByRole('textbox', { name: /Código/ }), '1006.30.21');
    await u.click(within(painel).getByRole('button', { name: 'Consultar' }));
    expect(await within(painel).findByRole('heading', { name: /NCM 1006\.30\.21/ })).toBeTruthy();
    expect(within(painel).getByText('Arroz.')).toBeTruthy();
    expect(within(painel).getByText('Não sujeito ao Imposto Seletivo.')).toBeTruthy();
    expect(pedidos.some((p) => p.startsWith(`${DA}/ncm?ncm=10063021&data=`))).toBe(true);
  });

  it('Imposto Seletivo without a rate yet, and an NBS of 9 digits', async () => {
    const u = montar();
    const painel = await abrirAba(u, /NCM ou NBS/);
    const codigo = within(painel).getByRole('textbox', { name: /Código/ });
    await u.type(codigo, '22030000');
    await u.click(within(painel).getByRole('button', { name: 'Consultar' }));
    expect(await within(painel).findByText('Sujeito ao Imposto Seletivo')).toBeTruthy();
    expect(within(painel).getByText(/ad valorem\): ainda não fixada na tabela oficial/)).toBeTruthy();
    // focus goes to the result title (next frame)
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
    await u.clear(codigo);
    await u.type(codigo, '1.0101.11.00');
    await u.click(within(painel).getByRole('button', { name: 'Consultar' }));
    expect(await within(painel).findByRole('heading', { name: /NBS 1\.0101\.11\.00/ })).toBeTruthy();
    expect(pedidos.some((p) => p.startsWith(`${DA}/nbs?nbs=101011100&data=`))).toBe(true);
  });

  it('a code not found says what to check', async () => {
    const u = montar();
    const painel = await abrirAba(u, /NCM ou NBS/);
    await u.type(within(painel).getByRole('textbox', { name: /Código/ }), '12345678');
    await u.click(within(painel).getByRole('button', { name: 'Consultar' }));
    expect(await within(painel).findByText(/Não encontramos o NCM 1234\.56\.78 vigente em .*Confira o código na nota ou tente outra data\./)).toBeTruthy();
  });
});
