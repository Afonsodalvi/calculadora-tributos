// Button. The label says what happens ("Calcular o imposto", "Baixar planilha (CSV)").
//   <Botao onClick={calcular}>Calcular o imposto</Botao>                 primary (verde-fiscal)
//   <Botao variante="secundario">Adicionar</Botao>                        outlined
//   <Botao variante="discreto">Remover</Botao>                            text-like, for rows
//   <Botao variante="perigo">Apagar todos os dados</Botao>                destructive (carimbo)
//   <Botao ocupado textoOcupado="Calculando…">Calcular o imposto</Botao>  disabled while busy
//   <BotaoLink href="#/simples">Ir para o Simples</BotaoLink>            a link that looks like a button
import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import './Botao.css';

export type VarianteBotao = 'primario' | 'secundario' | 'discreto' | 'perigo';

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao;
  tamanho?: 'normal' | 'pequeno';
  /** shows `textoOcupado` and blocks clicks (keeps focus, announces aria-busy) */
  ocupado?: boolean;
  textoOcupado?: ReactNode;
  icone?: ReactNode;
}

export const Botao = forwardRef<HTMLButtonElement, BotaoProps>(function Botao(
  { variante = 'primario', tamanho = 'normal', ocupado = false, textoOcupado, icone, className, children, type = 'button', disabled, onClick, ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={['botao', `botao-${variante}`, tamanho === 'pequeno' ? 'botao-pequeno' : '', className ?? ''].filter(Boolean).join(' ')}
      disabled={disabled}
      aria-busy={ocupado || undefined}
      aria-disabled={ocupado || undefined}
      onClick={(e) => {
        if (ocupado) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      {...resto}
    >
      {icone ? <span className="botao-icone" aria-hidden="true">{icone}</span> : null}
      <span>{ocupado && textoOcupado ? textoOcupado : children}</span>
    </button>
  );
});

export interface BotaoLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variante?: VarianteBotao;
  tamanho?: 'normal' | 'pequeno';
}

export function BotaoLink({ variante = 'secundario', tamanho = 'normal', className, children, ...resto }: BotaoLinkProps) {
  return (
    <a className={['botao', `botao-${variante}`, tamanho === 'pequeno' ? 'botao-pequeno' : '', className ?? ''].filter(Boolean).join(' ')} {...resto}>
      <span>{children}</span>
    </a>
  );
}
