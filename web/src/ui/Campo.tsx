// Form fields with a real <label>, a hint and an error wired by aria-describedby.
//   <Campo rotulo="Nome da empresa" value={nome} onChange={(e) => setNome(e.target.value)} obrigatorio />
//   <Campo rotulo="Data da operação" type="date" dica="Data em que o serviço foi prestado." />
//   <CampoValor rotulo="Faturamento dos 12 meses (RBT12)" valor={rbt12} aoMudar={setRbt12} />
//   <CampoValor rotulo="CBS" tipo="percentual" casas={4} max="100" valor={cbs} aoMudar={setCbs} />
// CampoValor keeps the money as exact decimal text ("10000.50"): the person types "10.000,50",
// the screen receives "10000.50"; invalid text reaches the screen as "" and is reported on blur.
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { compararDecimais, formatarDecimal, parseValor } from '../lib/decimal';
import './Campo.css';

export interface RotuladoProps {
  rotulo: ReactNode;
  dica?: ReactNode;
  erro?: ReactNode;
  obrigatorio?: boolean;
  /** id of the control the label points to */
  idControle: string;
  idDica: string;
  idErro: string;
  /** hide the label visually (still read by screen readers) */
  rotuloOculto?: boolean;
  className?: string;
  children: ReactNode;
}

/** Label + hint + error around any control (used by Campo, Selecao, Combobox). */
export function Rotulado({ rotulo, dica, erro, obrigatorio, idControle, idDica, idErro, rotuloOculto, className, children }: RotuladoProps) {
  return (
    <div className={['campo', erro ? 'campo-com-erro' : '', className ?? ''].filter(Boolean).join(' ')}>
      <label htmlFor={idControle} className={rotuloOculto ? 'sr-only' : 'campo-rotulo'}>
        {rotulo}
        {obrigatorio === false ? <span className="campo-opcional"> (opcional)</span> : null}
      </label>
      {dica ? (
        <p id={idDica} className="campo-dica">
          {dica}
        </p>
      ) : null}
      {children}
      {erro ? (
        <p id={idErro} className="campo-erro">
          <svg viewBox="0 0 16 16" aria-hidden="true" className="campo-erro-icone">
            <path d="M8 1.5 15 14H1L8 1.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M8 6v3.6M8 11.4v.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          {erro}
        </p>
      ) : null}
    </div>
  );
}

/** ids for a labelled control (aria-describedby = hint + error). */
export function useIdsCampo(idProprio?: string, temDica?: boolean, temErro?: boolean) {
  const gerado = useId();
  const idControle = idProprio ?? `c${gerado}`;
  const idDica = `${idControle}-dica`;
  const idErro = `${idControle}-erro`;
  const descrito = [temDica ? idDica : null, temErro ? idErro : null].filter(Boolean).join(' ') || undefined;
  return { idControle, idDica, idErro, descrito };
}

export interface CampoProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  rotulo: ReactNode;
  dica?: ReactNode;
  erro?: ReactNode;
  /** true → required; false → "(opcional)" after the label; undefined → nothing */
  obrigatorio?: boolean;
  id?: string;
  rotuloOculto?: boolean;
  /** text or element before the input inside the box ("R$") */
  prefixo?: ReactNode;
  sufixo?: ReactNode;
  classeCampo?: string;
}

export function Campo({ rotulo, dica, erro, obrigatorio, id, rotuloOculto, prefixo, sufixo, classeCampo, className, ...input }: CampoProps) {
  const ids = useIdsCampo(id, Boolean(dica), Boolean(erro));
  return (
    <Rotulado rotulo={rotulo} dica={dica} erro={erro} obrigatorio={obrigatorio} rotuloOculto={rotuloOculto} className={classeCampo} {...ids}>
      <div className={['campo-caixa', prefixo ? 'com-prefixo' : '', sufixo ? 'com-sufixo' : ''].filter(Boolean).join(' ')}>
        {prefixo ? <span className="campo-adorno" aria-hidden="true">{prefixo}</span> : null}
        <input
          id={ids.idControle}
          className={['campo-entrada', className ?? ''].filter(Boolean).join(' ')}
          aria-invalid={erro ? true : undefined}
          aria-describedby={ids.descrito}
          required={obrigatorio === true || undefined}
          {...input}
        />
        {sufixo ? <span className="campo-adorno" aria-hidden="true">{sufixo}</span> : null}
      </div>
    </Rotulado>
  );
}

export interface CampoValorProps extends Omit<CampoProps, 'value' | 'defaultValue' | 'onChange' | 'type' | 'max' | 'min'> {
  /** exact decimal text ("10000.50") or "" */
  valor: string;
  /** receives the exact decimal; "" when empty or while the text is invalid (the error shows on blur) */
  aoMudar: (valor: string) => void;
  tipo?: 'moeda' | 'percentual' | 'numero';
  /** decimal places accepted (2 for money; 4 for rates) */
  casas?: number;
  /** largest value accepted (decimal text) */
  max?: string;
  /** message for invalid text */
  mensagemInvalido?: string;
  /** called when the text typed is invalid or valid again (for a form-level summary) */
  aoValidar?: (valido: boolean) => void;
}

const exibir = (v: string, casas: number): string => (v === '' ? '' : formatarDecimal(v, casas === 2 ? 2 : 0, casas));

export function CampoValor({ valor, aoMudar, tipo = 'moeda', casas = 2, max, mensagemInvalido, aoValidar, erro, placeholder, onBlur, ...resto }: CampoValorProps) {
  const [texto, setTexto] = useState(() => exibir(valor, casas));
  const [invalido, setInvalido] = useState(false);
  const ultimo = useRef(valor);

  // value changed from outside (load, reset): show it formatted
  useEffect(() => {
    if (valor !== ultimo.current) {
      ultimo.current = valor;
      setTexto(exibir(valor, casas));
      setInvalido(false);
    }
  }, [valor, casas]);

  const ler = (t: string): string | null | '' => {
    if (!t.trim()) return '';
    const v = parseValor(t, casas);
    if (v == null) return null;
    if (max != null && compararDecimais(v, max) > 0) return null;
    return v;
  };

  const msg = mensagemInvalido ?? (tipo === 'percentual' ? 'Digite um percentual como 8,8' : tipo === 'numero' ? 'Digite um número como 10 ou 2,50' : 'Digite um valor como 10.000,00');

  return (
    <Campo
      {...resto}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className="numero"
      placeholder={placeholder ?? (tipo === 'moeda' ? '0,00' : undefined)}
      prefixo={tipo === 'moeda' ? 'R$' : undefined}
      sufixo={tipo === 'percentual' ? '%' : undefined}
      value={texto}
      erro={erro ?? (invalido ? msg : undefined)}
      onChange={(e) => {
        const t = e.target.value;
        setTexto(t);
        const v = ler(t);
        if (v !== null && invalido) {
          setInvalido(false);
          aoValidar?.(true);
        }
        // invalid text counts as empty upstream (old rule: d[nome] = parseValor(...) ?? '')
        const novo = v ?? '';
        if (novo !== ultimo.current) {
          ultimo.current = novo;
          aoMudar(novo);
        }
      }}
      onBlur={(e) => {
        const v = ler(texto);
        if (v === null) {
          setInvalido(true);
          aoValidar?.(false);
        } else {
          setTexto(exibir(v, casas));
        }
        onBlur?.(e);
      }}
    />
  );
}
