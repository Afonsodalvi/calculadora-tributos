// Save status in the header: "Salvo às 14:32", "Salvando…", "Não salvo: <motivo> [Tentar de novo]".
// Only problems are announced (role=alert); routine saves stay quiet for screen readers.
import { horaBR } from '../lib/formato';
import { useInfo } from '../lib/info';
import { useStatusSalvamento } from '../lib/persistencia';

/** The reason as a sentence: one final period, never "..". */
export const frase = (t: string): string => {
  const s = t.trim();
  return /[.!?…]$/.test(s) ? s : `${s}.`;
};

/** Where the data stays, in the header while nothing is being saved. */
function ondeFicam(info: ReturnType<typeof useInfo>): string {
  if (info?.dadosSalvos === false) return 'Nada fica salvo nesta calculadora';
  if (info?.modo === 'servidor') return 'Os dados ficam no servidor';
  return 'Os dados ficam neste computador';
}

export function StatusSalvamento() {
  const s = useStatusSalvamento();
  const info = useInfo();
  if (s.tipo === 'ocioso') return <span className="status-salvo status-quieto">{ondeFicam(info)}</span>;
  if (s.tipo === 'carregando') return <span className="status-salvo status-quieto">Abrindo os dados salvos…</span>;
  if (s.tipo === 'pendente' || s.tipo === 'salvando') return <span className="status-salvo">Salvando…</span>;
  if (s.tipo === 'salvo') return <span className="status-salvo">Salvo às {horaBR(s.em)}</span>;
  if (s.tipo === 'erro') {
    return (
      <span className="status-salvo status-problema" role="alert">
        <span>Não salvo: {frase(s.motivo)}</span>
        <button type="button" className="status-botao" onClick={s.tentarDeNovo}>
          Tentar de novo
        </button>
      </span>
    );
  }
  return (
    <span className="status-salvo status-problema" role="alert">
      <span>Não salvo: {frase(s.motivo)}</span>
      <button type="button" className="status-botao" onClick={s.usarSalvo}>
        Usar a versão salva
      </button>
      <button type="button" className="status-botao" onClick={s.manterMeu}>
        Manter a minha
      </button>
    </span>
  );
}
