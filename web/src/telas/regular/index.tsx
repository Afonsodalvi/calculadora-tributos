// Tela "Regime regular" (#/regular): CBS, IBS and Imposto Seletivo invoice by invoice for companies
// in Lucro Presumido or Lucro Real, by the official calculator (POST /api/regime-regular/preparar →
// editable operations → POST /api/regime-regular/calcular).
//   1. Suas notas fiscais: files (XML, PDF, ZIP, folder, cancellation events) or a typed operation.
//   2. Confira antes de calcular: date, município and classification of each item, the exclusions
//      (repeated, cancelled, replaced, other CNPJ) with "Incluir mesmo assim", the 2027 rates, and
//      the count of what must be fixed first.
//   3. Resultado: month guides, nota por nota, XML IBS/CBS, CSV and print.
// Everything is saved with useEstadoSalvo(empresa.id, 'regular') and the month summaries go to the
// top-level `historico` for the Meses screen. Any change after calculating marks the result stale.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { anunciar } from '../../lib/anunciar';
import { apiComPausa, mensagemDoErro } from '../../lib/api';
import { hoje } from '../../lib/datas';
import { formatarDocumento } from '../../lib/documento';
import { useEmpresas } from '../../lib/empresas';
import { brl, dataHoraBR, inteiroBR, mesLongo, mesValido, plural } from '../../lib/formato';
import { montarHistorico } from '../../lib/historico';
import { useEstadoSalvo } from '../../lib/persistencia';
import { buscarClassificacoes, nomeMunicipio } from '../../lib/referencia';
import { hrefDe, useRota } from '../../lib/rota';
import { juntarCalculos, lotes } from '../../lib/regras/lotes';
import { chavesCanceladas, separarRepetidas } from '../../lib/regras/notas';
import { aliquotasParaEnvio, completarOperacao, desde2027, enxugarOperacao, verificarAntesDeCalcular } from '../../lib/regras/regular';
import type { CalcularRegularResposta, EventoCancelamento, IdentidadeNota, NotaLida, OperacaoRegular, PrepararResposta } from '../../lib/tipos';
import { useCarregar } from '../../lib/useCarregar';
import { Aviso, AvisoTamanhoSalvo, Botao, BotaoLink, CabecalhoTela, Campo, Carregando, Dialogo, EstadoVazio, Etapa, Selecao, Termo, ZonaDeArquivos, type ResumoRecebimento } from '../../ui';
import { AplicarMunicipio, Aviso2026, FormularioAliquotas, ResumoPendencias } from './Conferencia';
import { chaveEditorMunicipio, Contexto, idCampo, type AlvoFoco, type ContextoRegular } from './contexto';
import { DialogoItem } from './EditorItem';
import { CAMPOS_DO_EDITOR, errosDoCalculo, errosVigentes, type CampoErro, type ErroDeCampo } from './erros';
import {
  assinaturaCalculo,
  assinaturasPorMes,
  estadoInicial,
  filtrarOperacoes,
  idUnico,
  incluidasDeOutroCnpj,
  listarPendencias,
  marcarOperacoes,
  mesDesatualizado,
  mesmoHistorico,
  normalizarEstado,
  ordenarParaRevisao,
  resumirMeses,
  textoAnuncio,
  tituloOperacao,
  type AliquotasInformadas,
  type EstadoRegular,
  type Filtro,
  type Pendencia,
} from './estado';
import { FormularioManual } from './FormularioManual';
import { Resultado } from './Resultado';
import { TabelaRevisao } from './Revisao';
import './regular.css';

interface NovaNota {
  nota: NotaLida;
  idn: IdentidadeNota;
}

interface Preparo {
  total: number;
  feitas: number;
  pausa: number | null;
}

interface Calculo {
  lote: number;
  lotes: number;
  pausa: number | null;
}

const ROTULOS_FILTRO: Record<Filtro, string> = { todas: 'Todas as notas', pendencias: 'Só as que precisam de ajuste', fora: 'Só as fora do cálculo' };

