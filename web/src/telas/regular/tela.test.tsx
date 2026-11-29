// The Regime regular screen end to end in jsdom, with a stand-in for the local server (fetch):
// invoices in (POST /api/notas, one file per call) → /preparar → review (exclusions by the
// registered CNPJ, pending items that take you to the field, município and 2027 rates) → /calcular in
// batches → month guides, focus and announcement → REG-xxx error next to its field (item dialog) →
// stale result → XML, CSV and saved state with the month history. Public-fixture shapes only.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { unzipSync } from 'fflate';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aoAnunciar } from '../../lib/anunciar';
import { esquecerToken } from '../../lib/api';
import { EmpresasProvider } from '../../lib/empresas';
import { limparCacheReferencia } from '../../lib/referencia';
import { hrefDe } from '../../lib/rota';
import type { EventoCancelamento, NotaLida, OperacaoRegular } from '../../lib/tipos';
import TelaRegular from '.';
import { CHAVE_123, CHAVE_228, CHAVE_42, CHAVE_NFCE, CLASSIFICACOES, calculadoraFalsa, EMPRESA, MUNICIPIOS, NOTAS, PREPARADAS, UFS, XML_IBSCBS } from './amostras';
import type { EstadoRegular } from './estado';

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const semNbsp = (t: string | null | undefined): string => (t ?? '').replace(/ /g, ' ');
const ESTADO = `/api/dados/empresas/${EMPRESA.id}/estado/regular`;

interface Servidor {
  salvos: EstadoRegular[];
  preparos: NotaLida[][];
  calculos: { operacoes: Record<string, unknown>[]; aliquotas: unknown }[];
  xmls: { url: string; corpo: unknown }[];
  /** answer of the next /calcular calls (default: the stand-in calculator) */
  responderCalculo?: (corpo: never) => Response;
}

function servidor({ salvo = null as EstadoRegular | null, arquivos = {} as Record<string, NotaLida | EventoCancelamento> } = {}): Servidor {
  const s: Servidor = { salvos: [], preparos: [], calculos: [], xmls: [] };
  let versao = salvo ? 1 : 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = init.method ?? 'GET';
      if (url === '/api/dados') return json({ pasta: '/tmp/dados-teste', arquivo: '/tmp/dados-teste/dados.db', empresas: [EMPRESA] });
      if (url === ESTADO) {
        if (metodo === 'PUT') {
          s.salvos.push((JSON.parse(String(init.body)) as { dados: EstadoRegular }).dados);
          versao++;
          return json({ versao, atualizadoEm: new Date().toISOString() });
        }
        return salvo ? json({ versao, dados: salvo, atualizadoEm: '2026-11-27T10:00:00.000Z' }) : json({ erro: 'Nada salvo ainda.' }, 404);
      }
      if (url === '/api/notas') {
        const nome = decodeURIComponent((init.headers as Record<string, string>)['x-filename'] ?? '');
        const x = arquivos[nome] ?? NOTAS[nome];
        if (!x) return json({ erro: 'O arquivo não parece ser uma nota fiscal.' }, 422);
        return json('tipo' in x && x.tipo === 'cancelamento' ? { evento: x } : { nota: x });
      }
      if (url === '/api/regime-regular/preparar') {
        const { notas } = JSON.parse(String(init.body)) as { notas: NotaLida[] };
        s.preparos.push(notas);
        return json({ operacoes: notas.map((n) => structuredClone(PREPARADAS[n.id])) });
      }
      if (url === '/api/regime-regular/calcular') {
        const corpo = JSON.parse(String(init.body));
        s.calculos.push(corpo);
        return s.responderCalculo ? s.responderCalculo(corpo as never) : json(calculadoraFalsa(corpo));
      }
      if (url.startsWith('/api/calculadora/xml/generate')) {
        s.xmls.push({ url, corpo: JSON.parse(String(init.body)) });
        return new Response(XML_IBSCBS, { headers: { 'content-type': 'application/xml;charset=UTF-8' } });
      }
      if (url === '/api/calculadora/dados-abertos/ufs') return json(UFS);
      const mun = /\/ufs\/municipios\?siglaUf=([A-Z]{2})$/.exec(url);
      if (mun) return json(MUNICIPIOS[mun[1] as string] ?? []);
      if (url.startsWith('/api/calculadora/dados-abertos/classificacoes-tributarias/')) return json(url.includes('imposto-seletivo') ? [] : CLASSIFICACOES);
      return json({ erro: 'não encontrado' }, 404);
    }),
  );
  return s;
}

