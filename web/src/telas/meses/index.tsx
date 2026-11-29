// Tela "Meses" (#/meses, #/meses?ano=2026): the year of the current company, month by month. It only
// READS the saved states 'simples' and 'regular' (never writes them) and shows the month summaries
// those screens keep (lib/historico.ts): situação, receita, amount due, DAS due date, difference with
// the previous month and with the reform simulation, year totals, CSV and print. Each row opens the
// month in its calculation screen (#/simples?competencia=AAAA-MM).
import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { anunciar } from '../../lib/anunciar';
import { api, ErroApi, mensagemDoErro } from '../../lib/api';
import { baixarCsv, nomeDeArquivo } from '../../lib/csv';
import { mesAtual, somarMeses } from '../../lib/datas';
import { paraNumero } from '../../lib/decimal';
import { useEmpresas } from '../../lib/empresas';
import { brl, capital, dataBR, dataHoraBR, mesLongo, plural } from '../../lib/formato';
import { lerHistorico, type Historico } from '../../lib/historico';
import { imprimir } from '../../lib/imprimir';
import { hrefDe, navegar, useRota } from '../../lib/rota';
import type { Empresa, EstadoSalvo, Regime } from '../../lib/tipos';
import { useCarregar } from '../../lib/useCarregar';
import { Aviso, Botao, BotaoLink, CabecalhoTela, CaixaFiscal, Carregando, EstadoVazio, GradeFiscal, Selecao, Tabela, type ColunaTabela } from '../../ui';
import {
  anoInicial,
  anosDisponiveis,
  COLUNAS_CSV,
  linhasCsv,
  linhasDoAno,
  mesesParaResolver,
  motivoParaResolver,
  negar,
  regimesVisiveis,
  ROTULO_SITUACAO,
  sinal,
  totaisDoAno,
  type LinhaMes,
  type SituacaoLinha,
} from './regras';
import './meses.css';

type Historicos = Record<Regime, Historico | null>;

/** Saved state of a screen ('simples' or 'regular'); null when nothing was saved yet. Read only. */
async function lerEstado(empresaId: string, chave: Regime, signal: AbortSignal): Promise<unknown> {
  const r = await api<EstadoSalvo<unknown>>(`/api/dados/empresas/${encodeURIComponent(empresaId)}/estado/${chave}`, { signal });
  if (r.ok) return r.body?.dados ?? null;
  if (r.status === 404) return null; // "Nada salvo ainda."
  throw new ErroApi('http', mensagemDoErro(r), r.status, r.body);
}

const TITULO_REGIME: Record<Regime, string> = { simples: 'Simples Nacional', regular: 'Regime regular' };
const LUGAR: Record<Regime, string> ={ simples: 'no Simples Nacional', regular: 'no regime regular' };
const ACAO_CALCULAR: Record<Regime, string> = { simples: 'Calcular o DAS de um mês', regular: 'Calcular a CBS e o IBS de um mês' };
const ORDEM_SITUACAO: Record<SituacaoLinha, number> = { pendente: 0, desatualizado: 1, calculado: 2, 'so-fora': 3, 'sem-notas': 4 };

export default function TelaMeses() {
  const { atual } = useEmpresas();
  if (!atual) return <Carregando>Abrindo a empresa…</Carregando>;
  return <Meses empresa={atual} />;
}

