// Tela "Simples Nacional" (#/simples): invoices → company data per month → DAS of each month.
//  1. Notas: files (PDF DANFSe, XML NFS-e / NF-e / NFC-e, ZIP, a whole folder, cancellation events)
//     or typed values; exclusions decided here, with "Incluir mesmo assim" (same rules the server
//     gets through enxugarNotaSimples, so screen and server agree).
//  2. Dados da empresa: RBT12 (suggested from this screen's invoices when they cover the 12 months),
//     payroll for the Fator "r", sublimit.
//  3. Resultado: POST /api/simples/calcular split by month, GuiaDoMes per month, the account step by
//     step, CBS/IBS from 2027 (or the 2027 simulation), CSV export and printing.
// Everything is saved per company (useEstadoSalvo 'simples'), with a `historico` the Meses screen reads.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { anunciar } from '../../lib/anunciar';
import { apiJson } from '../../lib/api';
import { baixarCsv, nomeDeArquivo, periodoDeArquivo } from '../../lib/csv';
import { brl, capital, dataHoraBR, mesCurto, mesLongo, mesValido, plural } from '../../lib/formato';
import { montarHistorico } from '../../lib/historico';
import { imprimir } from '../../lib/imprimir';
import { useEmpresas } from '../../lib/empresas';
import { useEstadoSalvo } from '../../lib/persistencia';
import { useInfo, versaoDaBase } from '../../lib/info';
import { dadosMesVazio } from '../../lib/regras/simples';
import { somarLista } from '../../lib/decimal';
import { hrefDe, useRota } from '../../lib/rota';
import type { DadosMesEmpresa, EventoCancelamento, MesSimples, NotaLida, SimplesInfo } from '../../lib/tipos';
import { useCarregar } from '../../lib/useCarregar';
import { Aviso, AvisoTamanhoSalvo, Botao, BotaoLink, CabecalhoTela, CaixaFiscal, Carregando, Desatualizado, Etapa, GradeFiscal, Termo, ZonaDeArquivos } from '../../ui';
import { calcularEmLotes, textoMesRecusado, type ProgressoCalculo } from './calcular';
import { lotesSimples } from '../../lib/regras/lotes';
import { DadosEmpresa, idTituloEmpresa, type MesEmpresaInfo } from './DadosEmpresa';
import {
  adicionarDigitada,
  ehEstadoAtual,
  enxugarResultado,
  estadoInicial,
  mudarNota,
  normalizarEstado,
  receberNotas,
  removerNotas,
  type EstadoSimples,
  type NotaGuardada,
  type ResultadoSalvo,
} from './estado';
import { COLUNAS_NOTAS, COLUNAS_RESUMO, linhasNotasCsv, linhasResumoCsv } from './exportar';
import { FormularioDigitado } from './FormularioDigitado';
import { ResumoPendencias } from './Pendencias';
import {
  assinaturasAtuais,
  corposPorMes,
  dasCompleto,
  dasIncompleto,
  dasVazio,
  FILTRO_INICIAL,
  incluida,
  juntarHistorico,
  listarPendencias,
  mesesDoCalculo,
  motivosDasNotas,
  notasDeOutroCnpj,
  precisaFolha,
  rbt12Sugerido,
  receitaPorMes,
  resumosDosMeses,
  situacaoDosMeses,
  temMes,
  textoPeriodo,
  type Filtro,
  type Pendencia,
} from './regras';
import { idTituloMes, MesesSemDas, ResultadoMes } from './ResultadoMes';
import { idGrupoNotas, TabelaNotas } from './TabelaNotas';
import './simples.css';

const ID_RESULTADO = 'simples-resultado';
const ID_TITULO_RESULTADO = `${ID_RESULTADO}-titulo`;
const ID_SEM_NOTAS = 'simples-mes-sem-notas';

