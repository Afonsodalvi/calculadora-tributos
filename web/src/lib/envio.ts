// Sends invoice files to POST /api/notas one at a time (never in parallel: PDFs are read in a
// worker queue on the server), pausing when the server answers 429 (Retry-After 1–30 s, up to 6
// pauses, countdown on screen). Port of public/js/comum.js criarUploader without the DOM: the
// component (ui/ZonaDeArquivos.tsx) shows the progress and the per-file errors.
import { apiComPausa, ErroApi } from './api';
import { plural } from './formato';
import { MSG_ARQUIVO_GRANDE, nomeDeOrigem } from './arquivos';
import { mensagemDeResposta, traduzirMensagem } from './mensagens';
import type { EventoCancelamento, NotaLida, RespostaNotas } from './tipos';

export interface ProgressoEnvio {
  /** 0-based index of the file being sent */
  indice: number;
  total: number;
  nome: string;
  /** seconds left of a pause asked by the server, or null */
  pausa: number | null;
}

export interface FalhaEnvio {
  arquivo: File;
  nome: string;
  erro: string;
}

export interface ResultadoEnvio {
  notas: NotaLida[];
  eventos: EventoCancelamento[];
  falhas: FalhaEnvio[];
  /** the person pressed Cancelar: the rest was not sent */
  cancelado: boolean;
  /** files not sent because of the cancel or a stopped server */
  naoEnviados: File[];
}

/** "Lendo 2 de 3: nota.xml…" */
export const mensagemLendo = (p: ProgressoEnvio): string => `Lendo ${p.indice + 1} de ${p.total}: ${p.nome}…`;

/** Pause countdown, as the old uploader said it. */
export const mensagemPausa = (p: ProgressoEnvio): string =>
  `O servidor pediu uma pausa (limite de envios por minuto). ${p.indice} de ${p.total} ${p.total === 1 ? 'arquivo enviado' : 'arquivos enviados'}; continuando em ${p.pausa ?? 0} s…`;

/** One line after a batch: "2 notas lidas. 1 evento de cancelamento lido." (only the parts that apply). */
export function resumoLeitura(r: { lidas?: number; repetidas?: number; eventos?: number; canceladas?: number }): string {
  const partes: string[] = [];
  if (r.lidas) partes.push(`${plural(r.lidas, 'nota lida', 'notas lidas')}.`);
  if (r.repetidas) partes.push(`${r.repetidas === 1 ? '1 arquivo era a mesma nota de outro arquivo e foi contado' : `${plural(r.repetidas, 'arquivo', 'arquivos')} eram a mesma nota de outro arquivo e foram contados`} uma vez só.`);
  if (r.eventos) partes.push(`${plural(r.eventos, 'evento de cancelamento lido', 'eventos de cancelamento lidos')}.`);
  if (r.canceladas) partes.push(`${plural(r.canceladas, 'nota carregada marcada como cancelada', 'notas carregadas marcadas como canceladas')}.`);
  return partes.join(' ');
}

/**
 * Sends `arquivos` in order. `aoProgresso` is called before each file and every second of a pause.
 * A network failure or a refused token stops the batch (the rest goes to naoEnviados); an error of
 * one file (422, 413…) is recorded and the next file goes on.
 */
export async function enviarArquivos(arquivos: File[], { aoProgresso = () => {}, signal }: { aoProgresso?: (p: ProgressoEnvio) => void; signal?: AbortSignal } = {}): Promise<ResultadoEnvio> {
  const out: ResultadoEnvio = { notas: [], eventos: [], falhas: [], cancelado: false, naoEnviados: [] };
  for (const [i, f] of arquivos.entries()) {
    const base = { indice: i, total: arquivos.length, nome: f.name };
    if (signal?.aborted) {
      out.cancelado = true;
      out.naoEnviados = arquivos.slice(i);
      break;
    }
    aoProgresso({ ...base, pausa: null });
    try {
      const r = await apiComPausa<RespostaNotas & { erro?: string }>(
        '/api/notas',
        { method: 'POST', headers: { 'x-filename': encodeURIComponent(f.name) }, body: f, signal },
        (t) => aoProgresso({ ...base, pausa: t }),
      );
      if (!r.ok) {
        // 413 here is one file too big, not "too many notes at once"
        out.falhas.push({ arquivo: f, nome: nomeDeOrigem(f), erro: r.status === 413 ? MSG_ARQUIVO_GRANDE : mensagemDeResposta(r.status, r.body) });
        continue;
      }
      if (r.body?.evento) out.eventos.push(r.body.evento);
      else if (r.body?.nota) out.notas.push(r.body.nota);
      else out.falhas.push({ arquivo: f, nome: nomeDeOrigem(f), erro: 'A calculadora não devolveu a nota lida.' });
    } catch (e) {
      if (e instanceof ErroApi && e.tipo === 'abortado') {
        out.cancelado = true;
        out.naoEnviados = arquivos.slice(i);
        break;
      }
      if (e instanceof ErroApi && (e.tipo === 'rede' || e.tipo === 'token')) {
        out.falhas.push({ arquivo: f, nome: nomeDeOrigem(f), erro: e.message });
        out.naoEnviados = arquivos.slice(i + 1);
        break;
      }
      out.falhas.push({ arquivo: f, nome: nomeDeOrigem(f), erro: traduzirMensagem(e instanceof Error ? e.message : String(e)) });
    }
  }
  return out;
}
