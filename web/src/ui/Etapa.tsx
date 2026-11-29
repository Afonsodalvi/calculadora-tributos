// A numbered step, only where the content is a real sequence (notas → dados da empresa →
// resultado). The number is part of the heading for screen readers ("Etapa 1 de 3: Notas").
//   <Etapa numero={1} total={3} titulo="Suas notas fiscais" estado="feita" resumo="12 notas de fevereiro">…</Etapa>
import type { ReactNode } from 'react';
import './Etapa.css';

export type EstadoEtapa = 'atual' | 'feita' | 'pendente';

export interface EtapaProps {
  numero: number;
  total?: number;
  titulo: ReactNode;
  estado?: EstadoEtapa;
  /** one line under the title (what was done, what is missing) */
  resumo?: ReactNode;
  children?: ReactNode;
  id?: string;
  /** heading level (default 2) */
  nivel?: 2 | 3;
}

export function Etapa({ numero, total, titulo, estado = 'atual', resumo, children, id, nivel = 2 }: EtapaProps) {
  const Titulo = `h${nivel}` as 'h2';
  const idTitulo = id ? `${id}-titulo` : undefined;
  return (
    <section className={`etapa etapa-${estado}`} id={id} aria-labelledby={idTitulo}>
      <div className="etapa-cabeca">
        <span className="etapa-numero numero" aria-hidden="true">
          {estado === 'feita' ? (
            <svg viewBox="0 0 16 16">
              <path d="m3.5 8.3 3 3 6-6.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            numero
          )}
        </span>
        <div className="etapa-titulos">
          <Titulo id={idTitulo} className="etapa-titulo" tabIndex={-1}>
            <span className="sr-only">
              Etapa {numero}
              {total ? ` de ${total}` : ''}
              {estado === 'feita' ? ' (feita)' : ''}:{' '}
            </span>
            {titulo}
          </Titulo>
          {resumo ? <p className="etapa-resumo">{resumo}</p> : null}
        </div>
      </div>
      {children ? <div className="etapa-corpo">{children}</div> : null}
    </section>
  );
}
