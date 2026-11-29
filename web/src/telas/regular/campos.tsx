// Fields of the regime regular screen built on the design system: the classification and
// município pickers (one searchable Combobox each, fed by the official tables cached in
// lib/referencia.ts) and a field for fixed-length codes (CST, NCM, NBS).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buscarClassificacoes, buscarTodosMunicipios } from '../../lib/referencia';
import type { ClassificacaoTributaria } from '../../lib/tipos';
import { useCarregar } from '../../lib/useCarregar';
import { Campo, Combobox, type OpcaoCombobox } from '../../ui';
import { buscarClassificacoesIS } from './referenciaIS';

/** A typed code outside the list is accepted when it has the 6 digits. */
const seisDigitos = (t: string): string | null => (/^\d{6}$/.test(t.trim()) ? t.trim() : null);

/** Option of a classification: "000001 — Tributação integral" + the description. */
export function opcaoClassificacao(c: ClassificacaoTributaria): OpcaoCombobox {
  return { valor: c.codigo, rotulo: `${c.codigo} — ${c.descricaoTratamentoTributario ?? c.descricao}`, detalhe: (c.descricao ?? '').slice(0, 140) };
}

export interface CampoClassificacaoProps {
  id: string;
  rotulo: ReactNode;
  /** date of the operation: the table in force on it */
  data: string | null | undefined;
  /** document type: only classifications accepted in it are listed */
  tpDoc?: number | null;
  imposto?: 'cbs-ibs' | 'is';
  valor: string | null;
  aoMudar: (codigo: string) => void;
  dica?: ReactNode;
  erro?: ReactNode;
  rotuloOculto?: boolean;
}

/** Classification (cClassTrib) of CBS/IBS or of the Imposto Seletivo; typed 6-digit codes are accepted. */
export function CampoClassificacao({ id, rotulo, data, tpDoc, imposto = 'cbs-ibs', valor, aoMudar, dica, erro, rotuloOculto }: CampoClassificacaoProps) {
  const lista = useCarregar(() => (imposto === 'is' ? buscarClassificacoesIS(data) : buscarClassificacoes(data)), [imposto, data]);
  const opcoes = useMemo(
    () =>
      (lista.dados ?? [])
        .filter((c) => !tpDoc || !c.tiposDfeClassificacao?.length || c.tiposDfeClassificacao.some((t) => t.tipo === tpDoc))
        .map(opcaoClassificacao),
    [lista.dados, tpDoc],
  );
  const vazio = !lista.carregando && !lista.erro && imposto === 'is' && opcoes.length === 0;
  return (
    <Combobox
      id={id}
      rotulo={rotulo}
      rotuloOculto={rotuloOculto}
      opcoes={opcoes}
      valor={valor}
      carregando={lista.carregando}
      aoMudar={(v) => {
        if (v) aoMudar(v);
      }}
      aceitarTexto={seisDigitos}
      placeholder="Código ou palavra, como 000001 ou educação"
      semResultado="Nenhuma classificação com essas palavras. Digite os 6 dígitos do código, se souber."
      dica={lista.erro ? `A lista oficial não abriu (${lista.erro}). Digite os 6 dígitos do código.` : vazio ? 'A tabela oficial não tem classificações do Imposto Seletivo nesta data.' : dica}
      erro={erro}
      maxResultados={60}
    />
  );
}

export interface CampoMunicipioProps {
  id: string;
  rotulo: ReactNode;
  valor: number | null;
  aoMudar: (codigo: number | null) => void;
  dica?: ReactNode;
  erro?: ReactNode;
  rotuloOculto?: boolean;
  obrigatorio?: boolean;
}

/** One searchable list of every município of Brazil ("Londrina/PR"), loaded once per session. */
export function CampoMunicipio({ id, rotulo, valor, aoMudar, dica, erro, rotuloOculto, obrigatorio }: CampoMunicipioProps) {
  const lista = useCarregar(() => buscarTodosMunicipios(), []);
  const opcoes = useMemo<OpcaoCombobox[]>(() => (lista.dados ?? []).map((m) => ({ valor: String(m.codigo), rotulo: `${m.nome}/${m.uf}`, busca: String(m.codigo) })), [lista.dados]);
  return (
    <Combobox
      id={id}
      rotulo={rotulo}
      rotuloOculto={rotuloOculto}
      obrigatorio={obrigatorio}
      opcoes={opcoes}
      valor={valor ? String(valor) : null}
      carregando={lista.carregando}
      aoMudar={(v) => aoMudar(v ? Number(v) : null)}
      aceitarTexto={(t) => (/^\d{7}$/.test(t.trim()) ? t.trim() : null)}
      placeholder="Digite o nome da cidade"
      semResultado="Nenhuma cidade com esse nome. Confira a grafia ou digite o código IBGE (7 dígitos)."
      dica={lista.erro ? `A lista de municípios não abriu (${lista.erro}). Digite o código IBGE (7 dígitos).` : dica}
      erro={erro}
      maxResultados={40}
    />
  );
}

export interface CampoCodigoProps {
  id: string;
  rotulo: ReactNode;
  valor: string | null | undefined;
  /** accepted lengths (CST 3; NCM 8; NBS 9; NCM or NBS [8, 9]) */
  digitos: number[];
  /** receives the digits, or null when emptied (only when `opcional`) */
  aoMudar: (v: string | null) => void;
  opcional?: boolean;
  dica?: ReactNode;
  erro?: ReactNode;
  mensagemInvalido?: string;
  placeholder?: string;
}

/** Code with a fixed number of digits; dots are ignored ("1006.30.21" → "10063021"). */
export function CampoCodigo({ id, rotulo, valor, digitos, aoMudar, opcional = false, dica, erro, mensagemInvalido, placeholder }: CampoCodigoProps) {
  const [texto, setTexto] = useState(valor ?? '');
  const [invalido, setInvalido] = useState(false);
  const ultimo = useRef(valor ?? '');
  useEffect(() => {
    if ((valor ?? '') !== ultimo.current) {
      ultimo.current = valor ?? '';
      setTexto(valor ?? '');
      setInvalido(false);
    }
  }, [valor]);
  const ler = (t: string): string | null | undefined => {
    const d = t.replace(/[.\s-]/g, '');
    if (!d) return opcional ? null : undefined;
    return /^\d+$/.test(d) && digitos.includes(d.length) ? d : undefined;
  };
  const msg = mensagemInvalido ?? `Use ${digitos.join(' ou ')} dígitos.`;
  return (
    <Campo
      id={id}
      rotulo={rotulo}
      dica={dica}
      erro={erro ?? (invalido ? msg : undefined)}
      obrigatorio={opcional ? false : undefined}
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      placeholder={placeholder}
      className="numero reg-codigo"
      value={texto}
      onChange={(e) => {
        const t = e.target.value;
        setTexto(t);
        const v = ler(t);
        if (v !== undefined) {
          setInvalido(false);
          if ((v ?? '') !== ultimo.current) {
            ultimo.current = v ?? '';
            aoMudar(v);
          }
        }
      }}
      onBlur={() => setInvalido(ler(texto) === undefined)}
    />
  );
}
