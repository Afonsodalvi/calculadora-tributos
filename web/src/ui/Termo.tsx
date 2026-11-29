// A fiscal term with a small "?" that opens its plain-words definition (lib/glossario.ts).
//   Informe o <Termo id="rbt12" /> de cada mês.            → "RBT12" + "?"
//   <Termo id="fator-r">fator r</Termo>                      → custom text, same definition
// The popover is not modal: Esc or a click outside closes it; focus returns to the "?". It ends
// with "Ver na Ajuda", a link to the same entry in the Ajuda glossary (#/ajuda/glossario/<id>).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { hrefAjuda } from '../lib/ajuda';
import { verbete, type IdTermo } from '../lib/glossario';
import './Termo.css';

export interface TermoProps {
  id: IdTermo;
  /** text shown (default: the term itself) */
  children?: ReactNode;
}

export function Termo({ id, children }: TermoProps) {
  const v = verbete(id);
  const [aberto, setAberto] = useState(false);
  const [alinharDireita, setAlinharDireita] = useState(false);
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLSpanElement>(null);
  const idCaixa = useId();

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  // keep the popover inside the window
  useLayoutEffect(() => {
    if (!aberto || !caixa.current) return;
    const r = caixa.current.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) setAlinharDireita(true);
  }, [aberto]);

  return (
    <span className="termo" ref={raiz}>
      <span className="termo-texto">{children ?? v.termo}</span>
      <button
        ref={botao}
        type="button"
        className="termo-botao"
        aria-expanded={aberto}
        aria-controls={idCaixa}
        aria-label={`O que é ${v.termo}?`}
        onClick={() => {
          setAlinharDireita(false);
          setAberto((a) => !a);
        }}
      >
        ?
      </button>
      <span id={idCaixa} ref={caixa} className={['termo-caixa', alinharDireita ? 'termo-direita' : ''].filter(Boolean).join(' ')} hidden={!aberto} role="note">
        <strong className="termo-titulo">{v.termo}</strong>
        <span className="termo-definicao">{v.definicao}</span>
        {v.onde ? <span className="termo-onde">{v.onde}</span> : null}
        <a className="termo-ajuda" href={hrefAjuda('glossario', id)} onClick={() => setAberto(false)}>
          Ver na Ajuda<span className="sr-only">{`: ${v.termo}`}</span>
        </a>
      </span>
    </span>
  );
}
