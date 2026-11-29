// Result of one month: what is still missing (with a way to the field), the guide (GuiaDoMes) with
// the amount, the due date from the server (moved to the next business day, with the reason), the
// division by tribute, the account step by step with every subtraction, the invoices out of the
// calculation, and — from 2027, or as a simulation of the 2027 rules — the CBS and IBS inside the
// DAS next to the sum of the invoices' CBS and IBS from the official calculator (D8).
import { useState } from 'react';
import { vencimentoDas } from '../../lib/datas';
import { ehDecimal, somarLista } from '../../lib/decimal';
import { brl, capital, mesCurto, mesLongo, pctBR, plural } from '../../lib/formato';
import { traduzirMensagem } from '../../lib/mensagens';
import { TRIBUTOS } from '../../lib/regras/simples';
import type { AtividadeSimples, DadosMesEmpresa, DasMes, LinhaDas, MesSimples, ReformaMes, ResultadoNotaSimples, Tributo } from '../../lib/tipos';
import { Aviso, Botao, CaixaFiscal, Desatualizado, GradeFiscal, GuiaDoMes, Tabela, Termo } from '../../ui';
import { ehDeArquivo, type NotaGuardada } from './estado';
import {
  alvoDaMensagem,
  dasIncompleto,
  descreverNota,
  diferencaEmReais,
  mensagemComNota,
  nomeNota,
  passosDaLinha,
  pendenciasDeAcao,
  vigesimoDia,
  type SituacaoMesResultado,
} from './regras';

const ORDEM: Tributo[] = ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CBS', 'IBS', 'CPP', 'ICMS', 'IPI', 'ISS'];

const SITUACOES: [keyof LinhaDas['flags'], string][] = [
  ['issRetido', 'ISS retido pelo cliente'],
  ['issForaDoSimples', 'ISS recolhido fora do Simples'],
  ['issNaoIncide', 'ISS não incide'],
  ['issIsento', 'ISS isento'],
  ['icmsSt', 'ICMS por substituição tributária'],
  ['exportacao', 'exportação'],
];

export const idTituloMes = (mes: string): string => `resultado-${mes}-titulo`;

function TributosDaLinha({ l }: { l: LinhaDas }) {
  const linhas = ORDEM.filter((t) => l.tributos[t]).map((t) => ({ t, ...(l.tributos[t] as { percentual: string; valor: string }) }));
  if (!linhas.length) return null;
  return (
    <Tabela
      legenda={`Divisão de ${l.atividadeNome}`}
      linhas={linhas}
      chave={(x) => x.t}
      colunas={[
        { id: 't', titulo: 'Tributo', principal: true, celula: (x) => TRIBUTOS[x.t] },
        { id: 'p', titulo: 'Percentual da receita', alinhar: 'fim', celula: (x) => pctBR(x.percentual, 6, 2) },
        { id: 'v', titulo: 'Valor', alinhar: 'fim', celula: (x) => brl(x.valor) },
      ]}
      rodape={
        <tr>
          <th scope="row">Total desta receita</th>
          <td className="numero-col">{pctBR(l.aliquotaAplicada, 6, 2)}</td>
          <td className="numero-col">{brl(l.total)}</td>
        </tr>
      }
    />
  );
}

function ContaDaLinha({ l, dados, atividade }: { l: LinhaDas; dados: DadosMesEmpresa | undefined; atividade: AtividadeSimples | undefined }) {
  const situacao = SITUACOES.filter(([k]) => l.flags?.[k]).map(([, t]) => t);
  return (
    <section className="conta-linha">
      <h5>
        {l.atividadeNome}: <span className="numero">{brl(l.receita)}</span>
      </h5>
      <p className="dica">
        {plural(l.notas.length, 'nota', 'notas')}
        {situacao.length ? ` · ${situacao.join(', ')}` : ''}
      </p>
      <ol className="passos">
        {passosDaLinha(l, dados, atividade).map((p, i) => (
          <li key={i} className={`passo passo-${p.tipo}`}>
            {p.texto}
          </li>
        ))}
      </ol>
      <TributosDaLinha l={l} />
    </section>
  );
}

