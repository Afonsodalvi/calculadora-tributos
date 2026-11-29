// Modal dialog on the native <dialog> (showModal): focus stays inside, Esc closes, the rest of the
// page is inert. Focus goes to the first field (or the dialog title) and returns to the button that
// opened it.
//   <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Nova empresa"
//            acoes={<><Botao variante="secundario" onClick={fechar}>Cancelar</Botao><Botao type="submit" form="f-empresa">Criar empresa</Botao></>}>
//     <form id="f-empresa" onSubmit={…}>…</form>
//   </Dialogo>
import { useEffect, useId, useRef, type ReactNode } from 'react';
import './Dialogo.css';

export interface DialogoProps {
  aberto: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  /** short text under the title */
  descricao?: ReactNode;
  children?: ReactNode;
  /** buttons at the bottom (the main action last) */
  acoes?: ReactNode;
  largura?: 'normal' | 'larga';
  /** alertdialog for confirmations of destructive actions */
  alerta?: boolean;
}

export function Dialogo({ aberto, aoFechar, titulo, descricao, children, acoes, largura = 'normal', alerta = false }: DialogoProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const origem = useRef<HTMLElement | null>(null);
  const idTitulo = useId();
  const idDescricao = useId();
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) {
      origem.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
      const alvo = d.querySelector<HTMLElement>('[data-autofoco], input:not([type=hidden]):not([disabled]), select, textarea') ?? d.querySelector<HTMLElement>('.dialogo-titulo');
      alvo?.focus();
    } else if (!aberto && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
      origem.current?.focus?.();
    }
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      className={['dialogo', largura === 'larga' ? 'dialogo-largo' : ''].filter(Boolean).join(' ')}
      aria-labelledby={idTitulo}
      aria-describedby={descricao ? idDescricao : undefined}
      role={alerta ? 'alertdialog' : undefined}
      onCancel={(e) => {
        e.preventDefault();
        aoFecharRef.current();
      }}
      onClick={(e) => {
        // click on the backdrop (outside the content box)
        if (e.target === ref.current) aoFecharRef.current();
      }}
    >
      {aberto ? (
        <div className="dialogo-conteudo">
          <div className="dialogo-topo">
            <h2 id={idTitulo} className="dialogo-titulo" tabIndex={-1}>
              {titulo}
            </h2>
            <button type="button" className="dialogo-fechar" onClick={() => aoFecharRef.current()} aria-label="Fechar">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {descricao ? (
            <p id={idDescricao} className="dialogo-descricao">
              {descricao}
            </p>
          ) : null}
          {children ? <div className="dialogo-corpo">{children}</div> : null}
          {acoes ? <div className="dialogo-acoes">{acoes}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
