// Message box. Each kind has its own shape, not just its own color:
//   info    (circle "i")   — information: an excluded invoice, a test-environment invoice
//   alerta  (triangle)     — needs action before calculating: missing RBT12, missing município
//   erro    (octagon)      — something failed; say what happened and how to fix it
//   sucesso (check)        — done
//   <Aviso tipo="alerta" titulo="2 coisas para resolver antes de calcular">…</Aviso>
//   <Aviso tipo="erro" anunciar acoes={<Botao onClick={tentar}>Tentar de novo</Botao>}>…</Aviso>
// `anunciar` makes screen readers read it when it appears (role=alert for erro, status otherwise).
import type { ReactNode } from 'react';
import './Aviso.css';

export type TipoAviso = 'info' | 'alerta' | 'erro' | 'sucesso';

export interface AvisoProps {
  tipo?: TipoAviso;
  titulo?: ReactNode;
  children?: ReactNode;
  acoes?: ReactNode;
  anunciar?: boolean;
  compacto?: boolean;
  className?: string;
  id?: string;
}

export function IconeAviso({ tipo }: { tipo: TipoAviso }) {
  return (
    <svg className="aviso-icone" viewBox="0 0 20 20" aria-hidden="true">
      {tipo === 'info' ? (
        <>
          <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 8.6v5.6M10 5.6v.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : tipo === 'alerta' ? (
        <>
          <path d="M10 1.8 18.6 17H1.4L10 1.8Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M10 7.4v4.4M10 14.2v.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : tipo === 'erro' ? (
        <>
          <path d="M6.6 1.8h6.8l4.8 4.8v6.8l-4.8 4.8H6.6l-4.8-4.8V6.6l4.8-4.8Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="m7.2 7.2 5.6 5.6m0-5.6-5.6 5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="m6 10.2 2.7 2.7L14.2 7.3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function Aviso({ tipo = 'info', titulo, children, acoes, anunciar = false, compacto = false, className, id }: AvisoProps) {
  const papel = anunciar ? (tipo === 'erro' ? 'alert' : 'status') : undefined;
  return (
    <div id={id} className={['aviso', `aviso-${tipo}`, compacto ? 'aviso-compacto' : '', className ?? ''].filter(Boolean).join(' ')} role={papel}>
      <IconeAviso tipo={tipo} />
      <div className="aviso-corpo">
        {titulo ? <p className="aviso-titulo">{titulo}</p> : null}
        {children ? <div className="aviso-texto">{children}</div> : null}
        {acoes ? <div className="aviso-acoes linha-acoes">{acoes}</div> : null}
      </div>
    </div>
  );
}
