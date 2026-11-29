// Data table: sortable headers, sticky header inside its own scroll area, stacked cards when the
// table is narrower than ~700px (container query: works inside any column), and windowed
// rendering above `janela` rows (default 300) so thousands of invoices stay fast.
//   <Tabela legenda="Notas incluídas no cálculo" linhas={notas} chave={(n) => n.id}
//     colunas={[
//       { id: 'nota', titulo: 'Nota', celula: (n) => `NFS-e nº ${n.numero}`, ordenar: (n) => n.numero, principal: true },
//       { id: 'valor', titulo: 'Valor', alinhar: 'fim', celula: (n) => brl(n.valor), ordenar: (n) => Number(n.valor) },
//     ]}
//     rodape={<tr><td>Total</td><td className="numero-col">{brl(total)}</td></tr>} />
// Rows keep their DOM node between renders (stable `chave`), so focus inside a row survives edits.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { compararTexto } from '../lib/formato';
import './Tabela.css';

export interface ColunaTabela<T> {
  id: string;
  titulo: ReactNode;
  /** label of the cell in card mode (default: the title, when it is text) */
  tituloTexto?: string;
  celula: (linha: T, indice: number) => ReactNode;
  /** sort key; with it (or `comparar`) the header becomes a sort button */
  ordenar?: (linha: T) => string | number | null | undefined;
  comparar?: (a: T, b: T) => number;
  /** 'fim' = numbers: right aligned, tabular figures */
  alinhar?: 'inicio' | 'fim';
  largura?: string;
  /** card title in narrow mode (no label); default: the first column */
  principal?: boolean;
  /** header only for screen readers (e.g. a column of buttons) */
  tituloOculto?: boolean;
}

export type Direcao = 'asc' | 'desc';

export interface TabelaProps<T> {
  colunas: ColunaTabela<T>[];
  linhas: T[];
  chave: (linha: T) => string;
  /** caption: what the table lists (required for screen readers) */
  legenda: ReactNode;
  legendaVisivel?: boolean;
  ordenacaoInicial?: { coluna: string; direcao: Direcao };
  classeLinha?: (linha: T) => string | undefined;
  /** <tr> rows of the footer (totals) */
  rodape?: ReactNode;
  /** shown instead of the table when there are no rows */
  vazio?: ReactNode;
  /** max height of the scroll area (sticky header); windowed tables default to 70vh */
  alturaMaxima?: string;
  /** rows above which only the visible ones are rendered */
  janela?: number;
  className?: string;
}

const OVERSCAN = 12;

function valorOrdem(v: unknown): string | number {
  if (v == null || v === '') return '';
  return typeof v === 'number' ? v : String(v);
}

