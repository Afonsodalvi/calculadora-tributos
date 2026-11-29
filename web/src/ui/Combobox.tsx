// Searchable list (ARIA 1.2 combobox with a listbox popup) for long lists: municípios (São Paulo
// has 645), classificações tributárias (170+), atividades. Search ignores accents and case and
// needs every typed word. Shows at most `maxResultados` and asks to keep typing.
//   <Combobox rotulo="Município" opcoes={municipios.map((m) => ({ valor: String(m.codigo), rotulo: `${m.nome}/${m.uf}` }))}
//             valor={municipio} aoMudar={setMunicipio} placeholder="Digite o nome da cidade" />
//   Typed codes outside the list: aceitarTexto={(t) => (/^\d{6}$/.test(t) ? t : null)}
// Keyboard: ↓/↑ move, Enter chooses, Esc closes (or restores the text), Home/End in the list.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { contemTermos, inteiroBR } from '../lib/formato';
import { Rotulado, useIdsCampo } from './Campo';
import './Combobox.css';

export interface OpcaoCombobox {
  valor: string;
  rotulo: string;
  /** second line (description) */
  detalhe?: string;
  /** extra searchable text, not shown */
  busca?: string;
}

export interface ComboboxProps {
  rotulo: ReactNode;
  opcoes: OpcaoCombobox[];
  valor: string | null;
  aoMudar: (valor: string | null, opcao: OpcaoCombobox | null) => void;
  dica?: ReactNode;
  erro?: ReactNode;
  obrigatorio?: boolean;
  id?: string;
  rotuloOculto?: boolean;
  placeholder?: string;
  maxResultados?: number;
  carregando?: boolean;
  desabilitado?: boolean;
  /** accepts typed text that is not an option (returns the value, or null) */
  aceitarTexto?: (texto: string) => string | null;
  /** text shown when nothing matches */
  semResultado?: string;
  className?: string;
}

