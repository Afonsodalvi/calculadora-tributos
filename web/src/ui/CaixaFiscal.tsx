// Labelled boxed field, as on fiscal documents (DANFSe, DANFE): a thin ruled box, a small label in
// its top-left corner, the value below. Put several in a <GradeFiscal> to share the rules.
//   <GradeFiscal colunas={3}>
//     <CaixaFiscal rotulo="Competência" valor="02/2027" />
//     <CaixaFiscal rotulo="Receita do mês" valor={brl(receita)} numerico />
//     <CaixaFiscal rotulo="Alíquota efetiva" valor={pctBR(aliq, 2)} numerico dica="sobre a receita do mês" />
//   </GradeFiscal>
import type { CSSProperties, ReactNode } from 'react';
import './CaixaFiscal.css';

export interface CaixaFiscalProps {
  rotulo: ReactNode;
  valor: ReactNode;
  /** tabular figures, right aligned */
  numerico?: boolean;
  /** bigger, bolder value (totals) */
  destaque?: boolean;
  /** small text under the value */
  dica?: ReactNode;
  /** columns this box spans inside a GradeFiscal */
  ocupa?: number;
  className?: string;
}

export function CaixaFiscal({ rotulo, valor, numerico, destaque, dica, ocupa, className }: CaixaFiscalProps) {
  const estilo: CSSProperties | undefined = ocupa ? { gridColumn: `span ${ocupa}` } : undefined;
  return (
    <div className={['caixa-fiscal', numerico ? 'caixa-numerica' : '', destaque ? 'caixa-destaque' : '', className ?? ''].filter(Boolean).join(' ')} style={estilo}>
      <span className="caixa-rotulo">{rotulo}</span>
      <span className="caixa-valor">{valor}</span>
      {dica ? <span className="caixa-dica">{dica}</span> : null}
    </div>
  );
}

export interface GradeFiscalProps {
  children: ReactNode;
  /** columns on wide screens (they wrap to 2 and 1 on narrow ones) */
  colunas?: number;
  className?: string;
  rotulo?: string;
}

export function GradeFiscal({ children, colunas = 3, className, rotulo }: GradeFiscalProps) {
  return (
    <div className={['grade-fiscal', className ?? ''].filter(Boolean).join(' ')} style={{ '--colunas': colunas } as CSSProperties} role={rotulo ? 'group' : undefined} aria-label={rotulo}>
      {children}
    </div>
  );
}