export default function TelaRegular() {
  const { atual: empresa } = useEmpresas();
  const [bruto, setBruto, salvo] = useEstadoSalvo<EstadoRegular>(empresa?.id, 'regular', estadoInicial);
  const dados = useMemo(() => normalizarEstado(bruto), [bruto]);
  const dadosRef = useRef(dados);
  dadosRef.current = dados;
  /** every write goes through the normalized state */
  const setDados = useCallback((f: (e: EstadoRegular) => EstadoRegular) => setBruto((d) => f(normalizarEstado(d))), [setBruto]);
  const cnpj = empresa?.cnpj ?? null;

  // ── derived state ────────────────────────────────────────────────────────
  const ops = useMemo(() => marcarOperacoes(dados.operacoes, dados.canceladas, cnpj), [dados.operacoes, dados.canceladas, cnpj]);
  const incluidasDeOutro = useMemo(() => incluidasDeOutroCnpj(dados.operacoes, dados.canceladas, cnpj), [dados.operacoes, dados.canceladas, cnpj]);
  const ativas = useMemo(() => ops.filter((o) => !o.ignorar), [ops]);
  const fora = ops.length - ativas.length;
  const pendencias = useMemo(() => listarPendencias(ativas, dados.aliquotas), [ativas, dados.aliquotas]);
  const pendenciasPorNota = useMemo(() => {
    const m = new Map<string, Pendencia[]>();
    for (const p of pendencias) if (p.notaId) m.set(p.notaId, [...(m.get(p.notaId) ?? []), p]);
    return m;
  }, [pendencias]);
  const assinatura = useMemo(() => assinaturaCalculo(ativas, dados.aliquotas), [ativas, dados.aliquotas]);
  const resultado = dados.resultado;
  const desatualizado = Boolean(resultado && resultado.assinatura !== assinatura);
  const resultados = useMemo(() => new Map((resultado?.resposta.resultados ?? []).map((x) => [x.notaId, x])), [resultado]);
  const errosDoUltimo = useMemo(() => new Map((resultado?.resposta.resultados ?? []).map((x) => [x.notaId, errosDoCalculo(x)])), [resultado]);
  const erros = useMemo(() => {
    const m = new Map<string, ErroDeCampo[]>();
    for (const op of ativas) {
      const lista = errosDoUltimo.get(op.notaId);
      const v = lista ? errosVigentes(op, lista) : [];
      if (v.length) m.set(op.notaId, v);
    }
    return m;
  }, [ativas, errosDoUltimo]);
  const atencao = useMemo(() => new Set([...pendenciasPorNota.keys(), ...erros.keys()]), [pendenciasPorNota, erros]);
  const precisaAliquotas = ativas.some(desde2027);
  const tem2026 = ativas.some((o) => (o.data ?? '').startsWith('2026'));
  const semMunicipio = ativas.filter((o) => !o.municipio).length;

  // município names ("Londrina/PR") for the rows, loaded per UF as needed
  const [nomes, setNomes] = useState<Map<number, string>>(() => new Map());
  const nomesRef = useRef(nomes);
  nomesRef.current = nomes;
  const codigos = useMemo(() => [...new Set(dados.operacoes.map((o) => o.municipio).filter((c): c is number => Boolean(c)))].sort().join(','), [dados.operacoes]);
  useEffect(() => {
    const faltam = codigos
      .split(',')
      .filter(Boolean)
      .map(Number)
      .filter((c) => !nomesRef.current.has(c));
    if (!faltam.length) return;
    let ativo = true;
    void Promise.all(faltam.map(async (c) => [c, await nomeMunicipio(c).catch(() => null)] as const)).then((pares) => {
      if (!ativo) return;
      setNomes((m) => {
        const n = new Map(m);
        for (const [c, nome] of pares) if (nome) n.set(c, nome);
        return n;
      });
    });
    return () => {
      ativo = false;
    };
  }, [codigos]);

  // labels of the classifications (today's official table)
  const tabela = useCarregar(() => buscarClassificacoes(hoje()), []);
  const descricoes = useMemo(() => new Map((tabela.dados ?? []).map((c) => [c.codigo, c])), [tabela.dados]);

  // month summaries for the Meses screen (saved only when they change)
  const atuaisMes = useMemo(() => (desatualizado ? assinaturasPorMes(ativas, dados.aliquotas) : undefined), [desatualizado, ativas, dados.aliquotas]);
  const meses = useMemo(() => resumirMeses(ativas, resultado, desatualizado, pendencias, atuaisMes), [ativas, resultado, desatualizado, pendencias, atuaisMes]);
  const mesVelho = useCallback((mes: string) => mesDesatualizado(mes, resultado, desatualizado, atuaisMes), [resultado, desatualizado, atuaisMes]);
  useEffect(() => {
    if (salvo.carregando || salvo.erro || !empresa) return;
    if (mesmoHistorico(dados.historico, meses) || (!meses.length && !dados.historico)) return;
    setDados((e) => ({ ...e, historico: montarHistorico(meses) }));
  }, [meses, dados.historico, salvo.carregando, salvo.erro, empresa, setDados]);

  // ── review: filters, open editors, focus ─────────────────────────────────
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');
  const [soNota, setSoNota] = useState<string | null>(null);
  const linhas = useMemo(() => {
    if (soNota) return ops.filter((o) => o.notaId === soNota);
    return filtrarOperacoes(ops, filtro, busca, atencao, nomes);
  }, [ops, filtro, busca, atencao, nomes, soNota]);
  const linhasRef = useRef(linhas);
  linhasRef.current = linhas;
  useEffect(() => {
    if (soNota && !ops.some((o) => o.notaId === soNota)) setSoNota(null);
  }, [soNota, ops]);

  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const abrir = useCallback((chave: string, aberto: boolean) => {
    setAbertos((s) => {
      if (s.has(chave) === aberto) return s;
      const n = new Set(s);
      if (aberto) n.add(chave);
      else n.delete(chave);
      return n;
    });
  }, []);

  const [foco, setFoco] = useState<{ alvo: AlvoFoco; vez: number; mostrar: boolean } | null>(null);
  // the item editor (a dialog): one item at a time
  const [editando, setEditando] = useState<{ notaId: string; item: number } | null>(null);
  const editarItem = useCallback((notaId: string, item: number) => setEditando({ notaId, item }), []);
  const pedirFoco = useCallback(
    (alvo: AlvoFoco, mostrar = true) => {
      const { notaId, campo, item } = alvo;
      if (notaId && item != null && CAMPOS_DO_EDITOR.has(campo as CampoErro)) setEditando({ notaId, item });
      if (notaId && campo === 'municipio') abrir(chaveEditorMunicipio(notaId), true);
      setFoco({ alvo, vez: 0, mostrar });
    },
    [abrir],
  );
  const aliquotasRef = useRef(dados.aliquotas);
  aliquotasRef.current = dados.aliquotas;
  useEffect(() => {
    if (!foco) return;
    const { notaId, campo, item } = foco.alvo;
    let alvo: string;
    if (campo === 'aliquotas') {
      const vazio = (['cbs', 'ibsEstadual', 'ibsMunicipal'] as const).find((k) => !aliquotasRef.current[k]);
      alvo = vazio ? idCampo(null, `aliquota-${vazio}`) : idCampo(null, 'aliquotas');
    } else alvo = idCampo(notaId, campo === 'item' ? 'cClassTrib' : campo, item);
    const el = document.getElementById(alvo);
    if (el) {
      el.focus({ preventScroll: true });
      const calmo = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ block: 'center', behavior: calmo ? 'auto' : 'smooth' });
      setFoco(null);
      return;
    }
    if (foco.vez >= 4) {
      setFoco(null);
      if (!foco.mostrar) document.getElementById('reg-contagem')?.focus();
      return;
    }
    // the row is filtered out or outside the rendered window: show only that invoice
    if (foco.vez === 1 && notaId && foco.mostrar) {
      setSoNota(notaId);
      setFiltro('todas');
    }
    const t = setTimeout(() => setFoco((f) => (f ? { ...f, vez: f.vez + 1 } : f)), 40);
    return () => clearTimeout(t);
  }, [foco]);

  // ── edits ────────────────────────────────────────────────────────────────
  const atualizar = useCallback(
    (notaId: string, f: (op: OperacaoRegular) => OperacaoRegular) => setDados((e) => ({ ...e, operacoes: e.operacoes.map((o) => (o.notaId === notaId ? f(o) : o)) })),
    [setDados],
  );
  const atualizarItem = useCallback<ContextoRegular['atualizarItem']>((notaId, i, f) => atualizar(notaId, (o) => ({ ...o, itens: o.itens.map((it, k) => (k === i ? f(it) : it)) })), [atualizar]);

  const remover = useCallback(
    (notaId: string) => {
      const visiveis = linhasRef.current;
      const i = visiveis.findIndex((o) => o.notaId === notaId);
      const proxima = visiveis[i + 1] ?? visiveis[i - 1] ?? null;
      const op = dadosRef.current.operacoes.find((o) => o.notaId === notaId);
      setDados((e) => ({ ...e, operacoes: e.operacoes.filter((o) => o.notaId !== notaId) }));
      anunciar(`${op ? tituloOperacao(op) : 'Nota'} removida da conferência.`);
      if (proxima) pedirFoco({ notaId: proxima.notaId, campo: 'remover' }, false);
      else document.getElementById('reg-conferencia-titulo')?.focus();
    },
    [setDados, pedirFoco],
  );

  const incluirMesmoAssim = useCallback(
    (notaId: string, incluir: boolean) => {
      atualizar(notaId, (o) => ({ ...o, incluirMesmoAssim: incluir }));
      anunciar(incluir ? 'Nota incluída no cálculo.' : 'Nota tirada do cálculo.');
      pedirFoco({ notaId, campo: 'inclusao' }, false);
    },
    [atualizar, pedirFoco],
  );

  const aplicarMunicipio = (codigo: number) => {
    const alvo = new Set(ativas.filter((o) => !o.municipio).map((o) => o.notaId));
    setDados((e) => ({ ...e, operacoes: e.operacoes.map((o) => (alvo.has(o.notaId) ? { ...o, municipio: codigo, origem: { ...o.origem, municipio: 'escolhido por você para todas as notas sem município' } } : o)) }));
    anunciar(`Município aplicado a ${plural(alvo.size, 'nota', 'notas')}.`);
    // the "Usar em todas" button goes away with the click: the focus goes to the pending list (or step 2's title)
    setTimeout(() => (tituloPendencias.current ?? document.getElementById('reg-conferencia-titulo'))?.focus(), 0);
  };

  const mudarAliquotas = (a: AliquotasInformadas) => setDados((e) => ({ ...e, aliquotas: a }));

  // ── files → /preparar ─────────────────────────────────────────────────────
  const pendentesRef = useRef<IdentidadeNota[]>([]);
  // set again on mount: StrictMode runs effects, cleans up and runs them again
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);
  const [preparo, setPreparo] = useState<Preparo | null>(null);
  const emPreparo = useRef(0);
  const [falhasPreparo, setFalhasPreparo] = useState<{ lote: NovaNota[]; erro: string }[]>([]);

  const preparar = useCallback(
    async (novas: NovaNota[]) => {
      const reservadas = new Set(novas.map((x) => x.idn));
      emPreparo.current++;
      setPreparo((p) => ({ total: (p?.total ?? 0) + novas.length, feitas: p?.feitas ?? 0, pausa: null }));
      const falhas: { lote: NovaNota[]; erro: string }[] = [];
      let prontas = 0;
      try {
        for (const lote of lotes(novas)) {
          let erro: string | null = null;
          let resposta: PrepararResposta | null = null;
          try {
            const r = await apiComPausa<PrepararResposta>('/api/regime-regular/preparar', { method: 'POST', body: { notas: lote.map((x) => x.nota) } }, (t) => {
              if (montado.current) setPreparo((p) => (p ? { ...p, pausa: t } : p));
            });
            if (r.ok && Array.isArray(r.body?.operacoes) && r.body.operacoes.length === lote.length) resposta = r.body;
            else erro = r.ok ? 'A calculadora não devolveu as notas preparadas.' : mensagemDoErro(r);
          } catch (e) {
            erro = e instanceof Error ? e.message : String(e);
          }
          if (!montado.current) return;
          if (!resposta) {
            falhas.push({ lote, erro: erro ?? 'Erro ao preparar as notas.' });
            setPreparo((p) => (p ? { ...p, feitas: p.feitas + lote.length, pausa: null } : p));
            continue;
          }
          const preparadas = resposta.operacoes.map((op, i) => {
            const x = lote[i] as NovaNota;
            return completarOperacao(op, x.nota, x.idn);
          });
          setDados((e) => {
            const usados = new Set(e.operacoes.map((o) => o.notaId));
            const novasOps = preparadas.map((o) => {
              const id = idUnico(o.notaId, usados);
              usados.add(id);
              return id === o.notaId ? o : { ...o, notaId: id };
            });
            return { ...e, operacoes: ordenarParaRevisao([...e.operacoes, ...novasOps]) };
          });
          prontas += preparadas.length;
          setPreparo((p) => (p ? { ...p, feitas: p.feitas + lote.length, pausa: null } : p));
        }
      } finally {
        pendentesRef.current = pendentesRef.current.filter((p) => !reservadas.has(p));
        emPreparo.current--;
        if (montado.current && emPreparo.current === 0) setPreparo(null);
      }
      if (!montado.current) return;
      if (falhas.length) setFalhasPreparo((f) => [...f, ...falhas]);
      const partes = [prontas ? `${plural(prontas, 'nota pronta', 'notas prontas')} para conferir.` : '', falhas.length ? `${plural(falhas.reduce((s, f) => s + f.lote.length, 0), 'nota não foi preparada', 'notas não foram preparadas')}: veja o aviso.` : ''];
      anunciar(partes.filter(Boolean).join(' '));
    },
    [setDados],
  );

  const aoLer = useCallback(
    (notas: NotaLida[], eventos: EventoCancelamento[]): ResumoRecebimento => {
      const atual = dadosRef.current;
      const chaves = chavesCanceladas(eventos);
      const antes = new Set(atual.canceladas);
      const depois = new Set([...antes, ...chaves]);
      const canceladas = atual.operacoes.filter((o) => o.tipo !== 'Digitado' && o.chave && !antes.has(o.chave) && depois.has(o.chave)).length;
      if (chaves.some((c) => !antes.has(c))) setDados((e) => ({ ...e, canceladas: [...new Set([...e.canceladas, ...chaves])] }));
      const conhecidas = [...atual.operacoes.map((o) => o.identidade).filter((x): x is IdentidadeNota => Boolean(x)), ...pendentesRef.current];
      const { novas, repetidas } = separarRepetidas(notas, conhecidas);
      if (novas.length) {
        pendentesRef.current.push(...novas.map((x) => x.idn));
        void preparar(novas);
      }
      return { lidas: novas.length, repetidas, canceladas };
    },
    [setDados, preparar],
  );

  const tentarPreparoDeNovo = () => {
    const lista = falhasPreparo.flatMap((f) => f.lote.map((x) => x.nota));
    setFalhasPreparo([]);
    const atual = dadosRef.current;
    const { novas } = separarRepetidas(lista, [...atual.operacoes.map((o) => o.identidade).filter((x): x is IdentidadeNota => Boolean(x)), ...pendentesRef.current]);
    if (!novas.length) return;
    pendentesRef.current.push(...novas.map((x) => x.idn));
    void preparar(novas);
  };

  const [manualAberto, setManualAberto] = useState(false);
  const adicionarManual = (op: OperacaoRegular) => {
    setDados((e) => {
      const usados = new Set(e.operacoes.map((o) => o.notaId));
      const id = idUnico(op.notaId, usados);
      const seq = Number(/^manual-(\d+)/.exec(op.notaId)?.[1] ?? e.seq);
      return { ...e, seq: Math.max(e.seq, seq), operacoes: ordenarParaRevisao([...e.operacoes, { ...op, notaId: id }]) };
    });
  };

  const [limpar, setLimpar] = useState(false);
  const removerTodas = () => {
    setDados((e) => ({ ...e, operacoes: [], canceladas: [], resultado: null }));
    setLimpar(false);
    setSoNota(null);
    setAbertos(new Set());
    anunciar('Todas as notas foram removidas da conferência.');
    document.getElementById('reg-notas-titulo')?.focus();
  };

  // ── calculate ────────────────────────────────────────────────────────────
  const [calculo, setCalculo] = useState<Calculo | null>(null);
  const [erroCalculo, setErroCalculo] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);
  const tituloPendencias = useRef<HTMLSpanElement>(null);
  const [focarResultado, setFocarResultado] = useState(0);
  useEffect(() => {
    if (!focarResultado) return;
    const h = document.getElementById('reg-resultado-titulo');
    h?.focus({ preventScroll: true });
    h?.scrollIntoView?.({ block: 'start' });
  }, [focarResultado]);

  // ── #/regular?competencia=AAAA-MM (links of the Meses screen): show that month ──
  // Its guide when calculated, else its invoices in the review (search = the month), else a note
  // in step 1 that there are none yet. Once per address.
  const rota = useRota();
  const mesPedido = rota.busca.get('competencia');
  const [mesSemNotas, setMesSemNotas] = useState<string | null>(null);
  const [focoMes, setFocoMes] = useState<{ id: string; vez: number } | null>(null);
  const pedidoTratado = useRef<string | null>(null);
  useEffect(() => {
    if (!empresa || salvo.carregando || salvo.erro || !mesValido(mesPedido) || pedidoTratado.current === rota.bruto) return;
    pedidoTratado.current = rota.bruto;
    const temNotas = ops.some((o) => (o.data ?? '').startsWith(`${mesPedido}-`));
    const temGuia = mesPedido >= '2026-01' && Boolean(resultado?.resposta.resumo.some((m) => m.mes === mesPedido));
    setMesSemNotas(temNotas ? null : mesPedido);
    if (temNotas) {
      setSoNota(null);
      setFiltro('todas');
      setBusca(mesPedido);
    }
    setFocoMes((f) => ({ id: temGuia ? `reg-mes-${mesPedido}` : temNotas ? 'reg-contagem' : 'reg-mes-sem-notas', vez: (f?.vez ?? 0) + 1 }));
    if (!temGuia) anunciar(temNotas ? `Mostrando as notas de ${mesLongo(mesPedido)}.` : `Ainda não há notas de ${mesLongo(mesPedido)}.`);
  }, [empresa, salvo.carregando, salvo.erro, mesPedido, rota.bruto, ops, resultado]);
  useEffect(() => {
    if (!focoMes) return;
    const caixa = document.getElementById(focoMes.id);
    // a month guide: its title (the section itself is not focusable)
    const alvo = caixa?.classList.contains('guia') ? (caixa.querySelector<HTMLElement>('.guia-titulo') ?? caixa) : caixa;
    if (!alvo) return;
    if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1');
    alvo.focus({ preventScroll: true });
    alvo.scrollIntoView?.({ block: 'start' });
  }, [focoMes]);
  const avisoSemNotas = mesSemNotas && !ops.some((o) => (o.data ?? '').startsWith(`${mesSemNotas}-`)) ? mesSemNotas : null;

  const calcular = async () => {
    if (calculo) return;
    setTentou(true);
    setErroCalculo(null);
    const problema = verificarAntesDeCalcular(ativas, dados.aliquotas);
    if (problema?.alvo === 'notas') {
      const msg = ops.length ? 'Todas as notas estão fora do cálculo. Inclua alguma ou envie outras notas.' : 'Nenhuma nota para calcular. Envie as notas no passo 1 ou digite uma operação.';
      setErroCalculo(msg);
      anunciar(msg);
      return;
    }
    if (pendencias.length) {
      anunciar(`${plural(pendencias.length, 'coisa para resolver', 'coisas para resolver')} antes de calcular.`);
      setFiltro('todas');
      tituloPendencias.current?.focus();
      return;
    }
    const enviada = assinatura;
    const enviadasMes = assinaturasPorMes(ativas, dados.aliquotas);
    const operacoes = ativas.map(enxugarOperacao);
    const aliquotas = aliquotasParaEnvio(dados.aliquotas);
    const grupos = lotes(operacoes, (x) => x);
    const partes: CalcularRegularResposta[] = [];
    try {
      for (const [i, lote] of grupos.entries()) {
        setCalculo({ lote: i + 1, lotes: grupos.length, pausa: null });
        const r = await apiComPausa<CalcularRegularResposta>('/api/regime-regular/calcular', { method: 'POST', body: { operacoes: lote, aliquotas } }, (t) => {
          if (montado.current) setCalculo({ lote: i + 1, lotes: grupos.length, pausa: t });
        });
        if (!r.ok || !r.body) throw new Error(mensagemDoErro(r));
        partes.push(r.body);
      }
      if (!montado.current) return;
      const resposta = juntarCalculos(partes);
      setDados((e) => ({ ...e, resultado: { resposta, calculadoEm: new Date().toISOString(), assinatura: enviada, assinaturasMes: enviadasMes } }));
      anunciar(textoAnuncio(resposta, brl));
      setFocarResultado((v) => v + 1);
    } catch (e) {
      if (!montado.current) return;
      const msg = `O cálculo não terminou: ${e instanceof Error ? e.message : String(e)}`;
      setErroCalculo(msg);
      anunciar(msg);
    } finally {
      if (montado.current) setCalculo(null);
    }
  };

  // ── printing: every row and every detail ────────────────────────────────
  const [imprimindo, setImprimindo] = useState(false);
  useEffect(() => {
    const antes = () => flushSync(() => setImprimindo(true));
    const depois = () => setImprimindo(false);
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', depois);
    return () => {
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', depois);
    };
  }, []);

  const contexto = useMemo<ContextoRegular>(
    () => ({ atualizar, atualizarItem, remover, incluirMesmoAssim, pedirFoco, abertos, abrir, editarItem, erros, pendencias: pendenciasPorNota, resultados, nomes, descricoes, incluidasDeOutro, imprimindo }),
    [atualizar, atualizarItem, remover, incluirMesmoAssim, pedirFoco, abertos, abrir, editarItem, erros, pendenciasPorNota, resultados, nomes, descricoes, incluidasDeOutro, imprimindo],
  );

  if (!empresa) return null;

  const contagem = (f: Filtro): number => (f === 'todas' ? ops.length : f === 'pendencias' ? ops.filter((o) => atencao.has(o.notaId)).length : fora);
  const textoCalculando = calculo ? (calculo.pausa != null ? `Calculando… (pausa pedida pelo servidor: ${calculo.pausa} s)` : calculo.lotes > 1 ? `Calculando… (parte ${calculo.lote} de ${calculo.lotes})` : 'Calculando…') : undefined;
  const notaDoFiltro = soNota ? ops.find((o) => o.notaId === soNota) : null;

  return (
    <Contexto.Provider value={contexto}>
      <div className="tela reg-tela">
        <CabecalhoTela titulo="Regime regular">
          CBS, IBS e Imposto Seletivo de cada nota, para empresas do Lucro Presumido ou do Lucro Real, pelas regras da calculadora oficial da Receita.
        </CabecalhoTela>

        {empresa.regime === 'simples' ? (
          <Aviso
            tipo="info"
            compacto
            titulo="Esta empresa está cadastrada no Simples Nacional"
            acoes={
              <BotaoLink href={hrefDe('simples')} tamanho="pequeno">
                Ir para o Simples Nacional
              </BotaoLink>
            }
          >
            No Simples o imposto do mês é o DAS, calculado na tela Simples Nacional. Use esta tela só se a empresa for do Lucro Presumido ou do Lucro Real, ou se optou por pagar a CBS e o IBS fora do DAS (possível a partir de 2027).
          </Aviso>
        ) : null}
        <AvisoTamanhoSalvo bytes={salvo.tamanho} />

        {salvo.erro ? (
          <Aviso
            tipo="erro"
            titulo="O trabalho salvo não abriu"
            acoes={
              <Botao variante="secundario" onClick={salvo.recarregar}>
                Tentar de novo
              </Botao>
            }
          >
            {salvo.erro} Nada foi apagado. Enquanto não abrir, o que você fizer aqui não será salvo.
          </Aviso>
        ) : null}

        {salvo.carregando ? (
          <Carregando>Abrindo o trabalho salvo…</Carregando>
        ) : (
          <>
            <Etapa
              numero={1}
              total={3}
              id="reg-notas"
              titulo="Suas notas fiscais"
              estado={ops.length ? 'feita' : 'atual'}
              resumo={ops.length ? `${plural(ops.length, 'nota na conferência', 'notas na conferência')}${fora ? `, ${plural(fora, 'fora do cálculo', 'fora do cálculo')}` : ''}.` : undefined}
            >
              <div className="pilha">
                <p className="dica reg-largura-texto">
                  No regime regular a CBS e o IBS são calculados nota a nota, sobre cada item. A classificação tributária (<Termo id="cclasstrib" />) define reduções, isenções e regimes específicos.
                </p>
                {avisoSemNotas ? (
                  <Aviso id="reg-mes-sem-notas" tipo="info" compacto titulo={`Ainda não há notas de ${mesLongo(avisoSemNotas)}`}>
                    Envie aqui embaixo os arquivos das notas desse mês ou digite uma operação.
                  </Aviso>
                ) : null}
                <ZonaDeArquivos
                  aoLer={aoLer}
                  titulo="Arraste aqui os XMLs ou PDFs das notas"
                  dica="O XML traz NCM ou NBS, classificação e valores de cada item; do DANFSe (PDF) lemos o que está impresso. Aceita também ZIP, pasta inteira e eventos de cancelamento."
                  desabilitado={Boolean(salvo.erro)}
                />
                {preparo ? (
                  <Carregando>
                    {preparo.pausa != null
                      ? `O servidor pediu uma pausa (limite de envios por minuto); continuando em ${preparo.pausa} s…`
                      : `Preparando as notas para a conferência: ${inteiroBR(preparo.feitas)} de ${inteiroBR(preparo.total)}…`}
                  </Carregando>
                ) : null}
                {falhasPreparo.length ? (
                  <Aviso
                    tipo="erro"
                    titulo={`${plural(
                      falhasPreparo.reduce((s, f) => s + f.lote.length, 0),
                      'nota lida não foi preparada',
                      'notas lidas não foram preparadas',
                    )} para a conferência`}
                    acoes={
                      <>
                        <Botao variante="secundario" tamanho="pequeno" onClick={tentarPreparoDeNovo} disabled={Boolean(preparo)}>
                          Tentar de novo
                        </Botao>
                        <Botao variante="discreto" tamanho="pequeno" onClick={() => setFalhasPreparo([])}>
                          Descartar
                        </Botao>
                      </>
                    }
                  >
                    {[...new Set(falhasPreparo.map((f) => f.erro))].join(' ')}
                  </Aviso>
                ) : null}
                <details className="reg-manual" open={manualAberto} onToggle={(e) => setManualAberto(e.currentTarget.open)}>
                  <summary>Prefiro digitar uma operação</summary>
                  {manualAberto ? <FormularioManual proximoSeq={dados.seq + 1} aoAdicionar={adicionarManual} /> : null}
                </details>
              </div>
            </Etapa>

            <Etapa
              numero={2}
              total={3}
              id="reg-conferencia"
              titulo="Confira antes de calcular"
              estado={!ops.length ? 'pendente' : resultado && !desatualizado ? 'feita' : 'atual'}
              resumo={ops.length ? (pendencias.length ? `${plural(pendencias.length, 'coisa para resolver', 'coisas para resolver')} antes de calcular.` : ativas.length ? 'Pronto para calcular.' : 'Todas as notas estão fora do cálculo.') : undefined}
            >
              {!ops.length ? (
                <EstadoVazio
                  titulo="Nenhuma nota para conferir ainda"
                  acao={
                    <Botao
                      variante="secundario"
                      onClick={() => {
                        setManualAberto(true);
                        setTimeout(() => document.getElementById('reg-manual-municipio')?.focus(), 0);
                      }}
                    >
                      Digitar uma operação
                    </Botao>
                  }
                >
                  Envie os XMLs ou PDFs das notas no passo 1. Elas aparecem aqui para você conferir a data, o município do IBS e a classificação de cada item.
                </EstadoVazio>
              ) : (
                <div className="pilha-larga">
                  <div className="pilha">
                    <p className="dica reg-largura-texto">
                      Confira a data, o município onde o IBS é devido e a classificação de cada item. Quando a nota não traz a classificação, usamos 000001 (tributação integral).
                    </p>
                    {ops.some((o) => o.tipo !== 'Digitado') ? (
                      <p className="dica reg-largura-texto">
                        {cnpj ? (
                          <>
                            Notas emitidas por outro CNPJ que não o de {empresa.nome} ({formatarDocumento(cnpj)}) ficam fora do cálculo; use &quot;Incluir mesmo assim&quot; quando for receita da empresa.
                          </>
                        ) : (
                          <>
                            Sem CNPJ cadastrado, consideramos da empresa o CNPJ que mais aparece nas notas. <a href="#/empresas">Cadastre o CNPJ</a> para a regra ficar exata.
                          </>
                        )}
                      </p>
                    ) : null}
                    {tem2026 ? <Aviso2026 /> : null}
                    <ResumoPendencias ref={tituloPendencias} pendencias={pendencias} />
                    <AplicarMunicipio semMunicipio={semMunicipio} aoAplicar={aplicarMunicipio} />
                  </div>

                  <div className="pilha">
                    <div className="reg-filtros nao-imprimir" role="search" aria-label="Filtrar as notas da conferência">
                      <Campo
                        id="reg-busca"
                        type="search"
                        rotulo="Buscar nas notas"
                        placeholder="Número, cliente, arquivo, NCM, cidade…"
                        value={busca}
                        onChange={(e) => {
                          setBusca(e.target.value);
                          setSoNota(null);
                        }}
                        classeCampo="reg-filtro-busca"
                      />
                      <Selecao
                        id="reg-filtro"
                        rotulo="Mostrar"
                        valor={filtro}
                        aoMudar={(v) => {
                          setFiltro(v as Filtro);
                          setSoNota(null);
                        }}
                        opcoes={(['todas', 'pendencias', 'fora'] as Filtro[]).map((f) => ({ valor: f, rotulo: `${ROTULOS_FILTRO[f]} (${inteiroBR(contagem(f))})` }))}
                      />
                      <Botao variante="discreto" tamanho="pequeno" onClick={() => setLimpar(true)} className="reg-remover-todas">
                        Remover todas as notas
                      </Botao>
                    </div>
                    {notaDoFiltro ? (
                      <Aviso
                        tipo="info"
                        compacto
                        acoes={
                          <Botao variante="secundario" tamanho="pequeno" onClick={() => setSoNota(null)}>
                            Mostrar todas
                          </Botao>
                        }
                      >
                        Mostrando só {tituloOperacao(notaDoFiltro)}.
                      </Aviso>
                    ) : null}
                    <p id="reg-contagem" className="dica" tabIndex={-1} aria-live="polite">
                      {linhas.length === ops.length ? `${plural(ops.length, 'nota', 'notas')} na conferência.` : `Mostrando ${inteiroBR(linhas.length)} de ${plural(ops.length, 'nota', 'notas')}.`}
                    </p>
                    {linhas.length ? (
                      <TabelaRevisao linhas={linhas} />
                    ) : (
                      <EstadoVazio
                        titulo="Nenhuma nota com esse filtro"
                        acao={
                          <Botao
                            variante="secundario"
                            onClick={() => {
                              setBusca('');
                              setFiltro('todas');
                              setSoNota(null);
                            }}
                          >
                            Mostrar todas as notas
                          </Botao>
                        }
                      >
                        {filtro === 'pendencias' ? 'Nada precisa de ajuste agora.' : 'Mude a busca ou o filtro para ver as outras notas.'}
                      </EstadoVazio>
                    )}
                  </div>

                  {precisaAliquotas ? <FormularioAliquotas aliquotas={dados.aliquotas} aoMudar={mudarAliquotas} mostrarFaltas={tentou} /> : null}

                  <div className="pilha">
                    <div className="linha-acoes">
                      <Botao onClick={() => void calcular()} ocupado={Boolean(calculo)} textoOcupado={textoCalculando}>
                        {resultado ? 'Calcular de novo' : 'Calcular CBS, IBS e Imposto Seletivo'}
                      </Botao>
                      <span className="dica">
                        {plural(ativas.length, 'nota entra', 'notas entram')} no cálculo{fora ? `; ${plural(fora, 'fica', 'ficam')} de fora` : ''}.
                      </span>
                    </div>
                    {desatualizado ? <p className="dica">O resultado abaixo é de antes das últimas mudanças.</p> : null}
                    {erroCalculo ? (
                      <Aviso tipo="erro" anunciar>
                        {erroCalculo}
                      </Aviso>
                    ) : null}
                  </div>
                </div>
              )}
            </Etapa>

            <Etapa
              numero={3}
              total={3}
              id="reg-resultado"
              titulo="Resultado"
              estado={resultado ? 'atual' : 'pendente'}
              resumo={resultado ? (desatualizado ? 'Desatualizado: calcule de novo.' : `Calculado em ${dataHoraBR(resultado.calculadoEm)}.`) : 'Aparece aqui depois de calcular.'}
            >
              {resultado ? <Resultado resultado={resultado} ops={ops} desatualizado={desatualizado} mesVelho={mesVelho} aoRecalcular={() => void calcular()} nomeEmpresa={empresa.nome} /> : null}
            </Etapa>
          </>
        )}

        <DialogoItem op={editando ? (ops.find((o) => o.notaId === editando.notaId) ?? null) : null} i={editando?.item ?? 0} aoFechar={() => setEditando(null)} />

        <Dialogo
          aberto={limpar}
          aoFechar={() => setLimpar(false)}
          alerta
          titulo={ops.length === 1 ? 'Remover a nota da conferência?' : `Remover as ${inteiroBR(ops.length)} notas da conferência?`}
          descricao="O resultado calculado também sai. Os arquivos das notas continuam no seu computador: para trazê-las de volta, envie de novo."
          acoes={
            <>
              <Botao variante="secundario" onClick={() => setLimpar(false)}>
                Cancelar
              </Botao>
              <Botao variante="perigo" onClick={removerTodas}>
                Remover todas
              </Botao>
            </>
          }
        />
      </div>
    </Contexto.Provider>
  );
}
