// Badge for a result calculated before the inputs changed ("Desatualizado: recalcule"), with an
// optional button. Announced politely when it appears.
//   {mudouDepois ? <Desatualizado aoRecalcular={calcular} /> : null}
import './Desatualizado.css';

export function Desatualizado({ aoRecalcular, texto = 'Desatualizado: os dados mudaram depois do cálculo' }: { aoRecalcular?: () => void; texto?: string }) {
  return (
    <span className="desatualizado" role="status">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M13.5 8A5.5 5.5 0 1 1 11.9 4.1M13.5 2.5v3.2h-3.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{texto}</span>
      {aoRecalcular ? (
        <button type="button" className="desatualizado-botao" onClick={aoRecalcular}>
          Recalcular
        </button>
      ) : null}
    </span>
  );
}
