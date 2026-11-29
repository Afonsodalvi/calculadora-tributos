import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aoAnunciar } from '../../lib/anunciar';
import { esquecerToken } from '../../lib/api';
import { EmpresasProvider } from '../../lib/empresas';
import type { EventoCancelamento, NotaLida } from '../../lib/tipos';
import TelaSimples from '.';
import { CNPJ_OUTRA, EMPRESA, INFO, nfse, responderCalculo } from './dadosDeTeste';
import type { EstadoSimples } from './estado';

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const semNbsp = (t: string | null | undefined): string => (t ?? '').replace(/ /g, ' ');

interface Servidor {
  salvos: EstadoSimples[];
  calculos: { notas: Record<string, unknown>[]; empresa: Record<string, unknown>; simularReforma: boolean }[];
}

/** Local server stand-in: companies, saved state, /api/simples/*, /api/notas (one file per call). */
function servidor({ salvo = null as EstadoSimples | null, arquivos = {} as Record<string, NotaLida | EventoCancelamento> } = {}): Servidor {
  const s: Servidor = { salvos: [], calculos: [] };
  let versao = salvo ? 1 : 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = init.method ?? 'GET';
      if (url === '/api/dados') return json({ pasta: '/tmp/dados-teste', arquivo: '/tmp/dados-teste/dados.db', empresas: [EMPRESA] });
      if (url === `/api/dados/empresas/${EMPRESA.id}/estado/simples`) {
        if (metodo === 'PUT') {
          const corpo = JSON.parse(String(init.body)) as { dados: EstadoSimples };
          s.salvos.push(corpo.dados);
          versao++;
          return json({ versao, atualizadoEm: new Date().toISOString() });
        }
        return salvo ? json({ versao, dados: salvo, atualizadoEm: '2026-11-27T10:00:00.000Z' }) : json({ erro: 'Nada salvo ainda.' }, 404);
      }
      if (url === '/api/simples/info') return json(INFO);
      if (url === '/api/notas') {
        const nome = decodeURIComponent((init.headers as Record<string, string>)['x-filename'] ?? '');
        const x = arquivos[nome];
        if (!x) return json({ erro: 'O arquivo não parece ser uma nota fiscal.' }, 422);
        return json('tipo' in x && x.tipo === 'cancelamento' ? { evento: x } : { nota: x });
      }
      if (url === '/api/simples/calcular') {
        const pedido = JSON.parse(String(init.body));
        s.calculos.push(pedido);
        return json(responderCalculo(pedido));
      }
      return json({ erro: 'não encontrado' }, 404);
    }),
  );
  return s;
}

const montar = () =>
  render(
    <EmpresasProvider>
      <TelaSimples />
    </EmpresasProvider>,
  );

const anuncios: string[] = [];
let pararDeOuvir = () => {};
beforeEach(() => {
  esquecerToken();
  location.hash = '#/simples';
  anuncios.length = 0;
  pararDeOuvir = (() => {
    const f = aoAnunciar((t) => anuncios.push(t));
    return () => void f();
  })();
});
afterEach(() => {
  pararDeOuvir();
  vi.unstubAllGlobals();
  location.hash = '';
});

async function enviar(container: HTMLElement, nomes: string[]) {
  const entrada = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(entrada, { target: { files: nomes.map((n) => new File(['<x/>'], n, { type: 'text/xml' })) } });
  });
}

