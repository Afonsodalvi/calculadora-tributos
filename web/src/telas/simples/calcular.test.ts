// A month too big for one request must not take the other months down with it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { esquecerToken } from '../../lib/api';
import { traduzirMensagem } from '../../lib/mensagens';
import { calcularEmLotes, textoMesRecusado } from './calcular';
import { responderCalculo } from './dadosDeTeste';

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

/** Same limits as the server (src/simples/calculo.js verificarLimites): 2,000 notes, 10,000 items. */
function verificarLimites(notas: { itens?: unknown[] }[]): string | null {
  if (notas.length > 2000) return `Envie até 2000 notas por cálculo (recebidas ${notas.length}).`;
  const itens = notas.reduce((s, n) => s + (Array.isArray(n.itens) ? n.itens.length : 0), 0);
  return itens > 10000 ? `Envie até 10000 itens de nota por cálculo (recebidos ${itens}).` : null;
}

const nota = (id: string, competencia: string) => ({ id, tipo: 'NFC-e', numero: id, competencia, valor: '10.00', atividade: 'comercio', ignorar: null });
const empresa = { '2026-01': { rbt12: '100000.00', folha12: '' }, '2026-02': { rbt12: '100000.00', folha12: '' }, '2026-03': { rbt12: '100000.00', folha12: '' } };

afterEach(() => {
  vi.unstubAllGlobals();
  esquecerToken();
});

describe('calcularEmLotes with a month above the server limit', () => {
  it('keeps the other months and lists the refused one', async () => {
    const respostas: number[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const pedido = JSON.parse(String(init.body));
      const erro = verificarLimites(pedido.notas);
      respostas.push(erro ? 400 : 200);
      return erro ? json({ erro }, 400) : json(responderCalculo(pedido));
    });
    const corpos = [nota('j1', '2026-01'), ...Array.from({ length: 2001 }, (_, i) => nota(`f${i}`, '2026-02')), nota('m1', '2026-03')];
    const r = await calcularEmLotes({ corpos, empresa, simularReforma: false });
    expect(respostas).toEqual([200, 400, 200]);
    expect(r.resposta.meses.map((m) => m.competencia)).toEqual(['2026-01', '2026-03']);
    expect(r.recusados.map((x) => x.mes)).toEqual(['2026-02']);
    expect(r.mesesGrandes).toEqual(['2026-02']);
    expect(textoMesRecusado('2026-02')).toBe('Fevereiro de 2026 não foi calculado: tem notas demais para um só cálculo (no máximo 2.000 notas ou 10.000 itens no mês).');
  });

  it('only the big month: an error that names it (nothing to save)', async () => {
    vi.stubGlobal('fetch', async () => json({ erro: 'Envie até 2000 notas por cálculo (recebidas 2001).' }, 400));
    await expect(calcularEmLotes({ corpos: Array.from({ length: 2001 }, (_, i) => nota(`f${i}`, '2026-02')), empresa, simularReforma: false })).rejects.toThrow(/Fevereiro de 2026 não foi calculado/);
  });

  it('any other failure still stops the calculation', async () => {
    vi.stubGlobal('fetch', async () => json({ erro: 'Erro interno.' }, 500));
    await expect(calcularEmLotes({ corpos: [nota('j1', '2026-01')], empresa, simularReforma: false })).rejects.toThrow(/erro interno/i);
  });

  it('the server limit messages read in plain words', () => {
    expect(traduzirMensagem('Envie até 2000 notas por cálculo (recebidas 2001).')).toMatch(/^Um mês tem notas demais/);
    expect(traduzirMensagem('Envie até 10000 itens de nota por cálculo (recebidos 10001).')).toMatch(/^Um mês tem itens de nota demais/);
  });
});
