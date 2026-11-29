// Native <select> with label, hint and error. Use it for short lists (up to ~30 options);
// for long lists (municípios, classificações) use <Combobox>, which searches as you type.
//   <Selecao rotulo="Documento" valor={tpDoc} aoMudar={setTpDoc}
//            opcoes={[{ valor: '55', rotulo: 'NF-e (mercadorias)' }, { valor: '91', rotulo: 'NFS-e (serviços)' }]} />
//   opcoes may carry `grupo` (rendered as <optgroup>) and `titulo` (tooltip text).
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { Rotulado, useIdsCampo } from './Campo';
import './Selecao.css';

export interface OpcaoSelecao {
  valor: string;
  rotulo: string;
  grupo?: string;
  titulo?: string;
  desabilitada?: boolean;
}

export interface SelecaoProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'id'> {
  rotulo: ReactNode;
  opcoes: OpcaoSelecao[];
  valor: string;
  aoMudar: (valor: string) => void;
  /** first empty option ("Escolha…"); omit to force a value */
  vazio?: string;
  dica?: ReactNode;
  erro?: ReactNode;
  obrigatorio?: boolean;
  id?: string;
  rotuloOculto?: boolean;
}

export function Selecao({ rotulo, opcoes, valor, aoMudar, vazio, dica, erro, obrigatorio, id, rotuloOculto, className, ...resto }: SelecaoProps) {
  const ids = useIdsCampo(id, Boolean(dica), Boolean(erro));
  const grupos = new Map<string, OpcaoSelecao[]>();
  for (const o of opcoes) {
    const g = o.grupo ?? '';
    grupos.set(g, [...(grupos.get(g) ?? []), o]);
  }
  const op = (o: OpcaoSelecao) => (
    <option key={o.valor} value={o.valor} title={o.titulo} disabled={o.desabilitada}>
      {o.rotulo}
    </option>
  );
  return (
    <Rotulado rotulo={rotulo} dica={dica} erro={erro} obrigatorio={obrigatorio} rotuloOculto={rotuloOculto} {...ids}>
      <div className="selecao-caixa">
        <select
          id={ids.idControle}
          className={['selecao', className ?? ''].filter(Boolean).join(' ')}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          aria-invalid={erro ? true : undefined}
          aria-describedby={ids.descrito}
          required={obrigatorio === true || undefined}
          {...resto}
        >
          {vazio != null ? <option value="">{vazio}</option> : null}
          {[...grupos.entries()].map(([g, lista]) =>
            g ? (
              <optgroup key={g} label={g}>
                {lista.map(op)}
              </optgroup>
            ) : (
              lista.map(op)
            ),
          )}
        </select>
        <svg className="selecao-seta" viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </div>
    </Rotulado>
  );
}
