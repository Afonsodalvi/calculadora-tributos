// Loading indicator with text ("Carregando as notas…"), announced politely. A thin indeterminate
// bar, static when the person prefers reduced motion.
//   <Carregando>Carregando as tabelas oficiais…</Carregando>
//   <Carregando compacto />   (inline, inside a button row or table cell)
import type { ReactNode } from 'react';
import './Carregando.css';

export function Carregando({ children = 'Carregando…', compacto = false }: { children?: ReactNode; compacto?: boolean }) {
  return (
    <div className={['carregando', compacto ? 'carregando-compacto' : ''].filter(Boolean).join(' ')} role="status" aria-live="polite">
      <span className="carregando-barra" aria-hidden="true" />
      <span className="carregando-texto">{children}</span>
    </div>
  );
}
