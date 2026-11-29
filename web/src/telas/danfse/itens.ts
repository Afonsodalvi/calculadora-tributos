// The list of the "Gerar DANFSe" screen: one item per NFS-e XML, its options and its PDF. Pure
// functions only (the screen keeps the list in memory: files and PDFs are never saved).
import { plural } from '../../lib/formato';
import { mesmasOpcoes, type ErroDanfse, type Modo, type OpcoesPdf } from './regras';
import type { LeituraNfse, Situacao } from './xml';

export interface OrigemSituacao {
  /** manual = chosen by the person (events and substitutions no longer change it) */
  tipo: 'evento' | 'substituicao' | 'manual';
  texto: string;
}

export interface ItemDanfse {
  id: string;
  arquivo: File;
  /** file name (inside a ZIP: the entry name) */
  nome: string;
  leitura: LeituraNfse;
  situacao: Situacao;
  origem: OrigemSituacao | null;
  canhoto: boolean;
  /** waiting to be generated (or regenerated after an option changed) */
  naFila: boolean;
  gerando: boolean;
  erro: ErroDanfse | null;
  pdf: { blob: Blob; opcoes: OpcoesPdf } | null;
}

export type EstadoItem = 'gerando' | 'fila' | 'erro' | 'pronto' | 'desatualizado' | 'sem-pdf';

export const opcoesDoItem = (i: ItemDanfse, modo: Modo): OpcoesPdf => ({ stc: i.situacao, canhoto: i.canhoto, modo });

/** The PDF matches the options on screen. */
export const pdfEmDia = (i: ItemDanfse, modo: Modo): boolean => i.pdf != null && mesmasOpcoes(i.pdf.opcoes, opcoesDoItem(i, modo));

export function estadoDoItem(i: ItemDanfse, modo: Modo): EstadoItem {
  if (i.gerando) return 'gerando';
  if (i.naFila) return 'fila';
  if (i.erro) return 'erro';
  if (pdfEmDia(i, modo)) return 'pronto';
  return i.pdf ? 'desatualizado' : 'sem-pdf';
}

/** "NFS-e nº 228", or the file name when the XML has no number. */
export const rotuloItem = (i: ItemDanfse): string => (i.leitura.numero ? `NFS-e nº ${i.leitura.numero}` : i.nome);

/** Puts back in the queue an item whose PDF no longer matches (keeps the PDF on screen in sync). */
export const reenfileirar = (i: ItemDanfse): ItemDanfse => (i.pdf || i.naFila || i.gerando ? { ...i, naFila: true } : i);

export interface EventoGuardado {
  situacao: Exclude<Situacao, 0>;
  descricao: string;
  arquivo: string;
}

/**
 * Applies the cancellation events and the substitutions known so far (they also hold for notes
 * added later). A situação chosen by hand is never overridden; an event beats a substitution.
 * Returns the new list and how many items changed situação.
 */
export function aplicarSituacoes(itens: ItemDanfse[], eventos: Map<string, EventoGuardado>, substituidas: Map<string, string | null>): { itens: ItemDanfse[]; marcadas: number } {
  let marcadas = 0;
  const out = itens.map((i) => {
    const chave = i.leitura.chave;
    if (!chave || i.origem?.tipo === 'manual') return i;
    const ev = eventos.get(chave);
    let situacao: Situacao | null = null;
    let origem: OrigemSituacao | null = null;
    if (ev) {
      situacao = ev.situacao;
      origem = { tipo: 'evento', texto: `${ev.descricao} (arquivo ${ev.arquivo})` };
    } else if (substituidas.has(chave) && i.origem?.tipo !== 'evento') {
      const numero = substituidas.get(chave);
      situacao = 1;
      origem = { tipo: 'substituicao', texto: numero ? `Substituída pela NFS-e nº ${numero}, que está na lista` : 'Substituída por outra nota da lista' };
    }
    if (situacao == null || origem == null) return i;
    if (situacao === i.situacao && origem.texto === i.origem?.texto) return i;
    if (situacao !== i.situacao) marcadas++;
    const novo = { ...i, situacao, origem };
    return situacao !== i.situacao ? reenfileirar(novo) : novo;
  });
  return { itens: out, marcadas };
}

/** One line after reading files ("2 notas adicionadas. 1 evento de cancelamento lido…"). */
export function resumoLeitura(r: {
  adicionadas: number;
  /** notes that had an error and got the new file of the same note */
  trocadas?: number;
  repetidas: number;
  eventos: number;
  marcadas: number;
  eventosSemNota: number;
  ignorados: number;
}): string {
  const partes: string[] = [];
  if (r.adicionadas) partes.push(`${plural(r.adicionadas, 'nota adicionada', 'notas adicionadas')}.`);
  if (r.trocadas) {
    partes.push(r.trocadas === 1 ? '1 nota que estava com erro recebeu o arquivo novo.' : `${r.trocadas} notas que estavam com erro receberam o arquivo novo.`);
  }
  if (r.repetidas) partes.push(`${r.repetidas === 1 ? '1 arquivo era de uma nota que já estava' : `${plural(r.repetidas, 'arquivo', 'arquivos')} eram de notas que já estavam`} na lista.`);
  if (r.eventos) partes.push(`${plural(r.eventos, 'evento de cancelamento lido', 'eventos de cancelamento lidos')}.`);
  if (r.marcadas) partes.push(`${plural(r.marcadas, 'nota marcada', 'notas marcadas')} como cancelada ou substituída.`);
  if (r.eventosSemNota) {
    partes.push(
      r.eventosSemNota === 1
        ? '1 evento é de uma nota que ainda não está na lista: ele vale quando ela for adicionada.'
        : `${plural(r.eventosSemNota, 'evento', 'eventos')} são de notas que ainda não estão na lista: eles valem quando elas forem adicionadas.`,
    );
  }
  if (r.ignorados) partes.push(`${plural(r.ignorados, 'arquivo ignorado', 'arquivos ignorados')}: veja o motivo abaixo.`);
  return partes.join(' ') || 'Nenhuma NFS-e nova nos arquivos escolhidos.';
}

/** A file of a note already in the list (same access key) takes its place only when it fixes it. */
export const trocaArquivo = (antigo: { erro: ErroDanfse | null; gerando: boolean; leitura: LeituraNfse }, novo: LeituraNfse): boolean =>
  !novo.ilegivel && !antigo.gerando && (antigo.leitura.ilegivel || antigo.erro != null);

/** Puts a new file in an item: back to the queue, error cleared, PDF of the old file dropped. */
export function comArquivo(i: ItemDanfse, arquivo: File, leitura: LeituraNfse): ItemDanfse {
  return { ...i, arquivo, nome: arquivo.name, leitura, erro: null, pdf: null, naFila: true };
}

/** One line after a generation run. */
export function resumoGeracao(r: { gerados: number; falhas: number; cancelado: boolean; semPdf: number; parada: string | null }): string {
  const partes: string[] = [];
  if (r.parada) partes.push(`A geração parou: ${r.parada}`);
  else if (r.cancelado) partes.push('Geração cancelada.');
  partes.push(r.gerados ? `${plural(r.gerados, 'PDF gerado', 'PDFs gerados')}.` : 'Nenhum PDF gerado.');
  if (r.falhas) partes.push(`${r.falhas === 1 ? '1 nota não pôde ser gerada' : `${plural(r.falhas, 'nota', 'notas')} não puderam ser geradas`}: veja o motivo na lista.`);
  if ((r.cancelado || r.parada) && r.semPdf) partes.push(`${plural(r.semPdf, 'nota ficou', 'notas ficaram')} sem PDF.`);
  return partes.join(' ');
}
