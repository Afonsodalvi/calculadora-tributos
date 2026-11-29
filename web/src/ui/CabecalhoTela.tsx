// Top of every screen: the <h1> (focused by the shell after a route change) and one or two
// sentences saying what the screen does.
//   <CabecalhoTela titulo="Simples Nacional" acoes={<Botao>Imprimir</Botao>}>
//     O DAS do mês a partir das notas que a empresa emitiu.
//   </CabecalhoTela>
import type { ReactNode } from 'react';

export function CabecalhoTela({ titulo, children, acoes }: { titulo: ReactNode; children?: ReactNode; acoes?: ReactNode }) {
  return (
    <header className="tela-cabecalho">
      <div className="tela-topo">
        <h1 tabIndex={-1}>{titulo}</h1>
        {children ? <p>{children}</p> : null}
      </div>
      {acoes ? <div className="linha-acoes nao-imprimir">{acoes}</div> : null}
    </header>
  );
}