export function Tabela<T>({ colunas, linhas, chave, legenda, legendaVisivel = false, ordenacaoInicial, classeLinha, rodape, vazio, alturaMaxima, janela = 300, className }: TabelaProps<T>) {
  const [ordem, setOrdem] = useState(ordenacaoInicial ?? null);
  const idOrdem = useId();
  const principal = colunas.findIndex((c) => c.principal);
  const iPrincipal = principal >= 0 ? principal : 0;

  const ordenadas = useMemo(() => {
    if (!ordem) return linhas;
    const col = colunas.find((c) => c.id === ordem.coluna);
    if (!col || (!col.ordenar && !col.comparar)) return linhas;
    const cmp = col.comparar ?? ((a: T, b: T) => {
      const x = valorOrdem(col.ordenar?.(a));
      const y = valorOrdem(col.ordenar?.(b));
      if (typeof x === 'number' && typeof y === 'number') return x - y;
      return compararTexto(x, y);
    });
    const s = [...linhas].sort(cmp);
    return ordem.direcao === 'desc' ? s.reverse() : s;
  }, [linhas, colunas, ordem]);

  // ── windowing ─────────────────────────────────────────────────────────────
  const janelado = ordenadas.length > janela;
  const area = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLTableSectionElement>(null);
  const [rolagem, setRolagem] = useState({ topo: 0, altura: 800 });
  const [alturaLinha, setAlturaLinha] = useState(48);

  const aoRolar = useCallback(() => {
    const el = area.current;
    if (el) setRolagem({ topo: el.scrollTop, altura: el.clientHeight || 800 });
  }, []);

  useEffect(() => {
    if (!janelado) return;
    aoRolar();
    const el = area.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(aoRolar);
    ro.observe(el);
    return () => ro.disconnect();
  }, [janelado, aoRolar]);

  // average height of the rendered rows (rows become taller cards on narrow screens)
  useLayoutEffect(() => {
    if (!janelado || !corpo.current) return;
    const tr = [...corpo.current.querySelectorAll<HTMLTableRowElement>('tr[data-linha]')];
    if (!tr.length) return;
    const media = tr.reduce((s, x) => s + x.getBoundingClientRect().height, 0) / tr.length;
    if (media > 4 && Math.abs(media - alturaLinha) > 2) setAlturaLinha(media);
  });

  let inicio = 0;
  let fim = ordenadas.length;
  if (janelado) {
    inicio = Math.max(0, Math.floor(rolagem.topo / alturaLinha) - OVERSCAN);
    fim = Math.min(ordenadas.length, Math.ceil((rolagem.topo + rolagem.altura) / alturaLinha) + OVERSCAN);
  }
  const visiveis = ordenadas.slice(inicio, fim);

  if (!linhas.length && vazio) return <>{vazio}</>;

  const ordenaveis = colunas.filter((c) => c.ordenar || c.comparar);
  const alternar = (c: ColunaTabela<T>) =>
    setOrdem((o) => (o?.coluna === c.id ? { coluna: c.id, direcao: o.direcao === 'asc' ? 'desc' : 'asc' } : { coluna: c.id, direcao: 'asc' }));

  const rotuloDe = (c: ColunaTabela<T>) => c.tituloTexto ?? (typeof c.titulo === 'string' ? c.titulo : '');

  return (
    <div className={['tabela-envolta', className ?? ''].filter(Boolean).join(' ')}>
      {ordenaveis.length ? (
        <div className="tabela-ordem-estreita">
          <label htmlFor={idOrdem}>Ordenar por</label>
          <select
            id={idOrdem}
            value={ordem ? `${ordem.coluna}:${ordem.direcao}` : ''}
            onChange={(e) => {
              const [coluna = '', direcao = 'asc'] = e.target.value.split(':');
              setOrdem(coluna ? { coluna, direcao: direcao as Direcao } : null);
            }}
          >
            <option value="">Ordem original</option>
            {ordenaveis.flatMap((c) => [
              <option key={`${c.id}:asc`} value={`${c.id}:asc`}>
                {rotuloDe(c)} (crescente)
              </option>,
              <option key={`${c.id}:desc`} value={`${c.id}:desc`}>
                {rotuloDe(c)} (decrescente)
              </option>,
            ])}
          </select>
        </div>
      ) : null}
      <div
        ref={area}
        className={['tabela-rolagem', janelado || alturaMaxima ? 'tabela-com-altura' : ''].filter(Boolean).join(' ')}
        style={janelado || alturaMaxima ? { maxHeight: alturaMaxima ?? '70vh' } : undefined}
        onScroll={janelado ? aoRolar : undefined}
        tabIndex={janelado || alturaMaxima ? 0 : undefined}
        role={janelado || alturaMaxima ? 'region' : undefined}
        aria-label={janelado || alturaMaxima ? (typeof legenda === 'string' ? legenda : 'Tabela') : undefined}
      >
        <table className="tabela" aria-rowcount={janelado ? ordenadas.length + 1 : undefined}>
          <caption className={legendaVisivel ? 'tabela-legenda' : 'sr-only'}>{legenda}</caption>
          <thead>
            <tr aria-rowindex={janelado ? 1 : undefined}>
              {colunas.map((c) => {
                const ativa = ordem?.coluna === c.id;
                const sort = c.ordenar || c.comparar;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    className={[c.alinhar === 'fim' ? 'numero-col' : '', c.tituloOculto ? 'th-oculto' : ''].filter(Boolean).join(' ')}
                    style={c.largura ? { width: c.largura } : undefined}
                    aria-sort={sort ? (ativa ? (ordem?.direcao === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                  >
                    {c.tituloOculto ? (
                      <span className="sr-only">{c.titulo}</span>
                    ) : sort ? (
                      <button type="button" className="tabela-ordenar" onClick={() => alternar(c)}>
                        <span>{c.titulo}</span>
                        <svg viewBox="0 0 10 14" aria-hidden="true" className={ativa ? `seta-${ordem?.direcao}` : 'seta-nenhuma'}>
                          <path d="M5 1 1.5 5h7L5 1Z" className="seta-cima" />
                          <path d="M5 13 1.5 9h7L5 13Z" className="seta-baixo" />
                        </svg>
                      </button>
                    ) : (
                      c.titulo
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody ref={corpo}>
            {janelado && inicio > 0 ? <tr className="tabela-espaco" aria-hidden="true" style={{ height: inicio * alturaLinha }} /> : null}
            {visiveis.map((l, i) => {
              const indice = inicio + i;
              return (
                <tr key={chave(l)} data-linha="" className={classeLinha?.(l)} aria-rowindex={janelado ? indice + 2 : undefined}>
                  {colunas.map((c, ci) => (
                    <td
                      key={c.id}
                      className={[c.alinhar === 'fim' ? 'numero-col' : '', ci === iPrincipal ? 'td-principal' : ''].filter(Boolean).join(' ')}
                      data-rotulo={ci === iPrincipal || c.tituloOculto ? undefined : rotuloDe(c) || undefined}
                    >
                      <div className="celula">{c.celula(l, indice)}</div>
                    </td>
                  ))}
                </tr>
              );
            })}
            {janelado && fim < ordenadas.length ? <tr className="tabela-espaco" aria-hidden="true" style={{ height: (ordenadas.length - fim) * alturaLinha }} /> : null}
          </tbody>
          {rodape ? <tfoot>{rodape}</tfoot> : null}
        </table>
      </div>
    </div>
  );
}