describe('Tela Simples Nacional', () => {
  it('typed value → pending RBT12 at the top (goes to the field) → calculate → guide, focus and announcement → outdated after a change', async () => {
    const s = servidor();
    const u = userEvent.setup();
    montar();
    expect(await screen.findByRole('heading', { level: 1, name: 'Simples Nacional' })).toBeTruthy();
    await screen.findByText('Arraste aqui os PDFs ou XMLs das notas');

    // typed value for february 2027
    await u.click(screen.getByText('Prefiro digitar os valores'));
    const mes = screen.getByLabelText('Mês');
    fireEvent.change(mes, { target: { value: '2027-02' } });
    await u.type(screen.getByLabelText('Valor total no mês'), '12.000,00');
    await u.selectOptions(screen.getByLabelText('O que foi vendido ou prestado'), 'servicos-iii');
    await u.click(screen.getByRole('button', { name: 'Adicionar valor' }));
    expect(anuncios.some((a) => /R\$\s12\.000,00 de fev\/2027 adicionado/.test(a))).toBe(true);

    // the table shows it; the top says what must be solved
    const grupo = await screen.findByRole('region', { name: 'Notas de fevereiro de 2027' });
    expect(within(grupo).getByText('Valor digitado')).toBeTruthy();
    const resumo = screen.getByText('1 coisa para resolver antes de calcular').closest('.aviso') as HTMLElement;
    const ir = within(resumo).getByRole('button', { name: /Informe o faturamento dos 12 meses anteriores \(RBT12\) de fevereiro de 2027/ });
    await u.click(ir);
    const rbt12 = screen.getByLabelText(/Faturamento de jan\/2026 a dez\/2026 \(RBT12\)/);
    await waitFor(() => expect(document.activeElement).toBe(rbt12));
    await u.type(rbt12, '150.000,00');
    await waitFor(() => expect(screen.queryByText(/coisas? para resolver antes de calcular/)).toBeNull());

    // calculate
    await u.click(screen.getByRole('button', { name: 'Calcular DAS' }));
    await screen.findByRole('heading', { name: /DAS do Simples Nacional/ });
    expect(s.calculos).toHaveLength(1);
    expect(s.calculos[0]?.empresa).toEqual({ '2027-02': { rbt12: '150000.00', folha12: '' } });
    expect(s.calculos[0]?.notas[0]).toMatchObject({ id: 'manual-1', tipo: 'manual', competencia: '2027-02', valor: '12000.00', atividade: 'servicos-iii', incluirMesmoAssim: true, ignorar: null });
    await waitFor(() => expect(document.activeElement?.id).toBe('simples-resultado-titulo'));
    expect(anuncios.map(semNbsp)).toContain('DAS de fevereiro de 2027: R$ 720,00.');
    const guia = screen.getByRole('region', { name: /DAS do Simples Nacional, fevereiro de 2027/ });
    expect(semNbsp(guia.textContent)).toMatch(/R\$ 720,00/);
    expect(guia.textContent).toMatch(/22\/03\/2027/); // 20/03/2027 is a Saturday
    expect(screen.getByText('Por que o vencimento não é dia 20')).toBeTruthy();
    expect(screen.getByText('Como chegamos nesse valor')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /da Reforma Tributária/ })).toBeTruthy();
    expect(screen.queryByText(/Desatualizado/)).toBeNull();

    // any input change → outdated
    await u.clear(rbt12);
    await u.type(rbt12, '160.000,00');
    expect((await screen.findAllByText('Desatualizado: os dados mudaram depois do cálculo')).length).toBeGreaterThan(0);

    // saved: the invoice, the company data, the slim result and the history for the Meses screen
    await waitFor(() => expect(s.salvos.at(-1)?.empresa['2027-02']?.rbt12).toBe('160000.00'), { timeout: 3000 });
    const ultimo = s.salvos.at(-1) as EstadoSimples;
    expect(ultimo.notas).toHaveLength(1);
    expect(ultimo.resultado?.versaoBase).toBeNull(); // no /api/info in this test
    expect(ultimo.resultado?.enxuto).toBe(true);
    expect(ultimo.historico?.meses).toEqual([expect.objectContaining({ competencia: '2027-02', situacao: 'desatualizado', total: '720.00' })]);
  });

  it('files: another CNPJ out with "Incluir mesmo assim", cancellation event, and the decision sent to the server', async () => {
    const nossa = nfse({ numero: '114', mes: '2027-02', valor: '12000.00', retido: true });
    const cancelada = nfse({ numero: '200', mes: '2027-02', valor: '1500.00' });
    const outra = nfse({ numero: '900', mes: '2027-02', valor: '700.00', doc: CNPJ_OUTRA, nome: 'OUTRA EMPRESA DE TESTE LTDA' });
    const semValor = nfse({ numero: '301', mes: '2027-02', valor: null });
    const s = servidor({
      salvo: { versao: 1, notas: [], canceladas: [], empresa: { '2027-02': { rbt12: '150000.00', folha12: '' } }, simularReforma: true, seqDigitadas: 0, resultado: null },
      arquivos: {
        'nfse-114.xml': nossa,
        'nfse-200.xml': cancelada,
        'nfse-900.xml': outra,
        'nfse-301.xml': semValor,
        'canc-200.xml': { tipo: 'cancelamento', chave: cancelada.chave as string, descricao: 'Cancelamento de NFS-e' },
        'foto.xml': undefined as unknown as NotaLida,
      },
    });
    const u = userEvent.setup();
    const { container } = montar();
    await screen.findByText('Arraste aqui os PDFs ou XMLs das notas');
    await enviar(container, ['nfse-114.xml', 'nfse-200.xml', 'nfse-900.xml', 'nfse-301.xml', 'canc-200.xml']);
    await screen.findAllByText(/4 notas lidas\. 1 evento de cancelamento lido\. 1 nota carregada marcada como cancelada\./);

    const grupo = screen.getByRole('region', { name: 'Notas de fevereiro de 2027' });
    expect(within(grupo).getByText('Fora do cálculo: cancelada (evento de cancelamento enviado)')).toBeTruthy();
    expect(within(grupo).getByText(`Fora do cálculo: emitida por outro CNPJ/CPF (${CNPJ_OUTRA}), não é receita da empresa`)).toBeTruthy();
    // what needs action vs information
    expect(screen.getByText('1 coisa para resolver antes de calcular')).toBeTruthy();
    expect(screen.getByText('2 notas ficam fora do cálculo (1 cancelada, 1 de outro CNPJ/CPF).')).toBeTruthy();

    // the value the file lacked, typed in the row
    await u.type(screen.getByLabelText('Valor da NFS-e nº 301 de EXEMPLO SERVICOS LTDA'), '250,00');
    await waitFor(() => expect(screen.queryByText(/para resolver antes de calcular/)).toBeNull());

    // "Incluir mesmo assim" keeps the focus on the same button, now "Tirar do cálculo"
    await u.click(screen.getByRole('button', { name: 'Incluir mesmo assim: NFS-e nº 900 de OUTRA EMPRESA DE TESTE LTDA' }));
    const tirar = await screen.findByRole('button', { name: 'Tirar do cálculo: NFS-e nº 900 de OUTRA EMPRESA DE TESTE LTDA' });
    await waitFor(() => expect(document.activeElement).toBe(tirar));
    expect(screen.getByText('Incluída mesmo sendo de outro CNPJ/CPF.')).toBeTruthy();
    // and the person can take one of the company's invoices out
    await u.click(screen.getByRole('button', { name: 'Tirar do cálculo: NFS-e nº 301 de EXEMPLO SERVICOS LTDA' }));
    expect(await screen.findByText('Fora do cálculo: tirada do cálculo por você')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Incluir de novo: NFS-e nº 301 de EXEMPLO SERVICOS LTDA' })).toBeTruthy();

    await u.click(screen.getByRole('button', { name: 'Calcular DAS' }));
    await screen.findByRole('heading', { name: /DAS do Simples Nacional/ });
    const enviadas = s.calculos[0]?.notas ?? [];
    const porNumero = (n: string) => enviadas.find((x) => x.numero === n);
    expect(porNumero('114')).toMatchObject({ ignorar: null, incluirMesmoAssim: true });
    expect(porNumero('900')).toMatchObject({ ignorar: null, incluirMesmoAssim: true });
    expect(porNumero('200')).toMatchObject({ ignorar: 'cancelada (evento de cancelamento enviado)', incluirMesmoAssim: false });
    expect(porNumero('301')).toMatchObject({ ignorar: 'tirada do cálculo por você', valor: '250.00' });
    // the server's exclusions are listed with the issuer's name
    expect(screen.getByText('NFS-e nº 200 de EXEMPLO SERVICOS LTDA fora do cálculo: cancelada (evento de cancelamento enviado)')).toBeTruthy();
    expect(semNbsp(screen.getByRole('region', { name: /DAS do Simples Nacional, fevereiro de 2027/ }).textContent)).toMatch(/R\$ 506,73/); // (12000 + 700) × 3,99%
  });

  it('filters: only pending, only out, search; the table stays usable while filtered', async () => {
    servidor({
      salvo: {
        versao: 1,
        notas: [nfse({ numero: '1', mes: '2027-01', tomador: 'Padaria Sol' }), nfse({ numero: '2', mes: '2027-02', atividade: null }), nfse({ numero: '3', mes: '2027-02', doc: CNPJ_OUTRA })] as EstadoSimples['notas'],
        canceladas: [],
        empresa: {},
        simularReforma: true,
        seqDigitadas: 0,
        resultado: null,
      },
    });
    const u = userEvent.setup();
    montar();
    await screen.findByRole('region', { name: 'Notas de janeiro de 2027' });
    await u.click(screen.getByLabelText(/Só as que precisam de ação \(1\)/));
    expect(screen.queryByRole('region', { name: 'Notas de janeiro de 2027' })).toBeNull();
    expect(screen.getByText('Mostrando 1 nota de 3.')).toBeTruthy();
    // choosing the activity solves it; the row stays until the filter changes
    await u.selectOptions(screen.getByLabelText('Tipo de atividade da NFS-e nº 2 de EXEMPLO SERVICOS LTDA'), 'comercio');
    expect(screen.getByLabelText('Tipo de atividade da NFS-e nº 2 de EXEMPLO SERVICOS LTDA')).toBeTruthy();
    await u.click(screen.getByLabelText(/Só as fora do cálculo \(1\)/));
    expect(screen.getByText('Mostrando 1 nota de 3.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Incluir mesmo assim: NFS-e nº 3/ })).toBeTruthy();
    await u.click(screen.getByLabelText('Todas'));
    await u.type(screen.getByLabelText('Buscar por número ou cliente'), 'padaria');
    expect(screen.getByText('Mostrando 1 nota de 3.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Notas de janeiro de 2027' })).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByText('3 notas.')).toBeTruthy();
  });

  it('suggests the RBT12 from the 12 months of invoices on the screen, with its origin', async () => {
    const notas = Array.from({ length: 12 }, (_, i) => nfse({ numero: String(101 + i), mes: `2026-${String(i + 1).padStart(2, '0')}`, valor: '10000.00' }));
    notas.push(nfse({ numero: '113', mes: '2027-02', valor: '12000.00' }));
    servidor({ salvo: { versao: 1, notas: notas as EstadoSimples['notas'], canceladas: [], empresa: {}, simularReforma: true, seqDigitadas: 0, resultado: null } });
    const u = userEvent.setup();
    montar();
    const bloco = await screen.findByRole('region', { name: 'Dados da empresa de fevereiro de 2027' });
    expect(semNbsp(bloco.textContent)).toMatch(/Pelas notas desta tela: R\$ 120\.000,00 \(soma das notas de jan\/2026 a dez\/2026\)/);
    await u.click(within(bloco).getByRole('button', { name: 'Usar R$ 120.000,00 como RBT12 de fevereiro de 2027'.replace(' 120', ' 120') }));
    expect((within(bloco).getByLabelText(/RBT12/) as HTMLInputElement).value).toBe('120.000,00');
    expect(semNbsp(bloco.textContent)).toMatch(/Confere com a soma das notas de jan\/2026 a dez\/2026/);
    expect(anuncios.some((a) => /RBT12 de fevereiro de 2027/.test(a))).toBe(true);
  });

  it('#/simples?competencia= of a month without invoices offers to type its value', async () => {
    servidor();
    location.hash = '#/simples?competencia=2026-08';
    const u = userEvent.setup();
    montar();
    const botao = await screen.findByRole('button', { name: 'Digitar o valor de ago/2026' });
    expect(screen.getByText('Ainda não há notas de agosto de 2026')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(botao));
    await u.click(botao);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Valor total no mês')));
    expect((screen.getByLabelText('Mês') as HTMLInputElement).value).toBe('2026-08');
  });

  it('says so when the saved work cannot be opened, without overwriting it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/dados') return json({ pasta: '/tmp', arquivo: '/tmp/dados.db', empresas: [EMPRESA] });
        if (url === '/api/simples/info') return json(INFO);
        return json({ erro: 'Erro interno.' }, 500);
      }),
    );
    montar();
    expect(await screen.findByText('Não foi possível abrir o trabalho salvo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});
