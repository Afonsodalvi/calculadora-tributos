// POST /api/simples/calcular split by competência (each month must go whole in one request; whole
// months are packed together under the server's limits: 2,000 notes, 10,000 items, 2 MB), with the
// 429 pauses honoured. The answers are joined in month order.
import { apiComPausa, ErroApi, mensagemDoErro } from '../../lib/api';
import { capital, mesLongo } from '../../lib/formato';
import { juntarSimples, lotesSimples } from '../../lib/regras/lotes';
import type { DadosMesEmpresa, SimplesCalcularResposta } from '../../lib/tipos';

export interface ProgressoCalculo {
  /** 1-based part being sent */
  parte: number;
  total: number;
  /** seconds left of a pause asked by the server */
  pausa: number | null;
}

export interface PedidoCalculo {
  /** trimmed invoices (regras.ts corposPorMes) */
  corpos: Record<string, unknown>[];
  empresa: Record<string, DadosMesEmpresa>;
  simularReforma: boolean;
}

/** A month the server refused because alone it passes the limits of one request. */
export interface MesRecusado {
  mes: string;
  motivo: string;
}

export async function calcularEmLotes(
  pedido: PedidoCalculo,
  { aoProgresso = () => {}, signal }: { aoProgresso?: (p: ProgressoCalculo) => void; signal?: AbortSignal } = {},
): Promise<{ resposta: SimplesCalcularResposta; mesesGrandes: string[]; recusados: MesRecusado[] }> {
  const { lotes, mesesGrandes } = lotesSimples(pedido.corpos as { competencia?: string | null; itens?: unknown[] }[]);
  const grandes = new Set(mesesGrandes);
  const partes: SimplesCalcularResposta[] = [];
  const recusados: MesRecusado[] = [];
  for (const [i, lote] of lotes.entries()) {
    const meses = new Set(lote.map((n) => n.competencia ?? ''));
    const empresa = Object.fromEntries(Object.entries(pedido.empresa).filter(([mes]) => meses.has(mes)));
    aoProgresso({ parte: i + 1, total: lotes.length, pausa: null });
    const r = await apiComPausa<SimplesCalcularResposta & { erro?: string }>(
      '/api/simples/calcular',
      { method: 'POST', body: { notas: lote, empresa, simularReforma: pedido.simularReforma }, signal },
      (t) => aoProgresso({ parte: i + 1, total: lotes.length, pausa: t }),
    );
    // a month too big for one request always travels alone (lotesSimples): its refusal only
    // costs that month, the others already answered are kept
    const [unico] = meses;
    if (!r.ok && meses.size === 1 && unico && grandes.has(unico) && (r.status === 400 || r.status === 413)) {
      recusados.push({ mes: unico, motivo: mensagemDoErro(r) });
      continue;
    }
    if (!r.ok || !r.body) throw new ErroApi('http', mensagemDoErro(r), r.status, r.body);
    partes.push(r.body);
  }
  if (!partes.length && recusados.length) {
    throw new ErroApi('http', recusados.map((x) => textoMesRecusado(x.mes)).join(' '), 400, null);
  }
  return { resposta: juntarSimples(partes), mesesGrandes, recusados };
}

/** "Fevereiro de 2026 não foi calculado: tem notas demais para um só cálculo (…)." */
export function textoMesRecusado(mes: string): string {
  return `${capital(mesLongo(mes))} não foi calculado: tem notas demais para um só cálculo (no máximo 2.000 notas ou 10.000 itens no mês).`;
}