export function Combobox({
  rotulo,
  opcoes,
  valor,
  aoMudar,
  dica,
  erro,
  obrigatorio,
  id,
  rotuloOculto,
  placeholder,
  maxResultados = 80,
  carregando = false,
  desabilitado = false,
  aceitarTexto,
  semResultado = 'Nada encontrado. Tente outra palavra.',
  className,
}: ComboboxProps) {
  const ids = useIdsCampo(id, Boolean(dica), Boolean(erro));
  const idLista = `${useId()}-lista`;
  const selecionada = useMemo(() => opcoes.find((o) => o.valor === valor) ?? null, [opcoes, valor]);
  const rotuloAtual = selecionada?.rotulo ?? valor ?? '';
  const [texto, setTexto] = useState(rotuloAtual);
  const [editando, setEditando] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const lista = useRef<HTMLUListElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  /** inside a dialog (which scrolls and clips), the open list is placed fixed on the screen */
  const [posicao, setPosicao] = useState<CSSProperties | undefined>(undefined);

  // a dialog clips what passes its edge (overflow: auto): the list leaves the dialog's clipping as
  // position: fixed, below the field or above it when there is no room (a React style prop: the CSP
  // allows it). Outside a dialog the CSS default (absolute, below the field) stays.
  useLayoutEffect(() => {
    if (!aberto || !caixa.current?.closest('dialog')) {
      setPosicao(undefined);
      return;
    }
    const medir = (e?: Event) => {
      if (e?.target === lista.current) return; // scrolling the list itself moves nothing
      const r = caixa.current?.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return; // not laid out (tests): keep the CSS default
      const alturaMax = 352;
      const abaixo = innerHeight - r.bottom - 8;
      const acima = r.top - 8;
      const base: CSSProperties = { position: 'fixed', left: r.left, right: 'auto', width: r.width };
      setPosicao(
        abaixo >= Math.min(alturaMax, acima) || abaixo >= 200
          ? { ...base, top: r.bottom + 2, bottom: 'auto', maxHeight: Math.min(alturaMax, abaixo) }
          : { ...base, top: 'auto', bottom: innerHeight - r.top + 2, maxHeight: Math.min(alturaMax, acima) },
      );
    };
    medir();
    addEventListener('resize', medir);
    addEventListener('scroll', medir, { capture: true });
    return () => {
      removeEventListener('resize', medir);
      removeEventListener('scroll', medir, { capture: true });
    };
  }, [aberto]);

  // selected value changed from outside: show its label
  useEffect(() => {
    if (!editando) setTexto(rotuloAtual);
  }, [rotuloAtual, editando]);

  const filtradas = useMemo(() => {
    const busca = editando ? texto : '';
    return opcoes.filter((o) => contemTermos(`${o.rotulo} ${o.detalhe ?? ''} ${o.busca ?? ''} ${o.valor}`, busca));
  }, [opcoes, texto, editando]);
  const visiveis = filtradas.slice(0, maxResultados);

  useEffect(() => {
    if (!aberto || ativo < 0) return;
    const el = lista.current?.querySelector<HTMLElement>(`[data-indice="${ativo}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [ativo, aberto]);

  const escolher = (o: OpcaoCombobox | null) => {
    aoMudar(o?.valor ?? null, o);
    setTexto(o?.rotulo ?? '');
    setEditando(false);
    setAberto(false);
    setAtivo(-1);
  };

  const confirmarTexto = () => {
    const t = texto.trim();
    if (!editando) return;
    if (!t) {
      if (valor != null) aoMudar(null, null);
      setEditando(false);
      return;
    }
    const exata = opcoes.find((o) => o.rotulo.toLowerCase() === t.toLowerCase() || o.valor === t);
    if (exata) return escolher(exata);
    const livre = aceitarTexto?.(t) ?? null;
    if (livre != null) {
      aoMudar(livre, null);
      setTexto(livre);
      setEditando(false);
      return;
    }
    // nothing chosen: back to the current choice
    setTexto(rotuloAtual);
    setEditando(false);
  };

  const idOpcao = (i: number) => `${idLista}-${i}`;
  const mostrandoParte = filtradas.length > visiveis.length;

  return (
    <Rotulado rotulo={rotulo} dica={dica} erro={erro} obrigatorio={obrigatorio} rotuloOculto={rotuloOculto} className={className} {...ids}>
      <div className="combobox">
        <div ref={caixa} className="campo-caixa">
          <input
            ref={entrada}
            id={ids.idControle}
            className="campo-entrada"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={aberto}
            aria-controls={idLista}
            aria-activedescendant={aberto && ativo >= 0 ? idOpcao(ativo) : undefined}
            aria-invalid={erro ? true : undefined}
            aria-describedby={ids.descrito}
            aria-required={obrigatorio === true || undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            disabled={desabilitado}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setEditando(true);
              setAberto(true);
              setAtivo(e.target.value.trim() ? 0 : -1);
            }}
            onFocus={(e) => e.currentTarget.select()}
            onClick={() => setAberto(true)}
            onBlur={() => {
              confirmarTexto();
              setAberto(false);
              setAtivo(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (!aberto) {
                  setAberto(true);
                  setAtivo(Math.max(0, visiveis.findIndex((o) => o.valor === valor)));
                } else setAtivo((a) => Math.min(visiveis.length - 1, a + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (aberto) setAtivo((a) => Math.max(0, a - 1));
              } else if (e.key === 'Home' && aberto && ativo >= 0) {
                e.preventDefault();
                setAtivo(0);
              } else if (e.key === 'End' && aberto && ativo >= 0) {
                e.preventDefault();
                setAtivo(visiveis.length - 1);
              } else if (e.key === 'Enter') {
                if (aberto && ativo >= 0 && visiveis[ativo]) {
                  e.preventDefault();
                  escolher(visiveis[ativo] ?? null);
                } else if (editando) {
                  e.preventDefault();
                  confirmarTexto();
                  setAberto(false);
                }
              } else if (e.key === 'Escape') {
                if (aberto) {
                  e.preventDefault();
                  e.stopPropagation();
                  setAberto(false);
                  setAtivo(-1);
                } else if (editando) {
                  e.preventDefault();
                  setTexto(rotuloAtual);
                  setEditando(false);
                }
              }
            }}
          />
          <button
            type="button"
            className="combobox-abrir"
            tabIndex={-1}
            aria-label={aberto ? 'Fechar a lista' : 'Abrir a lista'}
            disabled={desabilitado}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setAberto((a) => !a);
              entrada.current?.focus();
            }}
          >
            <svg viewBox="0 0 12 8" aria-hidden="true">
              <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
        <ul ref={lista} id={idLista} role="listbox" aria-label={typeof rotulo === 'string' ? rotulo : undefined} className="combobox-lista" hidden={!aberto} style={posicao}>
          {carregando ? (
            <li className="combobox-aviso" role="presentation">
              Carregando a lista…
            </li>
          ) : visiveis.length === 0 ? (
            <li className="combobox-aviso" role="presentation">
              {semResultado}
            </li>
          ) : (
            visiveis.map((o, i) => (
              <li
                key={o.valor}
                id={idOpcao(i)}
                data-indice={i}
                role="option"
                aria-selected={o.valor === valor}
                className={['combobox-opcao', i === ativo ? 'ativa' : ''].filter(Boolean).join(' ')}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setAtivo(i)}
                onClick={() => escolher(o)}
              >
                <span className="combobox-rotulo">{o.rotulo}</span>
                {o.detalhe ? <span className="combobox-detalhe">{o.detalhe}</span> : null}
              </li>
            ))
          )}
          {mostrandoParte && !carregando ? (
            <li className="combobox-aviso" role="presentation">
              Mostrando {inteiroBR(visiveis.length)} de {inteiroBR(filtradas.length)}. Continue digitando para encontrar.
            </li>
          ) : null}
        </ul>
        <span className="sr-only" aria-live="polite">
          {aberto && editando && !carregando ? (filtradas.length === 1 ? '1 resultado' : `${inteiroBR(filtradas.length)} resultados`) : ''}
        </span>
      </div>
    </Rotulado>
  );
}
