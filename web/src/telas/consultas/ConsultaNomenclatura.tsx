// NCM (8 digits, goods) or NBS (9 digits, services) on a date: the official description at each
// level and whether the Imposto Seletivo applies. The length is checked before asking the server.
import { useRef, useState, type FormEvent } from 'react';
import { anunciar } from '../../lib/anunciar';
import { api, ErroApi, mensagemDoErro } from '../../lib/api';
import { hoje } from '../../lib/datas';
import { dataBR, nbsFmt, ncmFmt, numeroBR, pctBR } from '../../lib/formato';
import type { NbsDadosAbertos, NcmDadosAbertos } from '../../lib/tipos';
import { Aviso, Botao, Campo, Termo } from '../../ui';
import { dataValida, lerCodigoNomenclatura } from './regras';

const DA = '/api/calculadora/dados-abertos';

const NIVEIS_NCM: [keyof NcmDadosAbertos, string][] = [
  ['capitulo', 'Capítulo'],
  ['posicao', 'Posição'],
  ['subposicao', 'Subposição'],
  ['item', 'Item'],
  ['subitem', 'Subitem'],
];
const NIVEIS_NBS: [keyof NbsDadosAbertos, string][] = [
  ['capitulo', 'Capítulo'],
  ['posicao', 'Posição'],
  ['subposicao1', 'Subposição'],
  ['subposicao2', 'Subposição (2º nível)'],
  ['item', 'Item'],
];

type Saida =
  | { tipo: 'ncm' | 'nbs'; codigo: string; data: string; corpo: Record<string, unknown>; simulado: boolean }
  | { tipo: 'ncm' | 'nbs'; codigo: string; data: string; erro: string; naoEncontrado: boolean };

export function ConsultaNomenclatura() {
  const [codigo, setCodigo] = useState('');
  const [erroCodigo, setErroCodigo] = useState<string | null>(null);
  const [data, setData] = useState(hoje);
  const [erroData, setErroData] = useState<string | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [saida, setSaida] = useState<Saida | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const lido = lerCodigoNomenclatura(codigo);
    const dataOk = dataValida(data);
    setErroCodigo('erro' in lido ? lido.erro : null);
    setErroData(dataOk ? null : 'Escolha uma data válida, como 01/06/2026.');
    if ('erro' in lido) {
      document.getElementById('consulta-codigo-nomenclatura')?.focus();
      return;
    }
    if (!dataOk) {
      document.getElementById('consulta-nom-data')?.focus();
      return;
    }
    setConsultando(true);
    const { tipo, codigo: cod } = lido;
    let nova: Saida;
    try {
      const r = await api<Record<string, unknown>>(`${DA}/${tipo}?${tipo}=${cod}&data=${data}`);
      if (r.ok && r.body) nova = { tipo, codigo: cod, data, corpo: r.body, simulado: r.headers.get('x-warning-dados-simulados') != null };
      else if (r.status === 404) {
        const fmt = tipo === 'ncm' ? `NCM ${ncmFmt(cod)}` : `NBS ${nbsFmt(cod)}`;
        nova = { tipo, codigo: cod, data, naoEncontrado: true, erro: `Não encontramos o ${fmt} vigente em ${dataBR(data)}. Confira o código na nota ou tente outra data.` };
      } else nova = { tipo, codigo: cod, data, naoEncontrado: false, erro: mensagemDoErro(r) };
    } catch (err) {
      nova = { tipo, codigo: cod, data, naoEncontrado: false, erro: err instanceof ErroApi ? err.message : String(err) };
    }
    setConsultando(false);
    setSaida(nova);
    const nome = `${tipo.toUpperCase()} ${tipo === 'ncm' ? ncmFmt(cod) : nbsFmt(cod)}`;
    anunciar('erro' in nova ? nova.erro : `${nome}: ${(nova.corpo.tributadoPeloImpostoSeletivo as boolean) ? 'sujeito' : 'não sujeito'} ao Imposto Seletivo.`);
    requestAnimationFrame(() => titulo.current?.focus());
  }

  return (
    <div className="pilha-larga">
      <p className="consulta-intro">
        A descrição oficial de um <Termo id="ncm" /> (mercadoria) ou de uma <Termo id="nbs" /> (serviço) e se o item paga o <Termo id="is">Imposto Seletivo</Termo>.
      </p>
      <form className="consulta-form nao-imprimir" onSubmit={enviar} noValidate>
        <Campo
          id="consulta-codigo-nomenclatura"
          rotulo="Código"
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value);
            if (erroCodigo) setErroCodigo(null);
          }}
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder="1006.30.21 ou 1.0101.11.00"
          dica="NCM tem 8 dígitos (mercadorias); NBS tem 9 (serviços). Pode digitar com ou sem pontos."
          erro={erroCodigo}
          obrigatorio
          classeCampo="consulta-campo-codigo"
        />
        <Campo id="consulta-nom-data" rotulo="Vigente em" type="date" value={data} onChange={(e) => setData(e.target.value)} erro={erroData} obrigatorio classeCampo="consulta-campo-data" />
        <div className="consulta-botoes">
          <Botao type="submit" ocupado={consultando} textoOcupado="Consultando…">
            Consultar
          </Botao>
        </div>
      </form>

      {saida ? (
        <section className="pilha" aria-labelledby="consulta-nom-titulo">
          <h2 id="consulta-nom-titulo" ref={titulo} tabIndex={-1} className="consulta-titulo-resultado">
            {saida.tipo.toUpperCase()} <span className="numero">{saida.tipo === 'ncm' ? ncmFmt(saida.codigo) : nbsFmt(saida.codigo)}</span>
            <span className="consulta-titulo-data"> · vigente em {dataBR(saida.data)}</span>
          </h2>
          {'erro' in saida ? (
            <Aviso tipo={saida.naoEncontrado ? 'alerta' : 'erro'}>{saida.erro}</Aviso>
          ) : (
            <ResultadoNomenclatura tipo={saida.tipo} corpo={saida.corpo} simulado={saida.simulado} />
          )}
        </section>
      ) : null}
    </div>
  );
}