function Meses({ empresa }: { empresa: Empresa }) {
  const rota = useRota();
  const raiz = useRef<HTMLDivElement>(null);
  const mes = mesAtual();

  const carga = useCarregar<Historicos>(
    async (sinal) => {
      const [simples, regular] = await Promise.all([lerEstado(empresa.id, 'simples', sinal), lerEstado(empresa.id, 'regular', sinal)]);
      return { simples: lerHistorico(simples), regular: lerHistorico(regular) };
    },
    [empresa.id],
  );
  const { recarregar } = carga;

  // The screen that was open before may still be sending its last change (it saves as it closes):
  // read once more shortly after opening, and again whenever the tab comes back to the front.
  useEffect(() => {
    const t = setTimeout(recarregar, 1500);
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') recarregar();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [recarregar]);

  const historicos = carga.dados;
  const lista = useMemo(() => (historicos ? [historicos.simples, historicos.regular] : []), [historicos]);
  const anos = useMemo(() => anosDisponiveis(lista, mes), [lista, mes]);
  const ano = anoInicial(rota.busca.get('ano'), lista, mes);
  const regimes = historicos ? regimesVisiveis(empresa.regime, historicos, ano) : [empresa.regime];
  const linhas = useMemo(() => {
    const out = {} as Record<Regime, LinhaMes[]>;
    for (const r of ['simples', 'regular'] as const) out[r] = linhasDoAno(historicos?.[r], ano, r, mes);
    return out;
  }, [historicos, ano, mes]);
  const temDados = lista.some((h) => (h?.meses.length ?? 0) > 0);

  const mudarAno = useCallback((a: number) => {
    navegar(hrefDe('meses', [], { ano: String(a) }), { substituir: true });
    anunciar(`Mostrando ${a}.`);
  }, []);

  function baixarPlanilha() {
    const nome = `meses-${nomeDeArquivo(empresa.nome)}-${ano}.csv`;
    baixarCsv(nome, COLUNAS_CSV, regimes.flatMap((r) => linhasCsv(r, ano, linhas[r])));
    anunciar(`Planilha ${nome} baixada.`);
  }

  let corpo;
  if (!historicos) {
    corpo = carga.erro ? (
      <Aviso
        tipo="erro"
        anunciar
        titulo="Não foi possível abrir os meses salvos."
        acoes={
          <Botao variante="secundario" onClick={recarregar}>
            Tentar de novo
          </Botao>
        }
      >
        {carga.erro}
      </Aviso>
    ) : (
      <Carregando>Abrindo os meses salvos…</Carregando>
    );
  } else if (!temDados) {
    corpo = (
      <EstadoVazio
        nivel={2}
        titulo="Nenhum mês calculado ainda"
        acao={
          <BotaoLink variante="primario" href={hrefDe(empresa.regime)}>
            {ACAO_CALCULAR[empresa.regime]}
          </BotaoLink>
        }
      >
        Aqui aparece o ano de {empresa.nome} mês a mês: o que já foi calculado, o que está pendente e quanto mudou de um mês para o outro. A tela se
        preenche sozinha quando você calcula um mês {LUGAR[empresa.regime]}.
      </EstadoVazio>
    );
  } else {
    corpo = (
      <>
        <div className="meses-barra nao-imprimir">
          <Selecao rotulo="Ano" valor={String(ano)} aoMudar={(v) => mudarAno(Number(v))} opcoes={anos.map((a) => ({ valor: String(a), rotulo: String(a) }))} className="meses-ano" />
          <p className="dica">Os valores vêm dos cálculos feitos {regimes.map((r) => LUGAR[r]).join(' e ')}. Para mudar um mês, abra o mês e calcule de novo.</p>
        </div>
        {carga.erro ? (
          <Aviso
            tipo="erro"
            compacto
            acoes={
              <Botao variante="secundario" tamanho="pequeno" onClick={recarregar}>
                Tentar de novo
              </Botao>
            }
          >
            Não foi possível atualizar os meses: {carga.erro} Os valores abaixo podem estar desatualizados.
          </Aviso>
        ) : null}
        {regimes.map((r) => (
          <SecaoRegime key={r} regime={r} ano={ano} historico={historicos[r]} linhas={linhas[r]} doCadastro={r === empresa.regime} regimeEmpresa={empresa.regime} />
        ))}
      </>
    );
  }

  return (
    <div className="tela meses" ref={raiz}>
      <CabecalhoTela
        titulo="Meses"
        acoes={
          historicos && temDados ? (
            <>
              <Botao variante="secundario" onClick={baixarPlanilha}>
                Baixar planilha (CSV)
              </Botao>
              <Botao variante="secundario" onClick={() => imprimir(raiz.current)}>
                Imprimir
              </Botao>
            </>
          ) : undefined
        }
      >
        A situação de cada mês de {empresa.nome}: sem notas, pendente, calculado ou desatualizado, com o total do mês e do ano.
      </CabecalhoTela>
      {corpo}
    </div>
  );
}

// ── one regime ───────────────────────────────────────────────────────────────

interface SecaoProps {
  regime: Regime;
  ano: number;
  historico: Historico | null;
  linhas: LinhaMes[];
  /** the company is registered in this regime */
  doCadastro: boolean;
  regimeEmpresa: Regime;
}

function SecaoRegime({ regime, ano, historico, linhas, doCadastro, regimeEmpresa }: SecaoProps) {
  const id = useId();
  const simples = regime === 'simples';
  const nomeValor = simples ? 'DAS' : 'CBS, IBS e IS';
  const nomeReceita = simples ? 'Receita' : 'Base de cálculo';
  const t = totaisDoAno(linhas);
  const resolver = mesesParaResolver(linhas);
  const semNada = !historico || historico.meses.length === 0;
  const linkMes = (c: string) => hrefDe(regime, [], { competencia: c });

  const colunas: ColunaTabela<LinhaMes>[] = [
    {
      // the month opens it in its calculation screen (a separate "Abrir" column would not fit a laptop)
      id: 'mes',
      titulo: 'Mês',
      principal: true,
      celula: (l) => (
        <a className="meses-abrir" href={linkMes(l.competencia)}>
          {capital(mesLongo(l.competencia))}
          <span className="sr-only">{`: ${l.situacao === 'sem-notas' ? 'calcular' : 'abrir'} ${LUGAR[regime]}`}</span>
        </a>
      ),
      ordenar: (l) => l.competencia,
    },
    { id: 'situacao', titulo: 'Situação', celula: (l) => <Situacao linha={l} />, ordenar: (l) => ORDEM_SITUACAO[l.situacao] },
    {
      id: 'receita',
      titulo: nomeReceita,
      alinhar: 'fim',
      celula: (l) =>
        l.receita ? (
          <>
            {brl(l.receita)}
            <span className="meses-sub">{plural(l.notas, 'nota', 'notas')}</span>
          </>
        ) : (
          '—'
        ),
      ordenar: (l) => (l.receita ? paraNumero(l.receita) : null),
    },
    { id: 'total', titulo: nomeValor, alinhar: 'fim', celula: (l) => (l.total ? brl(l.total) : '—'), ordenar: (l) => (l.total ? paraNumero(l.total) : null) },
  ];
  if (simples) {
    colunas.push({
      id: 'vencimento',
      titulo: 'Vence em',
      celula: (l) =>
        l.vencimento ? (
          <>
            <span className="numero">{dataBR(l.vencimento)}</span>
            {l.vencimentoAdiado ? <span className="meses-sub">o dia 20 não é dia útil</span> : null}
          </>
        ) : (
          '—'
        ),
      ordenar: (l) => l.vencimento,
    });
  }
  colunas.push({
    id: 'anterior',
    titulo: 'Diferença com o mês anterior',
    tituloTexto: 'Diferença com o mês anterior',
    alinhar: 'fim',
    celula: (l) => <Diferenca valor={l.diferencaMesAnterior} contexto={`que ${mesLongo(somarMeses(l.competencia, -1))}`} />,
    ordenar: (l) => (l.diferencaMesAnterior ? paraNumero(l.diferencaMesAnterior) : null),
  });
  if (simples) {
    colunas.push(
      {
        id: 'reforma',
        titulo: 'DAS com as regras de 2027',
        alinhar: 'fim',
        celula: (l) => <CelulaReforma linha={l} simples />,
        ordenar: (l) => (l.reforma?.total ? paraNumero(l.reforma.total) : null),
      },
      {
        id: 'dif-reforma',
        titulo: 'Diferença com a reforma',
        alinhar: 'fim',
        celula: (l) =>
          l.reformaEmVigor && l.total ? <span className="meses-sub">regras de 2027 já em vigor</span> : <Diferenca valor={l.diferencaReforma} contexto="com as regras de 2027" />,
        ordenar: (l) => (l.diferencaReforma ? paraNumero(l.diferencaReforma) : null),
      },
    );
  } else {
    colunas.push({ id: 'reforma', titulo: 'CBS e IBS', alinhar: 'fim', celula: (l) => <CelulaReforma linha={l} simples={false} /> });
  }

  const dicaTotal = [
    t.pendentes ? `não inclui ${plural(t.pendentes, 'mês pendente', 'meses pendentes')}` : '',
    t.desatualizados ? `inclui ${plural(t.desatualizados, 'mês desatualizado', 'meses desatualizados')}` : '',
  ]
    .filter(Boolean)
    .join('; ');

  return (
    <section className="meses-secao" aria-labelledby={`${id}-titulo`}>
      <div className="meses-secao-topo">
        <h2 id={`${id}-titulo`}>
          {TITULO_REGIME[regime]} em {ano}
        </h2>
        {historico?.atualizadoEm ? <p className="dica">Última mudança salva em {dataHoraBR(historico.atualizadoEm)}.</p> : null}
      </div>
      {!doCadastro ? (
        <Aviso tipo="info" compacto>
          Esta empresa está cadastrada {LUGAR[regimeEmpresa]}, mas há meses salvos {LUGAR[regime]}. Eles aparecem aqui para não ficarem esquecidos.
        </Aviso>
      ) : null}
      {semNada ? (
        <EstadoVazio
          titulo={`Nenhum mês calculado ${LUGAR[regime]} ainda`}
          acao={
            <BotaoLink variante="primario" href={hrefDe(regime)}>
              {ACAO_CALCULAR[regime]}
            </BotaoLink>
          }
        >
          Quando você calcular um mês, ele aparece aqui com a situação, o valor e a comparação com o mês anterior.
        </EstadoVazio>
      ) : (
        <>
          <GradeFiscal colunas={4} rotulo={`Resumo de ${ano}`}>
            <CaixaFiscal rotulo={simples ? 'Receita do ano' : 'Base de cálculo do ano'} valor={brl(t.receita)} numerico dica={`${plural(t.notas, 'nota', 'notas')}${t.notasFora ? ` · ${t.notasFora} fora do cálculo` : ''}`} />
            <CaixaFiscal rotulo={`${nomeValor} do ano`} valor={brl(t.total)} numerico destaque dica={dicaTotal || undefined} />
            <CaixaFiscal rotulo="Meses com valor" valor={`${t.calculados + t.desatualizados} de ${t.meses}`} numerico dica={t.semNotas ? plural(t.semNotas, 'mês sem notas', 'meses sem notas') : undefined} />
            <CaixaFiscal rotulo="Para resolver" valor={String(resolver.length)} numerico dica={resolver.length ? 'veja a lista abaixo' : 'nada pendente'} />
          </GradeFiscal>
          {resolver.length ? (
            <Aviso tipo="alerta" titulo={resolver.length === 1 ? '1 mês precisa de atenção' : `${resolver.length} meses precisam de atenção`}>
              <ul className="meses-resolver">
                {resolver.map((l) => (
                  <li key={l.competencia}>
                    <a href={linkMes(l.competencia)}>{capital(mesLongo(l.competencia))}</a>: {motivoParaResolver(l)}
                  </li>
                ))}
              </ul>
            </Aviso>
          ) : null}
          <Tabela
            className="meses-tabela"
            legenda={`${simples ? 'DAS' : 'CBS, IBS e IS'} de cada mês de ${ano}`}
            linhas={linhas}
            colunas={colunas}
            chave={(l) => l.competencia}
            classeLinha={(l) => `meses-linha-${l.situacao}`}
            rodape={
              <tr>
                <td>Total de {ano}</td>
                <td data-rotulo="Situação">{`${t.calculados + t.desatualizados} de ${t.meses} com valor`}</td>
                <td className="numero-col" data-rotulo={nomeReceita}>
                  {brl(t.receita)}
                </td>
                <td className="numero-col" data-rotulo={nomeValor}>
                  {brl(t.total)}
                </td>
                {simples ? <td /> : null}
                <td />
                {simples ? (
                  <>
                    <td className="numero-col" data-rotulo="DAS com as regras de 2027">
                      {t.reforma ? brl(t.reforma) : '—'}
                    </td>
                    <td className="numero-col" data-rotulo="Diferença com a reforma">
                      <Diferenca valor={t.diferencaReforma} contexto="com as regras de 2027" />
                    </td>
                  </>
                ) : (
                  <td className="numero-col" data-rotulo="CBS e IBS">
                    <CbsIbs cbs={t.reformaCbs} ibs={t.reformaIbs} />
                  </td>
                )}
              </tr>
            }
          />
          {simples ? (
            <p className="dica meses-nota">
              <strong>DAS com as regras de 2027:</strong> o mesmo faturamento do mês calculado com as regras da Reforma Tributária, quando o PIS e a Cofins do
              DAS viram CBS e entra uma parcela de IBS. A diferença mostra quanto o DAS mudaria. O total de {ano} soma só os meses que já têm valor.
            </p>
          ) : (
            <p className="dica meses-nota">
              No regime regular, o valor devido é a CBS, o IBS e o Imposto Seletivo das notas do mês, pela calculadora oficial da Receita. O total de {ano}{' '}
              soma só os meses que já têm valor.
            </p>
          )}
        </>
      )}
    </section>
  );
}

// ── cells ────────────────────────────────────────────────────────────────────

function IconeSituacao({ situacao }: { situacao: SituacaoLinha }) {
  return (
    <svg className="selo-icone" viewBox="0 0 16 16" aria-hidden="true">
      {situacao === 'calculado' ? (
        <path d="m3.5 8.4 2.9 2.9 6.1-6.3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      ) : situacao === 'pendente' ? (
        <>
          <path d="M8 1.8 14.8 14H1.2L8 1.8Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8 6.2v3.4M8 11.6v.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </>
      ) : situacao === 'desatualizado' ? (
        <path d="M13.5 8A5.5 5.5 0 1 1 11.9 4.1M13.5 2.5v3.2h-3.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M4 8h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      )}
    </svg>
  );
}

function Situacao({ linha }: { linha: LinhaMes }) {
  return (
    <span className="situacao-mes">
      <span className={`selo-situacao selo-${linha.situacao}`}>
        <IconeSituacao situacao={linha.situacao} />
        <span>{linha.situacao === 'desatualizado' ? 'Desatualizado' : ROTULO_SITUACAO[linha.situacao]}</span>
      </span>
      {linha.pendencia || linha.situacao === 'desatualizado' ? (
        <span className="meses-sub">{linha.pendencia ?? 'Recalcule: os dados mudaram depois do cálculo.'}</span>
      ) : linha.situacao === 'so-fora' && linha.foraDoCalculo ? (
        <span className="meses-sub">{linha.foraDoCalculo === 1 ? '1 nota, fora do cálculo' : `${linha.foraDoCalculo} notas, todas fora do cálculo`}</span>
      ) : null}
    </span>
  );
}

/** "+R$ 120,00" / "−R$ 40,00" / "R$ 0,00", with words for screen readers. */
function Diferenca({ valor, contexto }: { valor: string | null; contexto: string }) {
  if (valor == null) return <>—</>;
  const s = sinal(valor);
  const texto = s === 0 ? brl('0') : `${s > 0 ? '+' : '−'}${brl(s < 0 ? negar(valor) : valor)}`;
  const leitura = s === 0 ? `igual ${contexto}` : `${s > 0 ? 'a mais' : 'a menos'} ${contexto}`;
  return (
    <span className={`diferenca diferenca-${s > 0 ? 'mais' : s < 0 ? 'menos' : 'igual'}`}>
      {texto}
      <span className="sr-only"> {leitura}</span>
    </span>
  );
}

function CbsIbs({ cbs, ibs }: { cbs: string | null | undefined; ibs: string | null | undefined }) {
  if (!cbs && !ibs) return <>—</>;
  return (
    <span className="meses-cbs-ibs">
      <span>CBS {brl(cbs ?? '0')}</span>
      <span>IBS {brl(ibs ?? '0')}</span>
    </span>
  );
}

function CelulaReforma({ linha, simples }: { linha: LinhaMes; simples: boolean }) {
  const r = linha.reforma;
  if (!r) return <>—</>;
  if (!simples) return <CbsIbs cbs={r.cbs} ibs={r.ibs} />;
  return (
    <>
      {r.total ? brl(r.total) : null}
      {r.cbs || r.ibs ? (
        <span className="meses-sub meses-sub-partes">
          {r.cbs ? <span>CBS {brl(r.cbs)}</span> : null}
          {r.cbs && r.ibs ? <span className="sr-only">, </span> : null}
          {r.ibs ? <span>IBS {brl(r.ibs)}</span> : null}
        </span>
      ) : null}
    </>
  );
}