function ContaDoMes({ das, dados, atividades }: { das: DasMes; dados: DadosMesEmpresa | undefined; atividades: Map<string, AtividadeSimples> }) {
  return (
    <details className="conta-mes">
      <summary>Como chegamos nesse valor</summary>
      <div className="conta-corpo">
        <p className="dica">
          Com o <Termo id="rbt12" /> de {brl(dados?.rbt12)}, a <Termo id="faixa" /> de cada <Termo id="anexo" /> dá a <Termo id="aliquota-efetiva" />. Cada receita do mês (por atividade e
          situação) tem a sua conta.
        </p>
        {das.linhas.map((l, i) => (
          <ContaDaLinha key={`${l.atividade}-${i}`} l={l} dados={dados} atividade={atividades.get(l.atividade)} />
        ))}
        {das.linhas.length > 1 ? (
          <p className="conta-total">
            DAS do mês = soma das {das.linhas.length} contas = <strong className="numero">{brl(das.total)}</strong>
          </p>
        ) : null}
      </div>
    </details>
  );
}

const valorOficial = (x: ResultadoNotaSimples, campo: 'vCBSSNtot' | 'vIBSSNtot' | 'vRBSNtot'): string | null => {
  const v = x.resposta.total?.[campo];
  return x.status === 200 && v != null && ehDecimal(v) ? String(v) : null;
};

function NotasDaReforma({ resultados, notasPorId }: { resultados: ResultadoNotaSimples[]; notasPorId: Map<string, NotaGuardada> }) {
  const numero = (x: ResultadoNotaSimples) => {
    const n = notasPorId.get(x.nota);
    return n && ehDeArquivo(n) ? String(n.numero ?? '') : '';
  };
  const linhas = [...resultados].sort((a, b) => numero(a).localeCompare(numero(b), 'pt-BR', { numeric: true }));
  const aliquota = (x: ResultadoNotaSimples, campo: 'pCBSSN' | 'pIBSSN') => {
    const objs = x.resposta.objetos ?? [];
    if (objs.length > 1) return 'por item';
    const v = objs[0]?.tribCalc?.[campo];
    return v != null && ehDecimal(v) ? pctBR(v, 6, 2) : '—';
  };
  const problema = (x: ResultadoNotaSimples): string | null => {
    if (x.status !== 200) return (x.resposta.errors ?? []).map((e) => [e.code, e.detail].filter(Boolean).join(': ')).join(' ') || x.resposta.detail || `A calculadora oficial respondeu ${x.status}.`;
    const t = (x.resposta.objetos ?? [])
      .filter((o) => o.estadoItem && o.estadoItem !== 'CALCULADO')
      .map((o) => o.motivoEstado?.descricao ?? (o.erros ?? []).map((e) => [e.code, e.detail].filter(Boolean).join(': ')).join(' '))
      .filter(Boolean)
      .join(' ');
    return t || null;
  };
  const total = (campo: 'vCBSSNtot' | 'vIBSSNtot' | 'vRBSNtot') => somarLista(linhas.map((x) => valorOficial(x, campo)));
  return (
    <Tabela
      legenda="CBS e IBS de cada nota (calculadora oficial)"
      legendaVisivel
      linhas={linhas}
      chave={(x) => x.nota}
      colunas={[
        {
          id: 'nota',
          titulo: 'Nota',
          principal: true,
          celula: (x) => {
            const n = notasPorId.get(x.nota);
            const p = problema(x);
            return (
              <>
                <span>{n ? nomeNota(n) : x.nota}</span>
                {n && ehDeArquivo(n) && n.tomador?.nome ? <span className="nota-sub">Para {n.tomador.nome}</span> : null}
                {p ? <span className="nota-aviso">{traduzirMensagem(p)}</span> : null}
              </>
            );
          },
        },
        { id: 'base', titulo: 'Receita (base)', alinhar: 'fim', celula: (x) => brl(valorOficial(x, 'vRBSNtot')) },
        { id: 'pcbs', titulo: 'Alíq. CBS', alinhar: 'fim', celula: (x) => aliquota(x, 'pCBSSN') },
        { id: 'cbs', titulo: 'CBS', alinhar: 'fim', celula: (x) => brl(valorOficial(x, 'vCBSSNtot')) },
        { id: 'pibs', titulo: 'Alíq. IBS', alinhar: 'fim', celula: (x) => aliquota(x, 'pIBSSN') },
        { id: 'ibs', titulo: 'IBS', alinhar: 'fim', celula: (x) => brl(valorOficial(x, 'vIBSSNtot')) },
      ]}
      rodape={
        <tr>
          <th scope="row">Total das notas</th>
          <td className="numero-col">{brl(total('vRBSNtot'))}</td>
          <td />
          <td className="numero-col">{brl(total('vCBSSNtot'))}</td>
          <td />
          <td className="numero-col">{brl(total('vIBSSNtot'))}</td>
        </tr>
      }
    />
  );
}

