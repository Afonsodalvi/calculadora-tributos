// @vitest-environment node
// Layout rules jsdom cannot measure (found in the browser at 375–820 px): kept by a check on the CSS text.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ler = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const casca = ler('../app/casca.css');
const empresas = ler('../telas/empresas/empresas.css');
const api = ler('../telas/api/api.css');
const simples = ler('../telas/simples/simples.css');
const regular = ler('../telas/regular/regular.css');
const meses = ler('../telas/meses/meses.css');

const sem = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

describe('CSS kept by the third review wave', () => {
  it('the company switcher menu can open to the right (no cut at ~641-817 px)', () => {
    expect(sem(casca)).toMatch(/\.seletor-menu\.seletor-menu-esquerda \{ left: 0; right: auto; \}/);
  });
  it('the actions of the companies table wrap below ~52rem instead of hiding "Apagar" in a scroll', () => {
    expect(sem(empresas)).toMatch(/@container \(max-width: 52rem\) \{ \.empresa-acoes \{ flex-wrap: wrap; \} \}/);
  });
  it('long words of the API page break inside the line at 375 px', () => {
    expect(sem(api)).toMatch(/\.api-descricao, \.api-parametros li \{ overflow-wrap: anywhere; \}/);
  });
  it('the bullet of a wrapped pending item stays on its first line', () => {
    expect(sem(simples)).toMatch(/\.lista-pendencias li > \.link-acao \{ vertical-align: top; \}/);
    expect(sem(regular)).toMatch(/\.reg-lista-pendencias li > \.reg-link \{ vertical-align: top; \}/);
  });
  it('the Meses screen has a badge for "Só notas fora do cálculo" (a class, never an inline style)', () => {
    expect(sem(meses)).toMatch(/\.selo-so-fora \{/);
  });
});