/** "DAS de fevereiro de 2027: R$ 410,09." (at most three months, then a count); a partial DAS says "(incompleto)". */
export function textoAnuncio(meses: MesSimples[]): string {
  const comDas = meses.filter((m) => m.das && !dasVazio(m));
  const partes = comDas.slice(0, 3).map((m) => `DAS de ${mesLongo(m.competencia)}: ${brl(m.das?.total)}${dasIncompleto(m) ? ' (incompleto)' : ''}`);
  if (comDas.length > 3) partes.push(`e mais ${plural(comDas.length - 3, 'mês', 'meses')}`);
  const sem = meses.length - comDas.length;
  if (sem) partes.push(`${plural(sem, 'mês ficou', 'meses ficaram')} com pendências`);
  return partes.length ? `${partes.join('. ')}.` : 'Nenhum mês para calcular.';
}

/** One line under the "Resultado" step: how many months have a whole DAS, and how many a partial one. */
export function resumoDoResultado(meses: MesSimples[]): string {
  if (!meses.length) return 'Nenhum mês calculado.';
  const completos = meses.filter(dasCompleto).length;
  const incompletos = meses.filter((m) => m.das && !dasVazio(m) && dasIncompleto(m)).length;
  const extra = incompletos ? `; ${plural(incompletos, 'mês com DAS incompleto', 'meses com DAS incompleto')}` : '';
  if (completos === meses.length) return meses.length === 1 ? `DAS de ${mesLongo(meses[0]?.competencia)} calculado.` : `DAS calculado para os ${meses.length} meses.`;
  if (completos + incompletos === meses.length) return `DAS calculado para ${completos} de ${plural(meses.length, 'mês', 'meses')}${extra}.`;
  return `DAS calculado para ${completos} de ${plural(meses.length, 'mês', 'meses')}${extra}; os outros têm pendências.`;
}

interface EstadoCalculo {
  ocupado: boolean;
  progresso: ProgressoCalculo | null;
  erro: string | null;
  avisos: string[];
}

