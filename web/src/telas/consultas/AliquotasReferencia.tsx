// Reference rates of CBS (União) and IBS (estado and município) on a date. The município is chosen
// by name (or typed as the 7-digit IBGE code); a code that does not exist is refused here, because
// the official route answers 0% for any number (B11). Dates without an official rate (before 2026,
// or from 2027 while the Senate has not set them) get a plain explanation instead of the raw 404.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { anunciar } from '../../lib/anunciar';
import { api, ErroApi, mensagemDoErro } from '../../lib/api';
import { hoje } from '../../lib/datas';
import { dataBR, pctBR } from '../../lib/formato';
import { buscarTodosMunicipios } from '../../lib/referencia';
import type { AliquotaReferencia, Municipio } from '../../lib/tipos';
import { Aviso, Botao, CaixaFiscal, Campo, Combobox, GradeFiscal, Termo, type OpcaoCombobox } from '../../ui';
import { dataValida, mensagemSemAliquota } from './regras';

const DA = '/api/calculadora/dados-abertos';
const CODIGO_EXTERIOR = '9999999';

type MunicipioComUf = Municipio & { uf: string };

interface Linha {
  rotulo: string;
  /** reference rate (%) or null */
  valor: number | null;
  propria: number | null;
  forma: string | null;
  simulado: boolean;
  /** 404: no rate for the date */
  semAliquota: boolean;
  erro: string | null;
}

interface Resultado {
  data: string;
  municipio: string | null;
  linhas: Linha[];
}

const FORMAS: Record<string, string> = {
  SUBSTITUICAO: 'substitui a de referência',
  ACRESCIMO: 'somada à de referência',
  DECRESCIMO: 'descontada da de referência',
};

async function consultar(rotulo: string, caminho: string): Promise<Linha> {
  const base: Linha = { rotulo, valor: null, propria: null, forma: null, simulado: false, semAliquota: false, erro: null };
  try {
    const r = await api<AliquotaReferencia>(caminho);
    if (r.ok && r.body) {
      return {
        ...base,
        valor: r.body.aliquotaReferencia,
        propria: r.body.aliquotaPropria ?? null,
        forma: r.body.formaAplicacao ?? null,
        simulado: r.headers.get('x-warning-dados-simulados') != null,
      };
    }
    if (r.status === 404) return { ...base, semAliquota: true };
    return { ...base, erro: mensagemDoErro(r) };
  } catch (e) {
    return { ...base, erro: e instanceof ErroApi ? e.message : String(e) };
  }
}

