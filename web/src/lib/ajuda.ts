// Stable anchors of the Ajuda screen. Other screens link to a section with hrefAjuda('fator-r')
// ("#/ajuda/fator-r"); the Ajuda screen scrolls to it and moves focus to its heading. Glossary
// entries: hrefAjuda('glossario', 'rbt12') → "#/ajuda/glossario/rbt12".
import type { IdTermo } from './glossario';
import { hrefDe } from './rota';

export const SECOES_AJUDA = {
  'primeiros-passos': 'Primeiros passos',
  'como-calculamos': 'Como calculamos',
  'das-do-simples': 'Simples Nacional: o DAS do mês',
  'fator-r': 'Fator "r"',
  'teto-do-iss': 'Teto do ISS',
  sublimite: 'Sublimite de R$\u00a03,6 milhões',
  'cbs-ibs': 'CBS e IBS em 2026 e a partir de 2027',
  'regime-regular': 'Regime regular: CBS, IBS e Imposto Seletivo',
  'gerador-danfse': 'Gerador de DANFSe',
  limites: 'O que a calculadora não faz',
  'onde-ficam-meus-dados': 'Onde ficam meus dados',
  sobre: 'Sobre esta calculadora',
  'como-atualizar': 'Como atualizar',
  'problemas-comuns': 'Problemas comuns',
  glossario: 'Glossário',
} as const;

export type SecaoAjuda = keyof typeof SECOES_AJUDA;

/** id of the element that holds a section ("ajuda-fator-r") or a glossary entry ("termo-rbt12"). */
export const idSecao = (secao: SecaoAjuda): string => `ajuda-${secao}`;
export const idTermo = (termo: IdTermo | string): string => `termo-${termo}`;

/** Link to a section of the Ajuda screen (or to one glossary entry). */
export function hrefAjuda(secao: SecaoAjuda, termo?: IdTermo): string {
  return hrefDe('ajuda', termo ? [secao, termo] : [secao]);
}

/** Element id for the route parts after "#/ajuda" (["fator-r"], ["glossario", "rbt12"]), or null. */
export function alvoDaRota(partes: string[]): string | null {
  const [secao, termo] = partes;
  if (!secao) return null;
  if (secao === 'glossario' && termo) return idTermo(termo);
  return secao in SECOES_AJUDA ? idSecao(secao as SecaoAjuda) : null;
}
