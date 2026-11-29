// Empty state that invites the next action instead of saying "nothing here".
//   <EstadoVazio titulo="Nenhuma nota ainda" acao={<Botao onClick={abrir}>Escolher arquivos</Botao>}>
//     Arraste os PDFs ou XMLs das notas do mês, ou digite os valores.
//   </EstadoVazio>
import type { ReactNode } from 'react';
import './EstadoVazio.css';

export function EstadoVazio({ titulo, children, acao, nivel = 3 }: { titulo: ReactNode; children?: ReactNode; acao?: ReactNode; nivel?: 2 | 3 | 4 }) {
  const Titulo = `h${nivel}` as 'h3';
  return (
    <div className="estado-vazio">
      <svg className="estado-vazio-icone" viewBox="0 0 40 48" aria-hidden="true">
        <path d="M4 2h22l10 10v34H4z" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M26 2v10h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 22h20M10 28h20M10 34h12" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
      <div className="estado-vazio-texto">
        <Titulo className="estado-vazio-titulo">{titulo}</Titulo>
        {children ? <div className="estado-vazio-corpo">{children}</div> : null}
        {acao ? <div className="linha-acoes">{acao}</div> : null}
      </div>
    </div>
  );
}