export function AliquotasReferencia() {
  const [data, setData] = useState(hoje);
  const [erroData, setErroData] = useState<string | null>(null);
  const [municipio, setMunicipio] = useState<string | null>(null);
  const [erroMunicipio, setErroMunicipio] = useState<string | null>(null);
  const [municipios, setMunicipios] = useState<MunicipioComUf[] | null>(null);
  const [falhaLista, setFalhaLista] = useState<string | null>(null);
  const [vezLista, setVezLista] = useState(0);
  const [consultando, setConsultando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let ativo = true;
    setFalhaLista(null);
    buscarTodosMunicipios()
      // UF 99 "EX" (9999999, EXTERIOR) is the code invoices use for abroad, not a município
      .then((l) => ativo && setMunicipios(l.filter((m) => m.uf !== 'EX')))
      .catch((e: unknown) => ativo && setFalhaLista(e instanceof Error ? e.message : String(e)));
    return () => {
      ativo = false;
    };
  }, [vezLista]);

  const opcoes = useMemo<OpcaoCombobox[]>(() => (municipios ?? []).map((m) => ({ valor: String(m.codigo), rotulo: `${m.nome}/${m.uf}`, busca: String(m.codigo) })), [municipios]);
  const porCodigo = useMemo(() => new Map((municipios ?? []).map((m) => [String(m.codigo), m])), [municipios]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const dataOk = dataValida(data);
    setErroData(dataOk ? null : 'Escolha uma data válida, como 01/06/2026.');
    let escolhido: MunicipioComUf | null = null;
    let erroMun: string | null = null;
    if (municipio) {
      escolhido = porCodigo.get(municipio) ?? null;
      if (!escolhido && municipio === CODIGO_EXTERIOR) erroMun = 'O código 9999999 não é de um município: é o que as notas usam para o exterior. Digite o nome da cidade e escolha na lista.';
      else if (!escolhido && municipios) erroMun = `Não existe município com o código IBGE ${municipio}. Digite o nome da cidade e escolha na lista.`;
      if (!escolhido && !municipios && !/^\d{7}$/.test(municipio)) erroMun = 'Digite o código IBGE do município, com 7 dígitos.';
    }
    setErroMunicipio(erroMun);
    if (!dataOk || erroMun) {
      setResultado(null);
      document.getElementById(dataOk ? 'consulta-aliq-municipio' : 'consulta-aliq-data')?.focus();
      return;
    }

    const codigo = municipio ? Number(municipio) : null;
    const nomeMun = escolhido ? `${escolhido.nome}/${escolhido.uf}` : codigo ? `município ${codigo}` : null;
    const sigla = escolhido?.uf ?? null;
    setConsultando(true);
    let novo: Resultado;
    if (Number(data.slice(0, 4)) < 2026) {
      // no CBS/IBS before 2026: nothing to ask the server
      const vazia = (rotulo: string): Linha => ({ rotulo, valor: null, propria: null, forma: null, simulado: false, semAliquota: true, erro: null });
      novo = { data, municipio: nomeMun, linhas: [vazia('CBS (União)'), ...(codigo ? [vazia('IBS estadual'), vazia('IBS municipal')] : [])] };
    } else {
      const pedidos = [consultar('CBS (União)', `${DA}/aliquota-uniao?data=${data}`)];
      if (codigo) {
        pedidos.push(consultar(sigla ? `IBS estadual (${sigla})` : 'IBS estadual', `${DA}/aliquota-uf?codigoUf=${Math.floor(codigo / 100000)}&data=${data}`));
        pedidos.push(consultar(escolhido ? `IBS municipal (${escolhido.nome})` : 'IBS municipal', `${DA}/aliquota-municipio?codigoMunicipio=${codigo}&data=${data}`));
      }
      novo = { data, municipio: nomeMun, linhas: await Promise.all(pedidos) };
    }
    setConsultando(false);
    setResultado(novo);
    const achadas = novo.linhas.filter((l) => l.valor != null);
    anunciar(achadas.length ? achadas.map((l) => `${l.rotulo}: ${pctBR(l.valor, 4, 2)}`).join('; ') : mensagemSemAliquota(data));
    requestAnimationFrame(() => titulo.current?.focus());
  }

  const semNenhuma = resultado != null && resultado.linhas.every((l) => l.semAliquota);
  const alguma2026 = resultado != null && resultado.data.startsWith('2026') && resultado.linhas.some((l) => l.valor != null);

  return (
    <div className="pilha-larga">
      <p className="consulta-intro">
        Alíquotas de referência da <Termo id="cbs" /> (União) e do <Termo id="ibs" /> (estado e município) numa data. São elas que a calculadora usa
        quando a nota não traz outra.
      </p>
      <form className="consulta-form nao-imprimir" onSubmit={enviar} noValidate>
        <Campo id="consulta-aliq-data" rotulo="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} erro={erroData} obrigatorio classeCampo="consulta-campo-data" />
        <Combobox
          id="consulta-aliq-municipio"
          rotulo="Município"
          obrigatorio={false}
          opcoes={opcoes}
          valor={municipio}
          aoMudar={(v) => {
            setMunicipio(v);
            setErroMunicipio(null);
          }}
          carregando={!municipios && !falhaLista}
          placeholder="Digite o nome da cidade"
          dica="Pelo nome da cidade ou pelo código IBGE (7 dígitos). Sem município, mostramos só a CBS."
          erro={erroMunicipio}
          aceitarTexto={(t) => (/^[\d.\s-]+$/.test(t.trim()) && /\d/.test(t) ? t.replace(/\D/g, '') : null)}
          semResultado="Nenhuma cidade com esse nome. Confira a grafia ou digite o código IBGE."
          className="consulta-campo-municipio"
        />
        <div className="consulta-botoes">
          <Botao type="submit" ocupado={consultando} textoOcupado="Consultando…">
            Consultar alíquotas
          </Botao>
        </div>
      </form>
      {falhaLista ? (
        <Aviso
          tipo="alerta"
          compacto
          titulo="A lista de municípios não carregou."
          acoes={
            <Botao variante="secundario" tamanho="pequeno" onClick={() => setVezLista((v) => v + 1)}>
              Tentar de novo
            </Botao>
          }
        >
          {falhaLista} Enquanto isso, digite o código IBGE de 7 dígitos.
        </Aviso>
      ) : null}

      {resultado ? (
        <section className="pilha" aria-labelledby="consulta-aliq-titulo">
          <h2 id="consulta-aliq-titulo" ref={titulo} tabIndex={-1} className="consulta-titulo-resultado">
            Alíquotas em {dataBR(resultado.data)}
            {resultado.municipio ? ` · ${resultado.municipio}` : ''}
          </h2>
          {semNenhuma ? (
            <Aviso tipo="info" titulo="Sem alíquota oficial para esta data">
              {mensagemSemAliquota(resultado.data)}
            </Aviso>
          ) : (
            <GradeFiscal colunas={resultado.linhas.length} rotulo="Alíquotas de referência">
              {resultado.linhas.map((l) => (
                <CaixaFiscal
                  key={l.rotulo}
                  rotulo={l.rotulo}
                  numerico={l.valor != null}
                  destaque={l.valor != null}
                  valor={l.valor != null ? pctBR(l.valor, 4, 2) : l.semAliquota ? 'Sem alíquota oficial' : 'Não foi possível consultar'}
                  dica={
                    l.erro ??
                    (l.propria != null
                      ? `Alíquota própria: ${pctBR(l.propria, 4, 2)}${l.forma && FORMAS[l.forma] ? ` (${FORMAS[l.forma]})` : ''}.`
                      : l.simulado
                        ? 'Valor simulado na tabela oficial.'
                        : undefined)
                  }
                />
              ))}
            </GradeFiscal>
          )}
          {!semNenhuma && resultado.linhas.some((l) => l.semAliquota) ? <p className="dica">{mensagemSemAliquota(resultado.data)}</p> : null}
          {!resultado.municipio && !semNenhuma ? <p className="dica">Escolha o município para ver também o IBS do estado e do município.</p> : null}
          {alguma2026 ? (
            <p className="dica">
              Em 2026 a CBS (0,9%) e o IBS (0,1%) estão em fase de teste: aparecem na nota e são compensados com o PIS e a Cofins. A partir de 2027 as
              alíquotas são fixadas por resolução do Senado e por lei de cada estado e município.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
