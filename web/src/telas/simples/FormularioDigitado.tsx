// "Prefiro digitar os valores": a month's revenue typed by hand (no file), with the activity and
// whether the client retained the ISS. Errors stay next to each field; the focus goes to the
// first wrong field, and back to the value after adding (to type the next one).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { anunciar } from '../../lib/anunciar';
import { mesAtual } from '../../lib/datas';
import { brl, mesCurto, mesValido } from '../../lib/formato';
import type { AtividadeSimples } from '../../lib/tipos';
import { Botao, Campo, CampoValor, Selecao } from '../../ui';
import { opcoesAtividade } from './TabelaNotas';

export interface DadosDigitados {
  competencia: string;
  valor: string;
  atividade: string;
  issRetido: boolean;
  descricao?: string;
}

export function FormularioDigitado({
  atividades,
  aoAdicionar,
  mesSugerido,
}: {
  atividades: AtividadeSimples[];
  aoAdicionar: (d: DadosDigitados) => void;
  /** month to start with (a month asked by a link without invoices yet) */
  mesSugerido?: string | null;
}) {
  const [mes, setMes] = useState(() => mesSugerido ?? mesAtual());
  useEffect(() => {
    if (mesSugerido) setMes(mesSugerido);
  }, [mesSugerido]);
  const [valor, setValor] = useState('');
  const [valorInvalido, setValorInvalido] = useState(false);
  const [atividade, setAtividade] = useState('');
  const [issRetido, setIssRetido] = useState(false);
  const [erros, setErros] = useState<{ mes?: string; valor?: string; atividade?: string }>({});
  const formulario = useRef<HTMLFormElement>(null);
  const escolhida = atividades.find((a) => a.id === atividade);
  const temIss = !!escolhida && escolhida.tipo === 'servico' && !escolhida.das?.semIss;

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const novos = {
      mes: mesValido(mes) ? undefined : 'Use o formato AAAA-MM, por exemplo 2027-02',
      valor: valor && !valorInvalido ? undefined : 'Digite um valor como 10.000,00',
      atividade: atividade ? undefined : 'Escolha o que foi vendido ou prestado',
    };
    setErros(novos);
    const primeiro = novos.mes ? 'digitado-mes' : novos.valor ? 'digitado-valor' : novos.atividade ? 'digitado-atividade' : null;
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`#${primeiro}`)?.focus();
      return;
    }
    aoAdicionar({ competencia: mes, valor, atividade, issRetido: temIss && issRetido, descricao: escolhida?.nome });
    anunciar(`${brl(valor)} de ${mesCurto(mes)} adicionado.`);
    setValor('');
    setErros({});
    formulario.current?.querySelector<HTMLElement>('#digitado-valor')?.focus();
  };

  return (
    <form ref={formulario} className="formulario-digitado" onSubmit={enviar} noValidate>
      <div className="formulario-digitado-campos">
        <Campo
          id="digitado-mes"
          rotulo="Mês"
          type="month"
          placeholder="AAAA-MM"
          value={mes}
          erro={erros.mes}
          onChange={(e) => {
            setMes(e.target.value);
            if (erros.mes) setErros((x) => ({ ...x, mes: undefined }));
          }}
        />
        <CampoValor
          id="digitado-valor"
          rotulo="Valor total no mês"
          placeholder="10.000,00"
          valor={valor}
          erro={erros.valor}
          aoValidar={(ok) => setValorInvalido(!ok)}
          aoMudar={(v) => {
            setValor(v);
            if (erros.valor) setErros((x) => ({ ...x, valor: undefined }));
          }}
        />
        <Selecao
          id="digitado-atividade"
          rotulo="O que foi vendido ou prestado"
          vazio="Escolha…"
          opcoes={opcoesAtividade(atividades)}
          valor={atividade}
          erro={erros.atividade}
          dica={escolhida ? `Exemplos: ${escolhida.exemplos}.` : undefined}
          aoMudar={(v) => {
            setAtividade(v);
            if (erros.atividade) setErros((x) => ({ ...x, atividade: undefined }));
          }}
        />
      </div>
      {temIss ? (
        <label className="opcao">
          <input type="checkbox" checked={issRetido} onChange={(e) => setIssRetido(e.target.checked)} />
          <span>O cliente reteve o ISS</span>
        </label>
      ) : null}
      <div className="linha-acoes">
        <Botao type="submit" variante="secundario">
          Adicionar valor
        </Botao>
      </div>
    </form>
  );
}