function ResultadoNomenclatura({ tipo, corpo, simulado }: { tipo: 'ncm' | 'nbs'; corpo: Record<string, unknown>; simulado: boolean }) {
  const niveis = (tipo === 'ncm' ? NIVEIS_NCM : NIVEIS_NBS).filter(([k]) => typeof corpo[k] === 'string' && corpo[k]);
  const is = Boolean(corpo.tributadoPeloImpostoSeletivo);
  // the official answer leaves out a rate whose value is still undefined (null) but keeps the flags
  const numero = (v: unknown): number | string | null => (typeof v === 'number' || typeof v === 'string' ? v : null);
  const adValorem = numero(corpo.aliquotaAdValorem);
  const adRem = numero(corpo.aliquotaAdRem);
  const temAdValorem = Boolean(corpo.temAliquotaAdValorem) || adValorem != null;
  const temAdRem = Boolean(corpo.temAliquotaAdRem) || adRem != null;
  const unidade = typeof corpo.unidade === 'string' ? corpo.unidade : null;
  return (
    <div className="pilha">
      {niveis.length ? (
        <dl className="consulta-hierarquia">
          {niveis.map(([k, rotulo]) => (
            <div key={k}>
              <dt>{rotulo}</dt>
              <dd>{String(corpo[k])}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="dica">A tabela oficial não traz descrição para este código.</p>
      )}
      {is ? (
        <Aviso tipo="alerta" titulo="Sujeito ao Imposto Seletivo">
          {temAdValorem ? (
            <p>
              Alíquota sobre o valor (ad valorem): {adValorem != null ? pctBR(adValorem, 4, 2) : 'ainda não fixada na tabela oficial'}.
            </p>
          ) : null}
          {temAdRem ? (
            <p>
              Valor por unidade (ad rem):{' '}
              {adRem != null ? `R$ ${numeroBR(adRem, 2)}${unidade ? ` por ${unidade}` : ''}` : 'ainda não fixado na tabela oficial'}.
            </p>
          ) : null}
          {adValorem == null && adRem == null ? <p>Enquanto a alíquota não for fixada, informe-a no cálculo do regime regular.</p> : null}
          {simulado ? <p>A tabela oficial marca os dados de 2027 em diante como simulados.</p> : null}
        </Aviso>
      ) : (
        <Aviso tipo="sucesso" compacto>
          Não sujeito ao Imposto Seletivo.
        </Aviso>
      )}
    </div>
  );
}