function Reforma({ mes, r, das, notasPorId, enxuto }: { mes: string; r: ReformaMes; das: DasMes | undefined; notasPorId: Map<string, NotaGuardada>; enxuto: boolean }) {
  const [verJson, setVerJson] = useState(false);
  const dasR = r.das ?? das;
  const of = r.oficial;
  const ano = r.competenciaCalculo.slice(0, 4);
  const idTitulo = `reforma-${mes}-titulo`;
  const cbsDas = dasR?.porTributo.CBS ?? '0.00';
  const ibsDas = dasR?.porTributo.IBS ?? '0.00';
  const comparacao = of
    ? [
        { t: 'CBS', das: cbsDas, notas: of.total.vCBSSN },
        { t: 'IBS', das: ibsDas, notas: of.total.vIBSSN },
      ]
    : [];
  return (
    <section className="reforma" aria-labelledby={idTitulo}>
      <div className="reforma-cabeca">
        <h4 id={idTitulo}>
          <Termo id="cbs" /> e <Termo id="ibs" /> da Reforma Tributária
        </h4>
        {r.simulacao ? <span className="selo-simulacao">Simulação com as regras de {ano}</span> : null}
      </div>
      {r.erro ? (
        <Aviso tipo="erro" titulo="Não foi possível calcular a CBS e o IBS deste mês">
          {traduzirMensagem(r.erro)}
        </Aviso>
      ) : (
        <>
          <p>
            {r.simulacao
              ? `Em ${ano} o PIS e a Cofins do DAS viram CBS, e entra uma pequena parcela de IBS. Com o mesmo faturamento e o mesmo RBT12, este mês ficaria assim:`
              : 'A partir de 2027 a CBS ocupa o lugar do PIS e da Cofins dentro do DAS, e o IBS vai crescendo à medida que o ICMS e o ISS diminuem.'}
          </p>
          <GradeFiscal colunas={r.simulacao && das ? 4 : 3}>
            {r.simulacao && das ? <CaixaFiscal rotulo="DAS deste mês" valor={brl(das.total)} numerico /> : null}
            <CaixaFiscal
              rotulo={r.simulacao ? `DAS com as regras de ${ano}` : 'DAS do mês'}
              valor={brl(dasR?.total)}
              numerico
              destaque
              dica={r.simulacao && das && dasR ? `${capital(diferencaEmReais(dasR.total, das.total).texto)} que o DAS deste mês` : undefined}
            />
            <CaixaFiscal rotulo="CBS dentro do DAS" valor={brl(cbsDas)} numerico />
            <CaixaFiscal rotulo="IBS dentro do DAS" valor={brl(ibsDas)} numerico />
          </GradeFiscal>

          {of ? (
            <div className="comparacao-notas">
              <Tabela
                legenda="CBS e IBS: dentro do DAS e somados nas notas"
                legendaVisivel
                linhas={comparacao}
                chave={(x) => x.t}
                colunas={[
                  { id: 't', titulo: 'Tributo', principal: true, celula: (x) => x.t },
                  { id: 'das', titulo: 'Dentro do DAS', alinhar: 'fim', celula: (x) => brl(x.das) },
                  { id: 'notas', titulo: 'Soma das notas', alinhar: 'fim', celula: (x) => brl(x.notas) },
                  { id: 'dif', titulo: 'Diferença', alinhar: 'fim', celula: (x) => diferencaEmReais(x.das, x.notas).texto.replace('a mais', 'a mais no DAS').replace('a menos', 'a menos no DAS') },
                ]}
              />
              <p className="dica">
                A CBS e o IBS de cada nota vêm da calculadora oficial da Receita Federal: é o valor destacado no documento fiscal, que o seu cliente pode usar como crédito. O DAS aplica a
                alíquota à receita do mês inteiro, e na NFS-e a alíquota é arredondada para 2 casas antes da conta; por isso as duas somas podem ser diferentes. O que a empresa paga é o DAS.
              </p>
            </div>
          ) : null}

          {r.simulacao && dasR ? (
            <details className="reforma-divisao">
              <summary>Ver a divisão completa do DAS de {ano}</summary>
              <Tabela
                legenda={`Divisão do DAS com as regras de ${ano}`}
                linhas={ORDEM.filter((t) => dasR.porTributo[t] && Number(dasR.porTributo[t]) > 0)}
                chave={(t) => t}
                colunas={[
                  { id: 't', titulo: 'Tributo', principal: true, celula: (t) => TRIBUTOS[t] },
                  { id: 'v', titulo: 'Valor', alinhar: 'fim', celula: (t) => brl(dasR.porTributo[t]) },
                ]}
                rodape={
                  <tr>
                    <th scope="row">Total do DAS</th>
                    <td className="numero-col">{brl(dasR.total)}</td>
                  </tr>
                }
              />
            </details>
          ) : null}

          {of ? <NotasDaReforma resultados={of.resultados} notasPorId={notasPorId} /> : null}

          {of && !enxuto ? (
            <details className="reforma-json nao-imprimir" onToggle={(e) => setVerJson((e.target as HTMLDetailsElement).open)}>
              <summary>Ver a requisição e a resposta da calculadora oficial</summary>
              {verJson ? (
                <div className="json-bloco">
                  <p>Linha de alíquotas efetivas da empresa (o que o PGDAS-D informa à calculadora):</p>
                  <pre className="json">{JSON.stringify(of.linhaAliquotas, null, 2)}</pre>
                  {of.resultados.map((x) => {
                    const n = notasPorId.get(x.nota);
                    return (
                      <div key={x.nota}>
                        <p>
                          {n ? capital(descreverNota(n)) : x.nota}: POST /api/calculadora/observabilidade/simples-nacional/nao-assistido (HTTP {x.status})
                        </p>
                        <pre className="json">{JSON.stringify({ requisicao: x.requisicao, resposta: x.resposta }, null, 2)}</pre>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </details>
          ) : of ? (
            <p className="dica nao-imprimir">Para ver a requisição e a resposta completas da calculadora oficial, calcule de novo.</p>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * The months the server could not calculate, in one box (a year of pending months would otherwise
 * push the guides far down). The same missing item is said once, followed by its months; each
 * month goes to its field.
 */
export function MesesSemDas({ meses, focar, aoRecalcular }: { meses: MesSimples[]; focar: (id: string) => void; aoRecalcular: () => void }) {
  if (!meses.length) return null;
  const porPendencia = new Map<string, MesSimples[]>();
  for (const m of meses) {
    const acoes = pendenciasDeAcao(m);
    for (const p of acoes.length ? acoes : ['A calculadora não devolveu o DAS deste mês.']) porPendencia.set(p, [...(porPendencia.get(p) ?? []), m]);
  }
  const comId = new Set<string>(); // each month's anchor (idTituloMes) appears once
  return (
    <Aviso tipo="alerta" titulo={meses.length === 1 ? `${capital(mesLongo(meses[0]?.competencia))} ficou sem DAS` : `${meses.length} meses ficaram sem DAS`}>
      <ul className="lista-sem-das">
        {[...porPendencia.entries()].map(([p, lista]) => (
          <li key={p}>
            <span>{p}</span>
            <span className="meses-da-pendencia">
              {lista.map((m) => {
                const alvo = alvoDaMensagem(p, m.competencia);
                const id = comId.has(m.competencia) ? undefined : idTituloMes(m.competencia);
                comId.add(m.competencia);
                return alvo ? (
                  <button key={m.competencia} id={id} type="button" className="link-acao" aria-label={`Ir para o campo de ${mesLongo(m.competencia)}`} onClick={() => focar(alvo)}>
                    {mesCurto(m.competencia)}
                  </button>
                ) : (
                  <span key={m.competencia} id={id} tabIndex={-1}>
                    {mesCurto(m.competencia)}
                  </span>
                );
              })}
            </span>
          </li>
        ))}
        {meses.some((m) => m.foraDoCalculo.length) ? (
          <li>
            <span>Notas fora do cálculo nesses meses: {plural(meses.reduce((s, m) => s + m.foraDoCalculo.length, 0), 'nota', 'notas')}.</span>
          </li>
        ) : null}
      </ul>
      <div className="linha-acoes nao-imprimir">
        <span className="dica">Depois de completar os dados, calcule de novo.</span>
        <Botao variante="secundario" tamanho="pequeno" onClick={aoRecalcular}>
          Calcular de novo
        </Botao>
      </div>
    </Aviso>
  );
}

export interface ResultadoMesProps {
  mes: MesSimples;
  situacao: SituacaoMesResultado;
  dados: DadosMesEmpresa | undefined;
  notasPorId: Map<string, NotaGuardada>;
  atividades: Map<string, AtividadeSimples>;
  enxuto: boolean;
  aoRecalcular: () => void;
  focar: (id: string) => void;
}

export function ResultadoMes({ mes: m, situacao, dados, notasPorId, atividades, enxuto, aoRecalcular, focar }: ResultadoMesProps) {
  const acoes = pendenciasDeAcao(m);
  const venc = m.vencimento ?? (() => {
    const v = vencimentoDas(m.competencia);
    return { data: v.data, ajustado: v.ajustado, motivo: null };
  })();
  const das = m.das;
  return (
    <article className="mes-resultado" aria-label={`Resultado de ${mesLongo(m.competencia)}`}>
      <div className="mes-resultado-cabeca">
        <h3 id={idTituloMes(m.competencia)} tabIndex={-1}>
          {capital(mesLongo(m.competencia))}
        </h3>
        {situacao === 'desatualizado' && !das ? <Desatualizado aoRecalcular={aoRecalcular} /> : null}
      </div>

      {situacao === 'guardado' ? (
        <Aviso tipo="info" compacto>
          As notas deste mês saíram da lista depois do cálculo. Este resultado continua guardado no histórico (tela Meses) até o mês ser calculado de novo.
        </Aviso>
      ) : null}

      {acoes.length ? (
        <Aviso tipo="alerta" titulo={acoes.length === 1 ? 'Falta 1 coisa para calcular este mês' : `Faltam ${acoes.length} coisas para calcular este mês`}>
          <ul className="lista-pendencias">
            {acoes.map((p, i) => {
              const alvo = alvoDaMensagem(p, m.competencia);
              return (
                <li key={i}>
                  {p}{' '}
                  {alvo ? (
                    <button type="button" className="link-acao nao-imprimir" onClick={() => focar(alvo)}>
                      Ir para o campo
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Aviso>
      ) : null}

      {das ? (
        <>
          <GuiaDoMes
            titulo="DAS do Simples Nacional"
            nivel={4}
            competencia={m.competencia}
            vencimento={{ data: venc.data, ajustado: venc.ajustado, original: vigesimoDia(m.competencia) }}
            valor={das.total}
            revelar
            aviso={
              dasIncompleto(m) ? (
                <Aviso tipo="alerta" compacto>
                  {das.notasNaoCalculadas?.length
                    ? `Total incompleto: ${plural(das.notasNaoCalculadas.length, 'nota não entrou', 'notas não entraram')} na conta. Resolva o que falta acima e calcule de novo.`
                    : 'Total incompleto: alguma nota não entrou na conta. Resolva o que falta acima e calcule de novo.'}
                </Aviso>
              ) : null
            }
            desatualizado={situacao === 'desatualizado' ? <Desatualizado aoRecalcular={aoRecalcular} /> : null}
            caixas={[
              { rotulo: 'Faturamento do mês', valor: brl(das.receita), numerico: true },
              ...(Number(das.naoTributavel) > 0 ? [{ rotulo: 'Fora da receita (não tributável)', valor: brl(das.naoTributavel), numerico: true }] : []),
              { rotulo: 'Alíquota efetiva média', valor: das.aliquotaMedia ? pctBR(das.aliquotaMedia, 2) : '—', numerico: true },
              { rotulo: 'Notas no cálculo', valor: String(m.notas.length), numerico: true },
            ]}
            divisao={Object.entries(das.porTributo).map(([t, v]) => ({ chave: t, rotulo: TRIBUTOS[t as Tributo] ?? t, valor: v ?? '0' }))}
          />
          {venc.ajustado && venc.motivo ? (
            <Aviso tipo="info" compacto titulo="Por que o vencimento não é dia 20">
              {venc.motivo}
            </Aviso>
          ) : null}
        </>
      ) : null}

      {m.foraDoCalculo.length ? (
        <Aviso tipo="info" compacto titulo={plural(m.foraDoCalculo.length, 'nota deste mês ficou fora do cálculo', 'notas deste mês ficaram fora do cálculo')}>
          <ul className="lista-fora">
            {m.foraDoCalculo.map((f) => (
              <li key={f.nota}>{mensagemComNota(f.motivo, notasPorId.get(f.nota))}</li>
            ))}
          </ul>
        </Aviso>
      ) : null}

      {das ? <ContaDoMes das={das} dados={dados} atividades={atividades} /> : null}
      {m.reforma ? <Reforma mes={m.competencia} r={m.reforma} das={das} notasPorId={notasPorId} enxuto={enxuto} /> : null}

      {situacao === 'desatualizado' ? (
        <p className="dica nao-imprimir">
          Os dados deste mês mudaram depois do cálculo.{' '}
          <Botao variante="discreto" tamanho="pequeno" onClick={aoRecalcular}>
            Calcular de novo
          </Botao>
        </p>
      ) : null}
    </article>
  );
}
