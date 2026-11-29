// Top of the screen: what needs action before calculating (counted, each item goes to its field
// or row) apart from plain information (invoices out of the calculation, months outside the
// tables). Different shapes and colors (ui/Aviso): triangle = action, circle = information.
import { plural } from '../../lib/formato';
import { Aviso } from '../../ui';
import type { Pendencia } from './regras';

const LIMITE = 6;

function Lista({ itens, aoIr }: { itens: Pendencia[]; aoIr: (p: Pendencia) => void }) {
  return (
    <ul className="lista-pendencias">
      {itens.slice(0, LIMITE).map((p) => (
        <li key={p.chave}>
          <button type="button" className="link-acao" onClick={() => aoIr(p)}>
            {p.texto}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ResumoPendencias({ acoes, avisos, aoIr, aoVerTodas }: { acoes: Pendencia[]; avisos: Pendencia[]; aoIr: (p: Pendencia) => void; aoVerTodas: () => void }) {
  if (!acoes.length && !avisos.length) return null;
  return (
    <div className="resumo-pendencias nao-imprimir">
      {acoes.length ? (
        <Aviso tipo="alerta" id="simples-acoes" titulo={acoes.length === 1 ? '1 coisa para resolver antes de calcular' : `${acoes.length} coisas para resolver antes de calcular`}>
          <Lista itens={acoes} aoIr={aoIr} />
          {acoes.length > LIMITE ? (
            <p>
              E mais {plural(acoes.length - LIMITE, 'item', 'itens')}.{' '}
              <button type="button" className="link-acao" onClick={aoVerTodas}>
                Mostrar só as notas que precisam de ação
              </button>
            </p>
          ) : null}
        </Aviso>
      ) : null}
      {avisos.length ? (
        <Aviso tipo="info" titulo={avisos.length === 1 ? 'Para saber' : `Para saber (${avisos.length})`}>
          <Lista itens={avisos} aoIr={aoIr} />
          {avisos.length > LIMITE ? <p>E mais {plural(avisos.length - LIMITE, 'aviso', 'avisos')}.</p> : null}
        </Aviso>
      ) : null}
    </div>
  );
}