const montar = (estrito = false) => {
  const arvore = (
    <EmpresasProvider>
      <TelaRegular />
    </EmpresasProvider>
  );
  return render(estrito ? <StrictMode>{arvore}</StrictMode> : arvore);
};

async function enviar(container: HTMLElement, arquivos: File[]) {
  const entrada = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(entrada, { target: { files: arquivos } });
  });
}
const arquivo = (nome: string, texto = '<x/>') => new File([texto], nome, { type: 'text/xml' });

const anuncios: string[] = [];
let pararDeOuvir = () => {};
let baixados: { nome: string; blob: Blob }[] = [];
beforeEach(() => {
  esquecerToken();
  limparCacheReferencia();
  localStorage.setItem('calculadora-empresa-atual', EMPRESA.id);
  anuncios.length = 0;
  const f = aoAnunciar((t) => anuncios.push(semNbsp(t)));
  pararDeOuvir = () => void f();
  baixados = [];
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
afterEach(() => {
  pararDeOuvir();
  vi.unstubAllGlobals();
});

/** Options of the open Combobox popup (not of the <select>s on the page). */
const opcoesDaLista = (): string[] => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent ?? '');

const linhaDe = (titulo: string): HTMLElement => {
  const t = screen.getAllByText(titulo, { selector: '.reg-tabela-revisao .reg-nota-titulo' })[0];
  return t?.closest('tr') as HTMLElement;
};

describe('Tela Regime regular', () => {
  it('files → review with exclusions and pending items → calculate in one go → guides, focus, announcement, slim request and saved history', async () => {
    const s = servidor();
    const u = userEvent.setup();
    const { container } = montar();
    expect(await screen.findByRole('heading', { level: 1, name: 'Regime regular' })).toBeTruthy();
    await screen.findByText('Nenhuma nota para conferir ainda');

    await enviar(container, ['nfse_valido_com_IBSCBS.xml', 'nfce_valido.xml', 'nfe-exemplo.xml', 'nfse-exemplo.xml'].map((n) => arquivo(n)));
    await waitFor(() => expect(screen.getAllByText(/^(NFS-e|NF-e|NFC-e) nº /, { selector: '.reg-nota-titulo' })).toHaveLength(4));
    expect(s.preparos).toHaveLength(1); // one request for the batch
    expect(anuncios).toContain('4 notas prontas para conferir.');
    // review order: date of the taxable event
    expect(screen.getAllByText(/nº/, { selector: '.reg-tabela-revisao .reg-nota-titulo' }).map((e) => e.textContent)).toEqual(['NFS-e nº 228', 'NFC-e nº 664350', 'NFS-e nº 42', 'NF-e nº 123']);

    // issued by another CNPJ than the registered one: out, with "Incluir mesmo assim"
    expect(screen.getByText(/Notas emitidas por outro CNPJ que não o de Comércio Exemplo Ltda \(11\.222\.333\/0001-81\)/)).toBeTruthy();
    expect(within(linhaDe('NFS-e nº 228')).getByText(/emitida por outro CNPJ\/CPF \(11111111000111\)/)).toBeTruthy();
    expect(within(linhaDe('NFS-e nº 42')).queryByText('Fora do cálculo')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Incluir mesmo assim: NFS-e nº 228' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tirar do cálculo: NFS-e nº 228' })));
    expect(anuncios).toContain('Nota incluída no cálculo.');
    await u.click(screen.getByRole('button', { name: 'Incluir mesmo assim: NF-e nº 123' }));

    // filters: only what is out
    await u.selectOptions(screen.getByLabelText('Mostrar'), 'fora');
    expect(screen.getAllByText(/nº/, { selector: '.reg-tabela-revisao .reg-nota-titulo' }).map((e) => e.textContent)).toEqual(['NFC-e nº 664350']);
    await u.selectOptions(screen.getByLabelText('Mostrar'), 'todas');

    // what must be fixed is counted; calculating now takes the person there instead
    const resumo = screen.getByText('2 coisas para resolver antes de calcular').closest('.aviso') as HTMLElement;
    expect(within(resumo).getByRole('button', { name: 'NF-e nº 123: escolha o município onde o IBS é devido.' })).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Calcular CBS, IBS e Imposto Seletivo' }));
    expect(s.calculos).toHaveLength(0);
    expect(document.activeElement?.id).toBe('reg-pendencias-titulo');
    expect(anuncios).toContain('2 coisas para resolver antes de calcular.');

    // pending item → the município picker of that invoice (one searchable list, by name)
    await u.click(within(resumo).getByRole('button', { name: 'NF-e nº 123: escolha o município onde o IBS é devido.' }));
    const municipio = await screen.findByRole('combobox', { name: 'Município onde o IBS de NF-e nº 123 é devido' });
    await waitFor(() => expect(document.activeElement).toBe(municipio));
    await waitFor(() => expect(municipio.getAttribute('aria-busy')).not.toBe('true'));
    await u.type(municipio, 'campinas');
    await waitFor(() => expect(opcoesDaLista()).toEqual(['Campinas/SP']));
    await u.keyboard('{Enter}');
    expect(await within(linhaDe('NF-e nº 123')).findByText('Campinas/SP')).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Alterar o município de NF-e nº 123'));

    // 2027: the rates the official table does not have yet
    await u.click(screen.getByRole('button', { name: 'Informe as alíquotas de CBS, IBS estadual e IBS municipal das notas de 2027 em diante.' }));
    const cbs = document.getElementById('reg-aliquota-cbs') as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(cbs));
    await u.type(cbs, '8,8');
    await u.type(document.getElementById('reg-aliquota-ibsEstadual') as HTMLInputElement, '0,05');
    await u.type(document.getElementById('reg-aliquota-ibsMunicipal') as HTMLInputElement, '0,05');
    await waitFor(() => expect(screen.queryByText(/coisas? para resolver antes de calcular/)).toBeNull());
    // 2026 is the test year: explained
    expect(screen.getByText('2026 é o ano de teste da CBS e do IBS')).toBeTruthy();

    // calculate
    await u.click(screen.getByRole('button', { name: 'Calcular CBS, IBS e Imposto Seletivo' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('reg-resultado-titulo'));
    expect(s.calculos).toHaveLength(1);
    const pedido = s.calculos[0] as { operacoes: Record<string, unknown>[]; aliquotas: unknown };
    expect(pedido.aliquotas).toEqual({ cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' });
    expect(pedido.operacoes.map((o) => o.notaId)).toEqual([CHAVE_228, CHAVE_42, CHAVE_123]);
    // only what /calcular reads goes (CAMPOS_OP / CAMPOS_ITEM)
    for (const op of pedido.operacoes) {
      expect(Object.keys(op).every((k) => ['notaId', 'numero', 'tipo', 'data', 'municipio', 'uf', 'tpDoc', 'gCompraGov', 'itens'].includes(k))).toBe(true);
      for (const it of op.itens as Record<string, unknown>[]) expect('declarado' in it || 'descricao' in it).toBe(false);
    }
    expect(pedido.operacoes.find((o) => o.notaId === CHAVE_123)?.municipio).toBe(3509502);
    expect(anuncios.at(-1)).toBe('2 meses calculados. Total: R$ 293,86.');

    const guiaAbril = screen.getByRole('region', { name: /CBS, IBS e Imposto Seletivo, abril de 2026/ });
    expect(semNbsp(guiaAbril.textContent)).toMatch(/R\$ 9,50/);
    expect(guiaAbril.textContent).toMatch(/Ano de teste \(2026\)/);
    const guiaFev = screen.getByRole('region', { name: /CBS, IBS e Imposto Seletivo, fevereiro de 2027/ });
    expect(guiaFev.textContent).toMatch(/Regras de 2027, alíquotas informadas/);
    expect(guiaFev.textContent).toMatch(/Simulação: as alíquotas deste ano ainda não estão na tabela oficial/);
    expect(screen.getByText('Confere com os valores destacados na nota.')).toBeTruthy();

    // the history for the Meses screen is saved with the operations and the result
    await waitFor(() => expect(s.salvos.at(-1)?.historico?.meses.map((m) => [m.competencia, m.situacao, m.total])).toEqual([
      ['2026-04', 'calculado', '9.50'],
      ['2027-02', 'calculado', '284.36'],
    ]), { timeout: 3000 });
    const salvo = s.salvos.at(-1) as EstadoRegular;
    expect(salvo.historico?.meses[1]?.reforma).toEqual({ cbs: '281.16', ibs: '3.20', total: '284.36' });
    expect(salvo.aliquotas).toEqual({ cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' });
    expect(salvo.operacoes.find((o) => o.notaId === CHAVE_228)?.incluirMesmoAssim).toBe(true);
    expect(salvo.resultado?.assinaturasMes).toBeTruthy();
  });
  it('REG-xxx next to the field that caused it (E8): fix in the item dialog, stale result, recalculate; XML only for calculated NF-e/NFC-e', async () => {
    const nfce = { ...structuredClone(PREPARADAS[CHAVE_NFCE] as OperacaoRegular), emitente: 'EMPRESA EMITENTE EXEMPLO LTDA', emitenteDoc: '11111111000111', incluirMesmoAssim: true };
    const nfe = { ...structuredClone(PREPARADAS[CHAVE_123] as OperacaoRegular), municipio: 3509502, emitenteDoc: '11111111000191', incluirMesmoAssim: true };
    const s = servidor({ salvo: { operacoes: [nfce, nfe], canceladas: [], seq: 0, aliquotas: { cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' }, resultado: null } });
    const u = userEvent.setup();
    montar();
    const calcular = await screen.findByRole('button', { name: 'Calcular CBS, IBS e Imposto Seletivo' });
    await u.click(calcular);
    await waitFor(() => expect(document.activeElement?.id).toBe('reg-resultado-titulo'));
    expect(anuncios.at(-1)).toBe('CBS, IBS e Imposto Seletivo de fevereiro de 2027: R$ 22,70. 1 nota não foi calculada: veja nota por nota.');

    // the error, in plain words, with a way to the field: in the result and in the review row
    const textoErro = 'A classificação 000000 da tributação regular não existe na tabela oficial nesta data. Escolha outra ou deixe de usar esse grupo. (REG-005)';
    expect(screen.getAllByText(textoErro, { exact: false }).length).toBeGreaterThanOrEqual(2);
    expect(within(linhaDe('NFC-e nº 664350')).getByRole('button', { name: 'Corrigir o item 1 de NFC-e nº 664350' })).toBeTruthy();
    // never an XML for an invoice with an item not calculated
    expect(screen.getByText('Sem XML: há item que não foi calculado. Corrija e calcule de novo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Baixar XML: NFC-e nº 664350' })).toBeNull();
    expect(screen.getByText('Total incompleto: 1 nota não calculada. Veja nota por nota.')).toBeTruthy();

    const corrigir = screen.getByRole('button', { name: 'Corrigir: classificação da tributação regular, item 1 de NFC-e nº 664350' });
    await u.click(corrigir);
    const dialogo = await screen.findByRole('dialog', { name: 'Item 1 de NFC-e nº 664350' });
    const campo = within(dialogo).getByRole('combobox', { name: 'Classificação da tributação regular' });
    await waitFor(() => expect(document.activeElement).toBe(campo));
    expect(semNbsp(dialogo.textContent)).toContain(textoErro);
    await waitFor(() => expect(campo.getAttribute('aria-busy')).not.toBe('true'));
    await u.clear(campo);
    await u.type(campo, 'integral');
    await waitFor(() => expect(opcoesDaLista()[0]).toMatch(/^000001 — Tributação integral/));
    await u.keyboard('{Enter}');
    // the error goes away with the value that caused it; the result is now stale
    await waitFor(() => expect(semNbsp(dialogo.textContent)).not.toContain(textoErro));
    expect((await screen.findAllByText('Desatualizado: a conferência mudou depois deste cálculo')).length).toBe(1);
    await u.click(within(dialogo).getByRole('button', { name: 'Pronto' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(corrigir);

    // next answer: the Imposto Seletivo group does not exist in 2026 → take it out
    await u.click(screen.getByRole('button', { name: 'Recalcular' }));
    await waitFor(() => expect(s.calculos).toHaveLength(2));
    const isCorrigir = await screen.findByRole('button', { name: 'Corrigir: CST do Imposto Seletivo, item 1 de NFC-e nº 664350' });
    expect(screen.getAllByText(/O Imposto Seletivo só existe a partir de 2027: tire o grupo do Imposto Seletivo deste item/).length).toBeGreaterThan(0);
    await u.click(isCorrigir);
    const d2 = await screen.findByRole('dialog', { name: 'Item 1 de NFC-e nº 664350' });
    await u.click(within(d2).getByRole('button', { name: 'Tirar o Imposto Seletivo deste item' }));
    await waitFor(() => expect(document.activeElement?.id).toMatch(/baseCalculo-i0$/));
    await u.click(within(d2).getByRole('button', { name: 'Pronto' }));

    // next: the base from the invoice values is negative → type the base
    await u.click(screen.getByRole('button', { name: 'Recalcular' }));
    await waitFor(() => expect(s.calculos).toHaveLength(3));
    expect((s.calculos[2]?.operacoes[0]?.itens as Record<string, unknown>[])[0]).not.toHaveProperty('impostoSeletivo');
    await u.click(await screen.findByRole('button', { name: 'Corrigir: base de cálculo do item, item 1 de NFC-e nº 664350' }));
    const d3 = await screen.findByRole('dialog', { name: 'Item 1 de NFC-e nº 664350' });
    const base = within(d3).getByRole('textbox', { name: /Base de cálculo/ });
    await waitFor(() => expect(document.activeElement).toBe(base));
    expect(semNbsp(d3.textContent)).toContain('A base calculada pelos valores da nota ficou negativa. Digite a base de cálculo deste item. (REG-023)');
    await u.type(base, '13,48');
    await u.click(within(d3).getByRole('button', { name: 'Pronto' }));
    await u.click(screen.getByRole('button', { name: 'Recalcular' }));
    await waitFor(() => expect(s.calculos).toHaveLength(4));
    await waitFor(() => expect(screen.queryByText(/não foi calculada/)).toBeNull());

    // XML IBS/CBS: download, copy, all in a ZIP
    await u.click(await screen.findByRole('button', { name: 'Baixar XML: NFC-e nº 664350' }));
    await waitFor(() => expect(baixados.map((b) => b.nome)).toEqual(['ibscbs-664350.xml']));
    expect(s.xmls[0]?.url).toBe('/api/calculadora/xml/generate?tipo=nfce');
    expect(s.xmls[0]?.corpo).toHaveProperty('objetos');
    expect(await baixados[0]?.blob.text()).toBe(XML_IBSCBS);
    const escrever = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    await u.click(screen.getByRole('button', { name: 'Copiar XML: NFC-e nº 664350' }));
    await waitFor(() => expect(escrever).toHaveBeenCalledWith(XML_IBSCBS));
    expect(s.xmls).toHaveLength(1); // generated once per calculation
    expect(anuncios).toContain('XML copiado.');
    await u.click(screen.getByRole('button', { name: 'Baixar todos os XMLs (ZIP, 2)' }));
    await waitFor(() => expect(baixados).toHaveLength(2));
    // the period of the invoices in the name (as in the Simples), not today's date
    expect(baixados[1]?.nome).toMatch(/^xml-ibscbs-comercio-exemplo-ltda-\d{4}-\d{2}(-a-\d{4}-\d{2})?\.zip$/);
    const zip = unzipSync(new Uint8Array(await (baixados[1] as { blob: Blob }).blob.arrayBuffer()));
    expect(Object.keys(zip).sort()).toEqual(['ibscbs-123.xml', 'ibscbs-664350.xml']);

    // spreadsheets for the accountant
    await u.click(screen.getByRole('button', { name: 'Baixar notas e itens (CSV)' }));
    await u.click(screen.getByRole('button', { name: 'Baixar resumo por mês (CSV)' }));
    expect(baixados.slice(2).map((b) => b.nome)).toEqual([expect.stringMatching(/^regular-notas-e-itens-comercio-exemplo-ltda-\d{4}-\d{2}(-a-\d{4}-\d{2})?\.csv$/), expect.stringMatching(/^regular-resumo-por-mes-comercio-exemplo-ltda-\d{4}-\d{2}(-a-\d{4}-\d{2})?\.csv$/)]);
    const resumo = await (baixados[3] as { blob: Blob }).blob.text();
    expect(resumo).toContain('05/2026;1;0;0;13,48;0,12;0,01;0,00;0,01;0,00;0,13;Calculado');
  });
  it('cancellation events (also for invoices sent later), repeated files, a failed /preparar with "Tentar de novo", removing everything', async () => {
    const evento: EventoCancelamento = { tipo: 'cancelamento', chave: CHAVE_228, descricao: 'Cancelamento de NFS-e' };
    const s = servidor({ arquivos: { 'cancelamento-228.xml': evento } });
    const u = userEvent.setup();
    const { container } = montar();
    await screen.findByText('Nenhuma nota para conferir ainda');

    // the event first: it still cancels the invoice that arrives after it
    await enviar(container, [arquivo('cancelamento-228.xml')]);
    await screen.findByText(/1 evento de cancelamento lido/, { selector: '.zona-resumo' });
    let falhar = true;
    const original = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (url === '/api/regime-regular/preparar' && falhar) return json({ erro: 'A calculadora está ocupada. Tente de novo em instantes.' }, 503);
      return (original as typeof fetch)(url, init);
    });
    await enviar(container, [arquivo('nfse_valido_com_IBSCBS.xml'), arquivo('nfse_valido_com_IBSCBS.xml')]);
    const aviso = await screen.findByText('1 nota lida não foi preparada para a conferência');
    expect(anuncios).toContain('1 nota não foi preparada: veja o aviso.');
    falhar = false;
    await u.click(within(aviso.closest('.aviso') as HTMLElement).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(within(linhaDe('NFS-e nº 228')).getByText(/cancelada \(evento de cancelamento enviado\)/)).toBeTruthy());
    expect(s.preparos.at(-1)).toHaveLength(1); // the repeated file counted once
    expect(screen.getByText(/1 arquivo era a mesma nota de outro arquivo/, { selector: '.zona-resumo' })).toBeTruthy();
    // a cancelled invoice has no "Incluir mesmo assim"
    expect(screen.queryByRole('button', { name: 'Incluir mesmo assim: NFS-e nº 228' })).toBeNull();
    expect(screen.getByText('Todas as notas estão fora do cálculo.')).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Calcular CBS, IBS e Imposto Seletivo' }));
    expect(await screen.findByText('Todas as notas estão fora do cálculo. Inclua alguma ou envie outras notas.')).toBeTruthy();
    expect(s.calculos).toHaveLength(0);

    // remove everything (asks first), focus back to the first step
    await u.click(screen.getByRole('button', { name: 'Remover todas as notas' }));
    const confirmar = await screen.findByRole('alertdialog', { name: 'Remover a nota da conferência?' });
    await u.click(within(confirmar).getByRole('button', { name: 'Remover todas' }));
    await screen.findByText('Nenhuma nota para conferir ainda');
    expect(document.activeElement?.id).toBe('reg-notas-titulo');
    await waitFor(() => expect(s.salvos.at(-1)?.operacoes).toEqual([]), { timeout: 3000 });
  });

  it('typed operation under StrictMode; batches of 500 joined exactly; a saved result opens up to date and turns stale per month', async () => {
    const digitadas: OperacaoRegular[] = Array.from({ length: 501 }, (_, i) => ({
      notaId: `manual-${i + 1}`,
      tipo: 'Digitado',
      numero: null,
      tpDoc: 91,
      data: i < 500 ? '2026-09-10' : '2026-10-01',
      municipio: 4106902,
      origem: { data: 'digitada', municipio: 'escolhido' },
      avisos: [],
      itens: [{ numero: 1, nbs: '115011000', cst: '000', cClassTrib: '000001', baseCalculo: '100.01', quantidade: '1', unidade: 'UN' }],
    }));
    const s = servidor({ salvo: { operacoes: digitadas, canceladas: [], seq: 501, aliquotas: { cbs: '', ibsEstadual: '', ibsMunicipal: '' }, resultado: null } });
    const u = userEvent.setup();
    const { unmount } = montar(true);
    await u.click(await screen.findByRole('button', { name: 'Calcular CBS, IBS e Imposto Seletivo' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('reg-resultado-titulo'));
    expect(s.calculos.map((c) => c.operacoes.length)).toEqual([500, 1]);
    expect(s.calculos[0]?.aliquotas).toBeNull(); // 2026: the official test rates
    const setembro = screen.getByRole('region', { name: /setembro de 2026/ });
    expect(semNbsp(setembro.textContent)).toMatch(/R\$ 500,00/); // 500 × (0,90 + 0,10)
    expect(semNbsp(setembro.textContent)).toMatch(/R\$ 50\.005,00/);

    // reopened from the saved state: the result is there and up to date
    await waitFor(() => expect(s.salvos.at(-1)?.resultado).toBeTruthy(), { timeout: 3000 });
    const salvoAgora = s.salvos.at(-1) as EstadoRegular;
    unmount();
    const s2 = servidor({ salvo: salvoAgora });
    const { unmount: desmontar } = montar(true);
    await screen.findByText(/^Calculado em /, { selector: '.etapa-resumo' });
    expect(screen.queryByText('Desatualizado: a conferência mudou depois deste cálculo')).toBeNull();
    const setembro2 = screen.getByRole('region', { name: /setembro de 2026/ });

    // typed operation (StrictMode: effects run twice; the screen must still add and calculate)
    await u.click(screen.getByText('Prefiro digitar uma operação'));
    const municipio = await screen.findByRole('combobox', { name: 'Local onde o IBS é devido (município do destino)' });
    await waitFor(() => expect(municipio.getAttribute('aria-busy')).not.toBe('true'));
    await u.click(screen.getByRole('button', { name: 'Adicionar operação' }));
    expect(screen.getByText('Escolha o município onde o IBS é devido.')).toBeTruthy();
    expect(document.activeElement).toBe(municipio);
    await u.type(municipio, 'curitiba');
    await waitFor(() => expect(opcoesDaLista()).toEqual(['Curitiba/PR']));
    await u.keyboard('{Enter}');
    expect(screen.queryByText('Escolha o município onde o IBS é devido.')).toBeNull();
    fireEvent.change(screen.getByLabelText('Data da operação'), { target: { value: '2026-11-05' } });
    await u.type(screen.getByRole('textbox', { name: /^Base de cálculo/ }), '1.000,00');
    await u.click(screen.getByRole('button', { name: 'Adicionar operação' }));
    expect(anuncios).toContain('Operação digitada nº 502 adicionada à conferência: base de R$ 1.000,00.');
    // the earlier months stay up to date; only november is new (pending)
    await waitFor(() => expect(s2.salvos.at(-1)?.historico?.meses.map((m) => [m.competencia, m.situacao])).toEqual([
      ['2026-09', 'calculado'],
      ['2026-10', 'calculado'],
      ['2026-11', 'pendente'],
    ]), { timeout: 3000 });
    expect(screen.getAllByText('Desatualizado: a conferência mudou depois deste cálculo')).toHaveLength(1);
    expect(within(setembro2).queryByText('Desatualizado')).toBeNull();
    desmontar();
  });

  it('#/regular?competencia= (links of the Meses screen): invoices of the month, a note when it has none, its guide once calculated', async () => {
    const op = (n: number, data: string): OperacaoRegular => ({
      notaId: `manual-${n}`,
      tipo: 'Digitado',
      numero: null,
      tpDoc: 91,
      data,
      municipio: 4106902,
      origem: { data: 'digitada', municipio: 'escolhido' },
      avisos: [],
      itens: [{ numero: 1, nbs: '115011000', cst: '000', cClassTrib: '000001', baseCalculo: '100.00', quantidade: '1', unidade: 'UN' }],
    });
    servidor({ salvo: { operacoes: [op(1, '2026-09-10'), op(2, '2026-10-01')], canceladas: [], seq: 2, aliquotas: { cbs: '', ibsEstadual: '', ibsMunicipal: '' }, resultado: null } });
    location.hash = '#/regular?competencia=2026-10';
    const u = userEvent.setup();
    montar();
    await waitFor(() => expect(document.activeElement?.id).toBe('reg-contagem'));
    expect((screen.getByRole('searchbox', { name: 'Buscar nas notas' }) as HTMLInputElement).value).toBe('2026-10');
    expect(screen.getByText('Mostrando 1 de 2 notas.')).toBeTruthy();
    expect(anuncios).toContain('Mostrando as notas de outubro de 2026.');

    await act(async () => {
      location.hash = '#/regular?competencia=2026-08';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    const aviso = await screen.findByText('Ainda não há notas de agosto de 2026');
    await waitFor(() => expect(document.activeElement).toBe(aviso.closest('#reg-mes-sem-notas')));

    await u.click(screen.getByRole('button', { name: 'Calcular CBS, IBS e Imposto Seletivo' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('reg-resultado-titulo'));
    await act(async () => {
      location.hash = '#/regular?competencia=2026-09';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    const setembro = screen.getByRole('region', { name: /setembro de 2026/ });
    await waitFor(() => expect(document.activeElement).toBe(within(setembro).getByRole('heading', { level: 3 })));
    location.hash = '';
  });
});

describe('Regime regular for a company of the Simples', () => {
  const comRegime = (regime: 'simples' | 'regular') =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/dados') return json({ pasta: '/tmp/dados-teste', arquivo: '/tmp/dados-teste/dados.db', empresas: [{ ...EMPRESA, regime }] });
        if (url === ESTADO) return json({ versao: 0, dados: null, atualizadoEm: null });
        return json({ erro: 'não encontrado' }, 404);
      }),
    );
  it('says the company is of the Simples, with a link to its screen (the upload stays allowed)', async () => {
    comRegime('simples');
    montar();
    const aviso = await screen.findByText('Esta empresa está cadastrada no Simples Nacional');
    const caixa = aviso.closest('.aviso') as HTMLElement;
    expect(within(caixa).getByRole('link', { name: 'Ir para o Simples Nacional' }).getAttribute('href')).toBe(hrefDe('simples'));
  });
  it('nothing of the kind for a company of the regime regular', async () => {
    comRegime('regular');
    montar();
    await screen.findByRole('heading', { level: 1, name: 'Regime regular' });
    await screen.findByText(/Arraste aqui/);
    expect(screen.queryByText('Esta empresa está cadastrada no Simples Nacional')).toBeNull();
  });
});

describe('"Usar em todas" (município do IBS for every invoice without one)', () => {
  it('after the click the focus goes to the pending list or step 2, not to the page body', async () => {
    const u = userEvent.setup();
    const base = structuredClone(PREPARADAS[CHAVE_123]) as OperacaoRegular;
    const outra = { ...structuredClone(base), notaId: 'manual-9', tipo: 'Digitado', numero: null, chave: null } as unknown as OperacaoRegular;
    servidor({ salvo: { operacoes: [{ ...base, incluirMesmoAssim: true }, outra], canceladas: [], seq: 9, aliquotas: { cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' }, resultado: null } });
    montar();
    const campo = await screen.findByRole('combobox', { name: /Município do IBS para as 2 notas sem município/ });
    await u.type(campo, '3550308{Enter}');
    await u.click(screen.getByRole('button', { name: 'Usar em todas' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Usar em todas' })).toBeNull());
    await waitFor(() => expect(['reg-pendencias-titulo', 'reg-conferencia-titulo']).toContain(document.activeElement?.id));
  });
});
