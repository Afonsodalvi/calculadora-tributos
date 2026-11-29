// "Prefiro digitar uma operação": one operation without a file (date, document, município,
// NCM or NBS, classification, base). Same fields and rules as the old form, with real labels and
// the errors next to each field instead of alert().
import { useState, type FormEvent } from 'react';
import { anunciar } from '../../lib/anunciar';
import { hoje } from '../../lib/datas';
import { brl } from '../../lib/formato';
import { CLASSIFICACAO_PADRAO, operacaoDigitada } from '../../lib/regras/regular';
import type { OperacaoRegular } from '../../lib/tipos';
import { Aviso, Botao, Campo, CampoValor, Selecao, Termo } from '../../ui';
import { CampoClassificacao, CampoCodigo, CampoMunicipio } from './campos';

const DOCUMENTOS = [
  { valor: '55', rotulo: 'NF-e (mercadorias)' },
  { valor: '65', rotulo: 'NFC-e (venda ao consumidor)' },
  { valor: '91', rotulo: 'NFS-e (serviços)' },
];

interface Erros {
  municipio?: string;
  data?: string;
  codigo?: string;
  valor?: string;
}

export function FormularioManual({ proximoSeq, aoAdicionar }: { proximoSeq: number; aoAdicionar: (op: OperacaoRegular) => void }) {
  const [data, setData] = useState(hoje);
  const [tpDoc, setTpDoc] = useState('55');
  const [servico, setServico] = useState(false);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [cClassTrib, setCClassTrib] = useState<string | null>(null);
  const [municipio, setMunicipio] = useState<number | null>(null);
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [erros, setErros] = useState<Erros>({});
  const [adicionada, setAdicionada] = useState<string | null>(null);
  /** a field's error goes away as soon as the field changes */
  const limpar = (k: keyof Erros) => setErros((e) => (e[k] ? { ...e, [k]: undefined } : e));

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const novos: Erros = {};
    if (!municipio) novos.municipio = 'Escolha o município onde o IBS é devido.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) novos.data = 'Informe a data da operação.';
    if (codigo && codigo.length !== (servico ? 9 : 8)) novos.codigo = servico ? 'A NBS tem 9 dígitos.' : 'A NCM tem 8 dígitos.';
    if (!valor) novos.valor = 'Digite um valor como 10.000,00.';
    setErros(novos);
    const primeiro = (['municipio', 'data', 'codigo', 'valor'] as const).find((k) => novos[k]);
    if (primeiro) {
      document.getElementById(`reg-manual-${primeiro}`)?.focus();
      return;
    }
    const op = operacaoDigitada({
      seq: proximoSeq,
      data,
      tpDoc: Number(tpDoc) || null,
      municipio: municipio as number,
      servico,
      codigo,
      cClassTrib: cClassTrib ?? CLASSIFICACAO_PADRAO,
      valor,
      descricao: descricao.trim() || null,
    });
    aoAdicionar(op);
    const msg = `Operação digitada nº ${proximoSeq} adicionada à conferência: base de ${brl(valor)}.`;
    setAdicionada(msg);
    anunciar(msg);
    setValor('');
    setDescricao('');
    document.getElementById('reg-manual-valor')?.focus();
  };

  return (
    <form className="reg-manual-form" onSubmit={enviar} noValidate aria-label="Digitar uma operação">
      <div className="reg-manual-grade">
        <CampoMunicipio id="reg-manual-municipio" rotulo="Local onde o IBS é devido (município do destino)" valor={municipio}
          aoMudar={(v) => {
            setMunicipio(v);
            limpar('municipio');
          }}
          erro={erros.municipio}
          obrigatorio
        />
        <Campo id="reg-manual-data" type="date" rotulo="Data da operação" value={data} onChange={(e) => {
            setData(e.target.value);
            limpar('data');
          }}
          erro={erros.data}
          obrigatorio
        />
        <Selecao rotulo="Documento" valor={tpDoc} aoMudar={setTpDoc} opcoes={DOCUMENTOS} />
        <fieldset className="reg-natureza">
          <legend>O que foi vendido</legend>
          <label>
            <input type="radio" name="reg-natureza" checked={!servico} onChange={() => setServico(false)} /> Mercadoria (NCM)
          </label>
          <label>
            <input type="radio" name="reg-natureza" checked={servico} onChange={() => setServico(true)} /> Serviço (NBS)
          </label>
        </fieldset>
        <CampoCodigo
          id="reg-manual-codigo"
          rotulo={
            servico ? (
              <>
                Código <Termo id="nbs" />
              </>
            ) : (
              <>
                Código <Termo id="ncm" />
              </>
            )
          }
          valor={codigo}
          digitos={servico ? [9] : [8]}
          opcional
          aoMudar={(v) => {
            setCodigo(v);
            limpar('codigo');
          }}
          placeholder={servico ? '101011100' : '10063021'}
          erro={erros.codigo}
          mensagemInvalido={servico ? 'A NBS tem 9 dígitos.' : 'A NCM tem 8 dígitos.'}
        />
        <CampoClassificacao
          id="reg-manual-cclasstrib"
          rotulo={
            <>
              Classificação tributária (<Termo id="cclasstrib" />)
            </>
          }
          data={data}
          tpDoc={Number(tpDoc) || null}
          valor={cClassTrib}
          aoMudar={setCClassTrib}
          dica="Vazia: 000001 (tributação integral)."
        />
        <CampoValor id="reg-manual-valor" rotulo={<Termo id="base-de-calculo">Base de cálculo</Termo>} valor={valor}
          aoMudar={(v) => {
            setValor(v);
            limpar('valor');
          }}
          erro={erros.valor}
          obrigatorio
        />
        <Campo id="reg-manual-descricao" rotulo="Descrição" obrigatorio={false} maxLength={120} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </div>
      <div className="linha-acoes">
        <Botao type="submit" variante="secundario">
          Adicionar operação
        </Botao>
      </div>
      {adicionada ? (
        <Aviso tipo="sucesso" compacto>
          {adicionada}
        </Aviso>
      ) : null}
    </form>
  );
}
