// Tabs (WAI-ARIA tabs pattern): ←/→ move between tabs, Home/End go to the ends; only the active
// tab is in the Tab order. Panels of inactive tabs are not rendered (unless manterMontadas).
//   <Abas rotulo="Consultas" ativa={aba} aoMudar={setAba} abas={[
//     { id: 'classificacao', rotulo: 'Classificação tributária', conteudo: <BuscaClassificacao /> },
//     { id: 'ncm', rotulo: 'NCM ou NBS', conteudo: <BuscaNcm /> },
//   ]} />
import { useId, useRef, type ReactNode } from 'react';
import './Abas.css';

export interface Aba {
  id: string;
  rotulo: ReactNode;
  conteudo: ReactNode;
  /** small count after the label ("3") */
  contagem?: number;
}

export interface AbasProps {
  abas: Aba[];
  ativa: string;
  aoMudar: (id: string) => void;
  /** name of the tab list for screen readers */
  rotulo: string;
  /** keep inactive panels mounted (hidden) to keep their state */
  manterMontadas?: boolean;
}

export function Abas({ abas, ativa, aoMudar, rotulo, manterMontadas = false }: AbasProps) {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const indiceAtivo = Math.max(0, abas.findIndex((a) => a.id === ativa));
  const ir = (i: number) => {
    const a = abas[(i + abas.length) % abas.length];
    if (!a) return;
    aoMudar(a.id);
    refs.current[(i + abas.length) % abas.length]?.focus();
  };
  return (
    <div className="abas">
      <div role="tablist" aria-label={rotulo} className="abas-lista">
        {abas.map((a, i) => (
          <button
            key={a.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-aba-${a.id}`}
            aria-selected={i === indiceAtivo}
            aria-controls={`${base}-painel-${a.id}`}
            tabIndex={i === indiceAtivo ? 0 : -1}
            className="abas-aba"
            onClick={() => aoMudar(a.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                ir(i + 1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                ir(i - 1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                ir(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                ir(abas.length - 1);
              }
            }}
          >
            {a.rotulo}
            {a.contagem != null ? <span className="abas-contagem numero">{a.contagem.toLocaleString('pt-BR')}</span> : null}
          </button>
        ))}
      </div>
      {abas.map((a, i) =>
        i === indiceAtivo || manterMontadas ? (
          <div key={a.id} role="tabpanel" id={`${base}-painel-${a.id}`} aria-labelledby={`${base}-aba-${a.id}`} hidden={i !== indiceAtivo} tabIndex={0} className="abas-painel">
            {a.conteudo}
          </div>
        ) : null,
      )}
    </div>
  );
}