export default function TelaSimples() {
  const { atual: empresa } = useEmpresas();
  const info = useInfo();
  const versaoBase = versaoDaBase(info);
  const simplesInfo = useCarregar((sinal) => apiJson<SimplesInfo>('/api/simples/info', { signal: sinal }), []);
  const atividades = useMemo(() => simplesInfo.dados?.atividades ?? [], [simplesInfo.dados]);
  const periodos = simplesInfo.dados?.periodos;
  const [bruto, setBruto, salvo] = useEstadoSalvo<EstadoSimples>(empresa?.id ?? null, 'simples', estadoInicial);
  const dados = useMemo(() => (ehEstadoAtual(bruto) ? bruto : normalizarEstado(bruto)), [bruto]);
  const atualizar = useCallback((f: (e: EstadoSimples) => EstadoSimples) => setBruto((d) => f(ehEstadoAtual(d) ? d : normalizarEstado(d))), [setBruto]);

  // ── derived ──
  const motivos = useMemo(() => motivosDasNotas(dados.notas, dados.canceladas, empresa?.cnpj), [dados.notas, dados.canceladas, empresa?.cnpj]);
  const outroCnpj = useMemo(() => notasDeOutroCnpj(dados.notas, empresa?.cnpj), [dados.notas, empresa?.cnpj]);
  const corpos = useMemo(() => corposPorMes(dados.notas, motivos), [dados.notas, motivos]);
  const assinaturas = useMemo(() => assinaturasAtuais(dados, corpos), [corpos, dados.empresa, dados.simularReforma]); // eslint-disable-line react-hooks/exhaustive-deps
  const mesesComNotas = useMemo(() => new Set(dados.notas.filter(temMes).map((n) => n.competencia as string)), [dados.notas]);
  const situacoes = useMemo(() => situacaoDosMeses(dados.resultado, assinaturas, mesesComNotas), [dados.resultado, assinaturas, mesesComNotas]);
  const receitas = useMemo(() => receitaPorMes(dados.notas, motivos), [dados.notas, motivos]);
  const meses = useMemo(() => mesesDoCalculo(dados.notas, motivos), [dados.notas, motivos]);
  const { acoes, avisos } = useMemo(() => listarPendencias(dados, motivos, periodos), [dados, motivos, periodos]);
  const notasPorId = useMemo(() => new Map<string, NotaGuardada>(dados.notas.map((n) => [n.id, n])), [dados.notas]);
  const atividadesPorId = useMemo(() => new Map(atividades.map((a) => [a.id, a])), [atividades]);
  const mesesEmpresa = useMemo<MesEmpresaInfo[]>(
    () =>
      meses.map((mes) => ({
        mes,
        notas: dados.notas.filter((n) => n.competencia === mes && incluida(n, motivos)).length,
        receita: receitas.get(mes) ?? '0.00',
        precisaFolha: precisaFolha(dados.notas, motivos, mes),
        sugestao: rbt12Sugerido(mes, receitas, dados.historico),
      })),
    [meses, dados.notas, dados.historico, motivos, receitas],
  );

  // ── month summaries for the Meses screen (kept in sync with the inputs) ──
  const resumos = useMemo(() => juntarHistorico(dados.historico, resumosDosMeses(dados, motivos, situacoes, receitas)), [dados, motivos, situacoes, receitas]);
  useEffect(() => {
    if (!empresa || salvo.carregando || salvo.erro) return;
    if (JSON.stringify(dados.historico?.meses ?? []) === JSON.stringify(resumos)) return;
    atualizar((d) => ({ ...d, historico: montarHistorico(resumos) }));
  }, [resumos, empresa, salvo.carregando, salvo.erro, dados.historico, atualizar]);

  // ── focus after an action (row buttons, "ir para o campo", result title) ──
  const [alvoFoco, setAlvoFoco] = useState<{ id: string; reserva?: string; vez: number } | null>(null);
  const focar = useCallback((id: string, reserva?: string) => setAlvoFoco((a) => ({ id, reserva, vez: (a?.vez ?? 0) + 1 })), []);
  useEffect(() => {
    if (!alvoFoco) return;
    let tentativas = 0;
    let quadro = 0;
    const ir = (el: HTMLElement) => {
      const suave = typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ block: 'center', behavior: suave ? 'smooth' : 'auto' });
      el.focus({ preventScroll: true });
    };
    const tentar = () => {
      const el = document.getElementById(alvoFoco.id);
      if (el) return ir(el);
      if (++tentativas < 6) {
        quadro = requestAnimationFrame(tentar);
        return;
      }
      // the target is gone (row removed or filtered out): somewhere close instead of the page body
      const reserva = alvoFoco.reserva ? document.getElementById(alvoFoco.reserva) : null;
      if (reserva) ir(reserva);
    };
    tentar();
    return () => cancelAnimationFrame(quadro);
  }, [alvoFoco]);

  // ── table filter ──
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_INICIAL);
  const irPara = (p: Pendencia) => {
    if (p.alvo === 'filtro-fora') {
      setFiltro({ ...FILTRO_INICIAL, modo: 'fora', mes: p.competencia ?? 'todos' });
      focar('filtro-fora');
      return;
    }
    const n = p.nota ? notasPorId.get(p.nota) : null;
    if (n) setFiltro({ mes: temMes(n) ? (n.competencia as string) : 'sem-mes', modo: 'pendencias', busca: '' });
    focar(p.alvo);
  };

  /** New invoices of another month than the one filtered must not land out of sight. */
  const mostrarMeses = useCallback((meses: (string | null | undefined)[]) => {
    setFiltro((f) => (f.mes !== 'todos' && meses.some((m) => (m ?? 'sem-mes') !== f.mes) ? { ...f, mes: 'todos' } : f));
  }, []);

  // ── edits ──
  const aoLer = (notas: NotaLida[], eventos: EventoCancelamento[]) => {
    const r = { lidas: 0, repetidas: 0, canceladas: 0 };
    atualizar((d) => {
      const x = receberNotas(d, notas, eventos);
      Object.assign(r, { lidas: x.lidas, repetidas: x.repetidas, canceladas: x.canceladas });
      return x.estado;
    });
    if (r.lidas) mostrarMeses(notas.map((n) => (mesValido(n.competencia) ? n.competencia : null)));
    return r;
  };
  const aoMudarNota = useCallback((id: string, mudar: (n: NotaGuardada) => NotaGuardada) => atualizar((d) => mudarNota(d, id, mudar)), [atualizar]);
  const aoRemover = useCallback(
    (ids: string[], descricao: string) => {
      atualizar((d) => removerNotas(d, ids));
      anunciar(`Removida: ${descricao}.`);
    },
    [atualizar],
  );
  const aoMudarEmpresa = useCallback(
    (mes: string, mudar: (d: DadosMesEmpresa) => DadosMesEmpresa) => atualizar((d) => ({ ...d, empresa: { ...d.empresa, [mes]: mudar(d.empresa[mes] ?? dadosMesVazio()) } })),
    [atualizar],
  );

  // ── calculation ──
  const [calc, setCalc] = useState<EstadoCalculo>({ ocupado: false, progresso: null, erro: null, avisos: [] });
  const [completo, setCompleto] = useState<ResultadoSalvo | null>(null);
  const controle = useRef<AbortController | null>(null);
  const focarResultado = useRef(false);
  useEffect(() => () => controle.current?.abort(), []);

  const calcular = async () => {
    if (calc.ocupado) return;
    const lista = meses.flatMap((m) => corpos.get(m) ?? []);
    if (!lista.length) {
      setCalc({ ocupado: false, progresso: null, erro: 'Não há notas no cálculo. Envie as notas do mês ou digite os valores.', avisos: [] });
      return;
    }
    const entradas = Object.fromEntries(meses.map((m) => [m, dados.empresa[m] ?? dadosMesVazio()]));
    const usadas = { ...assinaturas };
    const ctl = new AbortController();
    controle.current = ctl;
    setCalc({ ocupado: true, progresso: null, erro: null, avisos: [] });
    // months too big for one request: warned about whatever the answer is
    const grandesAntes = lotesSimples(lista as { competencia?: string | null; itens?: unknown[] }[]).mesesGrandes;
    const avisoGrande = (m: string) => `${capital(mesLongo(m))} tem notas demais para um só envio (mais de 2.000 notas, 10.000 itens ou 1,5 MB): a calculadora pode recusar esse mês.`;
    try {
      const { resposta, mesesGrandes, recusados } = await calcularEmLotes(
        { corpos: lista, empresa: entradas, simularReforma: dados.simularReforma },
        { signal: ctl.signal, aoProgresso: (p) => setCalc((c) => ({ ...c, progresso: p })) },
      );
      const resultado: ResultadoSalvo = {
        calculadoEm: new Date().toISOString(),
        versaoBase,
        meses: resposta.meses,
        erros: resposta.erros,
        assinaturas: Object.fromEntries(resposta.meses.map((m) => [m.competencia, usadas[m.competencia] ?? ''])),
        entradas,
      };
      setCompleto(resultado);
      atualizar((d) => ({ ...d, resultado: enxugarResultado(resultado) }));
      setCalc({
        ocupado: false,
        progresso: null,
        erro: null,
        avisos: [
          ...recusados.map((x) => `${textoMesRecusado(x.mes)} Os outros meses foram calculados normalmente.`),
          ...mesesGrandes.filter((m) => !recusados.some((x) => x.mes === m)).map(avisoGrande),
        ],
      });
      focarResultado.current = true;
      anunciar(textoAnuncio(resposta.meses));
    } catch (e) {
      if (ctl.signal.aborted) return;
      const erro = e instanceof Error ? e.message : String(e);
      // the warning of a big month stays (unless the error already names it)
      setCalc({ ocupado: false, progresso: null, erro, avisos: grandesAntes.filter((m) => !erro.includes(capital(mesLongo(m)))).map(avisoGrande) });
    } finally {
      if (controle.current === ctl) controle.current = null;
    }
  };

  useEffect(() => {
    if (!focarResultado.current || !dados.resultado) return;
    focarResultado.current = false;
    focar(ID_TITULO_RESULTADO);
  }, [dados.resultado, focar]);

  // ── result shown: the full one of this session, else the saved (slim) one ──
  const resultado = completo && dados.resultado && completo.calculadoEm === dados.resultado.calculadoEm ? completo : dados.resultado;
  const mesesResultado = useMemo(() => [...(resultado?.meses ?? [])].sort((a, b) => a.competencia.localeCompare(b.competencia)), [resultado]);
  const semCalculo = [...situacoes.entries()].filter(([, s]) => s === 'sem-calculo').map(([m]) => m);
  const desatualizados = [...situacoes.entries()].filter(([, s]) => s === 'desatualizado').map(([m]) => m);
  // months with a DAS to show (a partial one shows with its caveat); only the whole ones add up
  const mesesComDas = mesesResultado.filter((m) => m.das && !dasVazio(m));
  const mesesCompletos = mesesComDas.filter(dasCompleto);
  const areaResultado = useRef<HTMLDivElement>(null);

  // ── #/simples?competencia=AAAA-MM (links of the Meses screen): show that month ──
  const rota = useRota();
  const mesPedido = rota.busca.get('competencia');
  const [digitarAberto, setDigitarAberto] = useState(false);
  const [mesSemNotas, setMesSemNotas] = useState<string | null>(null);
  const pedidoTratado = useRef<string | null>(null);
  const pronto = !!empresa && !salvo.carregando && !salvo.erro && !simplesInfo.carregando;
  useEffect(() => {
    if (!pronto || !mesValido(mesPedido) || pedidoTratado.current === rota.bruto) return;
    pedidoTratado.current = rota.bruto;
    const temNotas = dados.notas.some((n) => n.competencia === mesPedido);
    setMesSemNotas(temNotas ? null : mesPedido);
    setFiltro(temNotas ? { ...FILTRO_INICIAL, mes: mesPedido } : FILTRO_INICIAL);
    const alvo = mesesResultado.some((m) => m.competencia === mesPedido)
      ? idTituloMes(mesPedido)
      : meses.includes(mesPedido)
        ? idTituloEmpresa(mesPedido)
        : temNotas
          ? idGrupoNotas(mesPedido)
          : ID_SEM_NOTAS;
    focar(alvo);
  }, [pronto, mesPedido, rota.bruto, dados.notas, mesesResultado, meses, focar]);
  const digitarMes = (mes: string) => {
    setDigitarAberto(true);
    focar('digitado-valor');
    anunciar(`Digite o valor de ${mesLongo(mes)}.`);
  };

  // ── export ──
  // the period of what each file holds: every invoice with a month (also those out of the
  // calculation) for the invoices, the calculated months for the summary
  const sufixoArquivo = (lista: Iterable<string>) => `${nomeDeArquivo(empresa?.nome ?? 'empresa')}-${periodoDeArquivo(lista)}`;
  const baixarNotas = () => {
    baixarCsv(`simples-notas-${sufixoArquivo([...mesesComNotas, ...mesesResultado.map((m) => m.competencia)])}`, COLUNAS_NOTAS, linhasNotasCsv(dados.notas, motivos, atividades, resultado));
    anunciar('Planilha das notas baixada.');
  };
  const baixarResumo = () => {
    baixarCsv(`simples-resumo-${sufixoArquivo(mesesResultado.map((m) => m.competencia))}`, COLUNAS_RESUMO, linhasResumoCsv(resultado, situacoes));
    anunciar('Resumo por mês baixado.');
  };

  // ── render ──
  const cabecalho = (
    <CabecalhoTela titulo="Simples Nacional">
      O DAS de cada mês a partir das notas que a empresa emitiu, com a divisão entre os tributos, a conta passo a passo e, a partir de 2027, a CBS e o IBS.
    </CabecalhoTela>
  );
  if (!empresa || salvo.carregando || simplesInfo.carregando) {
    return (
      <div className="tela tela-simples">
        {cabecalho}
        <Carregando>{salvo.carregando ? 'Abrindo o trabalho salvo desta empresa…' : 'Carregando as atividades do Simples…'}</Carregando>
      </div>
    );
  }
  if (salvo.erro || simplesInfo.erro) {
    return (
      <div className="tela tela-simples">
        {cabecalho}
        <Aviso
          tipo="erro"
          anunciar
          titulo={salvo.erro ? 'Não foi possível abrir o trabalho salvo' : 'Não foi possível carregar as atividades do Simples'}
          acoes={
            <Botao variante="secundario" onClick={() => (salvo.erro ? salvo.recarregar() : simplesInfo.recarregar())}>
              Tentar de novo
            </Botao>
          }
        >
          {salvo.erro ?? simplesInfo.erro} Nada foi apagado. Confira se a calculadora continua aberta no terminal e tente de novo.
        </Aviso>
      </div>
    );
  }

  const totalNotas = dados.notas.length;
  const fora = dados.notas.filter((n) => !incluida(n, motivos)).length;
  const acoesDeNota = acoes.filter((p) => p.nota);
  const acoesDeMes = acoes.filter((p) => !p.nota);
  const mostrarSimulacao = meses.some((m) => m < '2027-01');
  const tudoAtual = !!resultado && !semCalculo.length && !desatualizados.length;

  return (
    <div className="tela tela-simples">
      {cabecalho}

      {empresa.regime === 'regular' ? (
        <Aviso tipo="info" compacto titulo="Esta empresa está cadastrada no regime regular" acoes={<BotaoLink href={hrefDe('regular')} tamanho="pequeno">Ir para o regime regular</BotaoLink>}>
          Lucro Presumido e Lucro Real pagam CBS, IBS e Imposto Seletivo nota a nota, sem DAS. Use esta tela só se a empresa for do Simples Nacional.
        </Aviso>
      ) : (
        <p className="dica nao-imprimir">
          Se a empresa optar pelo regime regular de IBS e CBS a partir de 2027, <a href={hrefDe('regular')}>calcule esses tributos fora do DAS</a>.
        </p>
      )}

      <AvisoTamanhoSalvo bytes={salvo.tamanho} />
      <ResumoPendencias acoes={acoes} avisos={avisos} aoIr={irPara} aoVerTodas={() => setFiltro({ ...FILTRO_INICIAL, modo: 'pendencias' })} />

      <Etapa
        numero={1}
        total={3}
        id="simples-notas"
        titulo="Suas notas fiscais"
        estado={meses.length && !acoesDeNota.length ? 'feita' : 'atual'}
        resumo={
          totalNotas
            ? `${plural(totalNotas, 'nota', 'notas')}${mesesComNotas.size ? ` em ${plural(mesesComNotas.size, 'mês', 'meses')}` : ''}${fora ? ` · ${fora} fora do cálculo` : ''}`
            : 'Envie os arquivos das notas que a empresa emitiu ou digite os valores do mês.'
        }
      >
        {mesSemNotas ? (
          <Aviso
            tipo="info"
            compacto
            titulo={`Ainda não há notas de ${mesLongo(mesSemNotas)}`}
            acoes={
              <Botao id={ID_SEM_NOTAS} variante="secundario" tamanho="pequeno" onClick={() => digitarMes(mesSemNotas)}>
                Digitar o valor de {mesCurto(mesSemNotas)}
              </Botao>
            }
          >
            Envie os arquivos das notas desse mês aqui embaixo ou digite o valor total do mês.
          </Aviso>
        ) : null}
        <ZonaDeArquivos aoLer={aoLer} />
        <p className="dica">
          Envie também os <Termo id="evento-de-cancelamento">eventos de cancelamento</Termo>: a nota cancelada fica fora do cálculo, mesmo que chegue depois do evento. A mesma nota em dois
          arquivos (PDF e XML, por exemplo) conta uma vez só.
        </p>
        <details className="digitar-valores" open={digitarAberto} onToggle={(e) => setDigitarAberto((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>Prefiro digitar os valores</summary>
          <FormularioDigitado
            atividades={atividades}
            mesSugerido={mesSemNotas}
            aoAdicionar={(d) => {
              atualizar((e) => adicionarDigitada(e, d).estado);
              mostrarMeses([d.competencia]);
              if (d.competencia === mesSemNotas) setMesSemNotas(null);
            }}
          />
        </details>

        {totalNotas ? (
          <>
            {!empresa.cnpj && dados.notas.some((n) => n.tipo !== 'manual') ? (
              <Aviso tipo="info" compacto acoes={<BotaoLink href={hrefDe('empresas')} tamanho="pequeno">Cadastrar o CNPJ</BotaoLink>}>
                A empresa não tem CNPJ cadastrado. Sem ele, as notas de outro CNPJ são reconhecidas pelo CNPJ que mais aparece nas notas.
              </Aviso>
            ) : null}
            <div className="linha-acoes nao-imprimir">
              <Botao variante="discreto" tamanho="pequeno" onClick={baixarNotas}>
                Baixar planilha das notas (CSV)
              </Botao>
            </div>
            <TabelaNotas
              notas={dados.notas}
              motivos={motivos}
              outroCnpj={outroCnpj}
              atividades={atividades}
              periodos={periodos}
              filtro={filtro}
              aoFiltrar={setFiltro}
              aoMudarNota={aoMudarNota}
              aoRemover={aoRemover}
              focar={focar}
            />
          </>
        ) : null}
      </Etapa>

      <Etapa
        numero={2}
        total={3}
        id="simples-empresa"
        titulo="Dados da empresa"
        estado={!meses.length ? 'pendente' : acoesDeMes.length ? 'atual' : 'feita'}
        resumo={meses.length ? `${capital(textoPeriodo(meses))}: faturamento dos 12 meses anteriores de cada mês.` : 'Aparece depois que houver notas no cálculo.'}
      >
        {meses.length ? <DadosEmpresa meses={mesesEmpresa} empresa={dados.empresa} aoMudar={aoMudarEmpresa} focar={focar} /> : null}
      </Etapa>

      <Etapa
        numero={3}
        total={3}
        id={ID_RESULTADO}
        titulo="Resultado"
        estado={!meses.length && !resultado ? 'pendente' : tudoAtual ? 'feita' : 'atual'}
        resumo={resultado ? resumoDoResultado(mesesResultado) : meses.length ? 'Confira os dados e calcule o DAS de cada mês.' : 'Aparece depois que houver notas no cálculo.'}
      >
        {meses.length || resultado ? (
          <div className="calcular nao-imprimir">
            {mostrarSimulacao ? (
              <label className="opcao">
                <input type="checkbox" checked={dados.simularReforma} onChange={(e) => atualizar((d) => ({ ...d, simularReforma: e.target.checked }))} />
                <span>Mostrar também como fica com a Reforma Tributária (regras de 2027, com CBS e IBS)</span>
              </label>
            ) : null}
            <div className="linha-acoes">
              <Botao ocupado={calc.ocupado} textoOcupado="Calculando…" disabled={!meses.length} onClick={() => void calcular()}>
                Calcular DAS
              </Botao>
              {calc.ocupado && calc.progresso ? (
                <span className="dica" role="status">
                  {calc.progresso.pausa != null
                    ? `A calculadora pediu uma pausa; continuando em ${calc.progresso.pausa} s…`
                    : calc.progresso.total > 1
                      ? `Calculando a parte ${calc.progresso.parte} de ${calc.progresso.total}…`
                      : 'Calculando…'}
                </span>
              ) : null}
            </div>
            {acoes.length && !calc.ocupado ? (
              <p className="dica">
                {acoes.length === 1 ? 'Ainda falta 1 coisa' : `Ainda faltam ${acoes.length} coisas`} (veja no topo da página): os meses com pendências voltam sem o valor do DAS ou com o DAS incompleto.
              </p>
            ) : null}
          </div>
        ) : null}

        {calc.erro ? (
          <Aviso
            tipo="erro"
            anunciar
            titulo="Não foi possível calcular"
            acoes={
              <Botao variante="secundario" onClick={() => void calcular()}>
                Tentar de novo
              </Botao>
            }
          >
            {calc.erro}
          </Aviso>
        ) : null}
        {calc.avisos.map((a) => (
          <Aviso key={a} tipo="alerta" compacto>
            {a}
          </Aviso>
        ))}

        {resultado ? (
          <div className="resultado-simples" ref={areaResultado}>
            <div className="so-impressao resultado-impressao">
              <h2>Simples Nacional: DAS de {textoPeriodo(mesesResultado.map((m) => m.competencia))}</h2>
              <p>
                Calculado em {dataHoraBR(resultado.calculadoEm)}
                {resultado.versaoBase ? ` com a base oficial ${resultado.versaoBase}` : ''}.
              </p>
            </div>
            <div className="resultado-topo">
              <p className="dica">
                Calculado em {dataHoraBR(resultado.calculadoEm)}
                {resultado.versaoBase ? ` com a base oficial da Receita ${resultado.versaoBase}` : ''}.
              </p>
              {semCalculo.length || desatualizados.length ? <Desatualizado aoRecalcular={() => void calcular()} /> : null}
              <div className="linha-acoes nao-imprimir">
                <Botao variante="secundario" tamanho="pequeno" onClick={baixarResumo}>
                  Baixar resumo por mês (CSV)
                </Botao>
                <Botao variante="secundario" tamanho="pequeno" onClick={baixarNotas}>
                  Baixar planilha das notas (CSV)
                </Botao>
                <Botao variante="secundario" tamanho="pequeno" onClick={() => imprimir(areaResultado.current)}>
                  Imprimir ou salvar PDF
                </Botao>
              </div>
            </div>

            {versaoBase && resultado.versaoBase && versaoBase !== resultado.versaoBase ? (
              <Aviso tipo="info" compacto>
                Este resultado usou a base oficial {resultado.versaoBase}; a calculadora agora tem a {versaoBase}. Calcule de novo para usar a base atual.
              </Aviso>
            ) : null}
            {semCalculo.length ? (
              <Aviso
                tipo="alerta"
                compacto
                titulo={`${semCalculo.length === 1 ? 'Um mês ainda não foi calculado' : `${semCalculo.length} meses ainda não foram calculados`}: ${semCalculo.map((m) => mesLongo(m)).join(', ')}`}
                acoes={
                  <Botao variante="secundario" tamanho="pequeno" onClick={() => void calcular()}>
                    Calcular de novo
                  </Botao>
                }
              />
            ) : null}
            {resultado.erros.length ? (
              <Aviso tipo="alerta" titulo="Notas que não entraram no cálculo">
                <ul className="lista-pendencias">
                  {resultado.erros.map((e) => (
                    <li key={e.nota}>{e.erro}</li>
                  ))}
                </ul>
              </Aviso>
            ) : null}

            {mesesCompletos.length > 1 ? (
              <GradeFiscal colunas={3} rotulo="Resumo do período">
                <CaixaFiscal rotulo={`DAS de ${textoPeriodo(mesesCompletos.map((m) => m.competencia))}`} valor={brl(somarLista(mesesCompletos.map((m) => m.das?.total)))} numerico destaque />
                <CaixaFiscal rotulo="Faturamento do período" valor={brl(somarLista(mesesCompletos.map((m) => m.das?.receita)))} numerico />
                <CaixaFiscal
                  rotulo="Meses calculados"
                  valor={`${mesesCompletos.length} de ${mesesResultado.length}`}
                  numerico
                  dica={mesesComDas.length > mesesCompletos.length ? `Fora da soma: ${plural(mesesComDas.length - mesesCompletos.length, 'mês com DAS incompleto', 'meses com DAS incompleto')}.` : undefined}
                />
              </GradeFiscal>
            ) : null}

            <MesesSemDas meses={mesesResultado.filter((m) => !m.das || dasVazio(m))} focar={focar} aoRecalcular={() => void calcular()} />
            {mesesComDas.map((m) => (
              <ResultadoMes
                key={m.competencia}
                mes={m}
                situacao={situacoes.get(m.competencia) ?? 'desatualizado'}
                dados={resultado.entradas[m.competencia]}
                notasPorId={notasPorId}
                atividades={atividadesPorId}
                enxuto={!!resultado.enxuto}
                aoRecalcular={() => void calcular()}
                focar={focar}
              />
            ))}
            <p className="dica resultado-rodape">
              Valores estimados para conferência. A apuração oficial é feita no <Termo id="pgdas-d" />, que emite o <Termo id="das" /> para pagamento.
            </p>
          </div>
        ) : null}
      </Etapa>
    </div>
  );
}
