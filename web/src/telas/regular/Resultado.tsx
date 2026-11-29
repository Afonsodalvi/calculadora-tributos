// "Resultado": one month guide per month (CBS, IBS estadual and municipal, IS), the invoices left out,
// and "Nota por nota" with each operation's official answer, the check against the values printed on
// the invoice, the errors with a way to the field that caused them, and the IBS/CBS XML.
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { anunciar } from '../../lib/anunciar';
import { copiarTexto } from '../../lib/copiar';
import { baixarArquivo, baixarCsv, nomeDeArquivo, periodoDeArquivo } from '../../lib/csv';
import { paraNumero } from '../../lib/decimal';
import { brl, capital, dataBR, inteiroBR, mesLongo, pctBR, plural } from '../../lib/formato';
import { imprimir } from '../../lib/imprimir';
import { conferenciaComNota, ESTADOS_ITEM, errosDoResultado, MSG_ANTES_DE_2026 } from '../../lib/regras/regular';
import type { Decimal, ObjetoRoc, OperacaoRegular, ResultadoRegular } from '../../lib/tipos';
import { Aviso, Botao, Desatualizado, GuiaDoMes, Tabela, type ColunaTabela } from '../../ui';
import { useRegular } from './contexto';
import { errosDoCalculo, ROTULO_CAMPO, textoErro, type ErroDeCampo } from './erros';
import { tituloOperacao, todosCalculados, type ResultadoSalvo } from './estado';
import { COLUNAS_ITENS, COLUNAS_RESUMO, linhasItens, linhasResumo } from './exportar';
import { gerarXml, montarZip, nomeXml, situacaoXml } from './xml';

// ── XML cache (per calculation, in memory) ──────────────────────────────────

interface EstadoXml {
  gerando?: boolean;
  texto?: string;
  erro?: string;
}

interface ContextoXml {
  estado: (notaId: string) => EstadoXml;
  obter: (x: ResultadoRegular) => Promise<string | null>;
}

const XmlContexto = createContext<ContextoXml | null>(null);

function useXml(): ContextoXml {
  const c = useContext(XmlContexto);
  if (!c) throw new Error('useXml fora do resultado');
  return c;
}

/** Same look as ui/Desatualizado but silent: one live announcement at the top is enough. */
function SeloDesatualizado() {
  return <span className="desatualizado">Desatualizado</span>;
}

const tituloDoResultado = (x: ResultadoRegular): string => tituloOperacao({ tipo: x.tipo as OperacaoRegular['tipo'], numero: x.numero, notaId: x.notaId });

// ── Pieces of a row ─────────────────────────────────────────────────────────

function CelulaXml({ x }: { x: ResultadoRegular }) {
  const xml = useXml();
  const [copiado, setCopiado] = useState(false);
  const s = situacaoXml(x);
  if (!s.disponivel) return <span className="reg-sub">{s.motivo}</span>;
  const e = xml.estado(x.notaId);
  const t = tituloDoResultado(x);
  return (
    <div className="reg-xml">
      <div className="linha-acoes">
        <Botao
          variante="secundario"
          tamanho="pequeno"
          ocupado={e.gerando}
          textoOcupado="Gerando…"
          aria-label={`Baixar XML: ${t}`}
          onClick={async () => {
            const texto = await xml.obter(x);
            if (texto != null) baixarArquivo(nomeXml(x), texto, 'application/xml;charset=utf-8');
          }}
        >
          Baixar XML
        </Botao>
        <Botao
          variante="discreto"
          tamanho="pequeno"
          aria-label={`Copiar XML: ${t}`}
          onClick={async () => {
            const texto = await xml.obter(x);
            if (texto == null) return;
            const ok = await copiarTexto(texto);
            setCopiado(ok);
            anunciar(ok ? 'XML copiado.' : 'Não foi possível copiar. Use "Baixar XML".');
            if (ok) setTimeout(() => setCopiado(false), 2500);
          }}
        >
          {copiado ? 'Copiado' : 'Copiar XML'}
        </Botao>
      </div>
      {e.erro ? <p className="campo-erro">{e.erro}</p> : null}
      {e.texto ? (
        <details className="reg-xml-ver nao-imprimir">
          <summary>Ver o XML</summary>
          <pre className="reg-pre">{e.texto}</pre>
        </details>
      ) : null}
    </div>
  );
}

function BotaoCorrigir({ e, x }: { e: ErroDeCampo; x: ResultadoRegular }) {
  const ctx = useRegular();
  if (e.campo === 'geral' || e.campo === 'tpDoc') return null;
  const onde = e.item != null ? `item ${numeroDoItem(x, e.item)} de ${tituloDoResultado(x)}` : tituloDoResultado(x);
  return (
    <Botao
      variante="discreto"
      tamanho="pequeno"
      aria-label={`Corrigir: ${ROTULO_CAMPO[e.campo]}, ${onde}`}
      onClick={() => ctx.pedirFoco({ notaId: x.notaId, campo: e.campo, item: e.item })}
    >
      Corrigir: {ROTULO_CAMPO[e.campo]}
    </Botao>
  );
}

const temValor = (v: Decimal | undefined | null): v is Decimal => v != null && v !== '';

/** Pending or suspended amounts anywhere in the item's answer (vIBSPendSusp, vCBSPendSusp). */
function pendentesSuspensos(o: unknown): { chave: string; valor: Decimal }[] {
  const out: { chave: string; valor: Decimal }[] = [];
  const andar = (v: unknown, prof: number) => {
    if (!v || typeof v !== 'object' || prof > 6) return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (/PendSusp$/.test(k) && (typeof x === 'string' || typeof x === 'number')) out.push({ chave: k, valor: x });
      else andar(x, prof + 1);
    }
  };
  andar(o, 0);
  return out;
}

const NOMES_PEND: Record<string, string> = { vIBSPendSusp: 'IBS pendente ou suspenso', vCBSPendSusp: 'CBS pendente ou suspensa' };
const NOMES_MEMORIA: Record<string, string> = { cbs: 'CBS', ibsUF: 'IBS estadual', ibsMun: 'IBS municipal' };

function Formula({ nome, base, aliq, valor }: { nome: string; base: Decimal | undefined; aliq: Decimal | undefined; valor: Decimal | undefined }) {
  return (
    <p className="reg-formula numero">
      {nome}: {brl(base)} × {pctBR(aliq)} = {brl(valor)}
    </p>
  );
}

function DetalheItem({ o, erros, x }: { o: ObjetoRoc; erros: ErroDeCampo[]; x: ResultadoRegular }) {
  const ib = o.tribCalc?.IBSCBS;
  const g = ib?.gIBSCBS;
  const is = o.tribCalc?.IS as Record<string, Decimal | string | undefined> | undefined;
  const reg = g?.gTribRegular as Record<string, Decimal | undefined> | undefined;
  const gov = g?.gTribCompraGov as Record<string, Decimal | undefined> | undefined;
  const pend = pendentesSuspensos(o.tribCalc);
  const reducao = g?.gCBS?.gRed?.pRedAliq;
  return (
    <section className="reg-detalhe-item">
      <h4>
        Item {o.nObj}: {ESTADOS_ITEM[o.estadoItem ?? ''] ?? o.estadoItem ?? 'sem resposta'}
      </h4>
      {ib ? (
        <p>
          CST {ib.CST ?? '—'}, classificação {ib.cClassTrib ?? '—'}.
        </p>
      ) : null}
      {g ? (
        <>
          <Formula nome="CBS" base={g.vBC} aliq={g.gCBS?.gRed?.pAliqEfet ?? g.gCBS?.pCBS} valor={g.gCBS?.vCBS} />
          <Formula nome="IBS estadual" base={g.vBC} aliq={g.gIBSUF?.gRed?.pAliqEfet ?? g.gIBSUF?.pIBSUF} valor={g.gIBSUF?.vIBSUF} />
          <Formula nome="IBS municipal" base={g.vBC} aliq={g.gIBSMun?.gRed?.pAliqEfet ?? g.gIBSMun?.pIBSMun} valor={g.gIBSMun?.vIBSMun} />
          {temValor(reducao) && paraNumero(reducao) > 0 ? <p>Redução de {pctBR(reducao)} na alíquota (pela classificação tributária).</p> : null}
        </>
      ) : null}
      {reg ? (
        <p>
          Tributação regular (se a condição do benefício não for cumprida): CST {String(reg.CSTReg ?? '—')}, classificação {String(reg.cClassTribReg ?? '—')}; CBS {pctBR(reg.pAliqEfetRegCBS)} = {brl(reg.vTribRegCBS)}, IBS estadual{' '}
          {pctBR(reg.pAliqEfetRegIBSUF)} = {brl(reg.vTribRegIBSUF)}, IBS municipal {pctBR(reg.pAliqEfetRegIBSMun)} = {brl(reg.vTribRegIBSMun)}.
        </p>
      ) : null}
      {gov ? (
        <p>
          Compra governamental: CBS {pctBR(gov.pAliqCBS)} = {brl(gov.vTribCBS)}, IBS estadual {pctBR(gov.pAliqIBSUF)} = {brl(gov.vTribIBSUF)}, IBS municipal {pctBR(gov.pAliqIBSMun)} = {brl(gov.vTribIBSMun)}.
        </p>
      ) : null}
      {is ? (
        <>
          <p className="reg-formula numero">
            Imposto Seletivo: base {brl(is.vBCIS)}
            {temValor(is.pIS) ? ` × ${pctBR(is.pIS)}` : ''}
            {temValor(is.adRemIS ?? is.pISEspec) && temValor(is.qTrib) ? ` + ${brl(is.adRemIS ?? is.pISEspec)} por ${String(is.uTrib ?? 'unidade')} × ${String(is.qTrib)}` : ''} = {brl(is.vIS)}
          </p>
          {typeof is.memoriaCalculo === 'string' ? <p className="reg-memoria">Imposto Seletivo: {is.memoriaCalculo}</p> : null}
        </>
      ) : null}
      {Object.entries(ib?.memoriaCalculo ?? {}).map(([k, t]) => (
        <p key={k} className="reg-memoria">
          {NOMES_MEMORIA[k] ?? k}: {t}
        </p>
      ))}
      {pend.length ? (
        <p>
          Valores pendentes ou suspensos: {pend.map((p) => `${NOMES_PEND[p.chave] ?? p.chave} ${brl(p.valor)}`).join('; ')}.
        </p>
      ) : null}
      {erros.map((e, k) => (
        <div key={k} className="reg-erro-detalhe">
          <p className="campo-erro">{textoErro(e)}</p>
          {e.detalhe && e.detalhe !== e.mensagem ? <p className="reg-sub">Texto da calculadora oficial: {e.detalhe}</p> : null}
          <BotaoCorrigir e={e} x={x} />
        </div>
      ))}
    </section>
  );
}

/** How the alíquotas were chosen (resolucaoAliquotas), when the official answer brings it. */
function ResolucaoAliquotas({ r }: { r: unknown }) {
  if (!r || typeof r !== 'object') return null;
  const linhas = Object.entries(r as Record<string, unknown>).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length));
  if (!linhas.length) return null;
  return (
    <section className="reg-detalhe-item">
      <h4>Como as alíquotas foram escolhidas</h4>
      <dl className="reg-dl">
        {linhas.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="reg-mono">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function DetalheCalculo({ x, erros }: { x: ResultadoRegular; erros: ErroDeCampo[] }) {
  const ctx = useRegular();
  const [aberto, setAberto] = useState(false);
  const objs = x.resposta?.objetos ?? [];
  const errosOp = erros.filter((e) => e.item == null);
  return (
    <details className="reg-detalhe" onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary>Como foi calculado</summary>
      {aberto || ctx.imprimindo ? (
        <div className="reg-detalhe-corpo">
          {errosOp.map((e, k) => (
            <div key={k} className="reg-erro-detalhe">
              <p className="campo-erro">{textoErro(e)}</p>
              {e.detalhe && e.detalhe !== e.mensagem ? <p className="reg-sub">Texto da calculadora oficial: {e.detalhe}</p> : null}
              <BotaoCorrigir e={e} x={x} />
            </div>
          ))}
          {objs.map((o) => (
            <DetalheItem
              key={o.nObj}
              o={o}
              x={x}
              erros={erros.filter((e) => e.item != null && numeroDoItem(x, e.item) === o.nObj)}
            />
          ))}
          <ResolucaoAliquotas r={(x.resposta as Record<string, unknown>).resolucaoAliquotas} />
          <details className="reg-json nao-imprimir">
            <summary>Requisição enviada à calculadora oficial e resposta</summary>
            <p className="dica">POST /api/calculadora/observabilidade/regime-geral</p>
            <pre className="reg-pre">{JSON.stringify({ requisicao: x.entrada, resposta: x.resposta }, null, 2)}</pre>
          </details>
        </div>
      ) : null}
    </details>
  );
}

/** Number of the item at index `i` of the request (the official answer counts items by number). */
const numeroDoItem = (x: ResultadoRegular, i: number): number => ((x.entrada as { itens?: { numero?: number }[] }).itens ?? [])[i]?.numero ?? i + 1;

const ESTADOS_OK = new Set(['CALCULADO', 'CALCULO_SIMULADO']);

function CelulaNotaResultado({ x, op, erros }: { x: ResultadoRegular; op: OperacaoRegular | undefined; erros: ErroDeCampo[] }) {
  const t = tituloDoResultado(x);
  const conf = x.status === 200 ? conferenciaComNota(op, x) : null;
  const nao = x.status !== 200 ? errosDoResultado(x) : null;
  const ruins = x.status === 200 ? (x.resposta?.objetos ?? []).filter((o) => o.erros?.length || !ESTADOS_OK.has(o.estadoItem ?? '')) : [];
  const semErro = ruins.filter((o) => !o.erros?.length);
  return (
    <div className="reg-nota">
      <strong className="reg-nota-titulo">{t}</strong>
      <span className="reg-sub">{dataBR(x.data)}</span>
      {op?.emitente ? <span className="reg-sub">Emitida por {op.emitente}</span> : null}
      {nao ? (
        <div className="reg-nao-calculada">
          <p>
            <span className="reg-carimbo">Não calculada</span> {nao.antesDe2026 ? MSG_ANTES_DE_2026 : null}
          </p>
          {!nao.antesDe2026
            ? erros.map((e, k) => (
                <div key={k} className="reg-erro-detalhe">
                  <p className="campo-erro">{textoErro(e)}</p>
                  {op ? <BotaoCorrigir e={e} x={x} /> : null}
                </div>
              ))
            : null}
        </div>
      ) : null}
      {ruins.length ? (
        <div className="reg-nao-calculada">
          <p>
            <span className="reg-carimbo">{plural(ruins.length, 'item não calculado', 'itens não calculados')}</span>
          </p>
          {erros.map((e, k) => (
            <div key={k} className="reg-erro-detalhe">
              <p className="campo-erro">
                {e.item != null ? `Item ${numeroDoItem(x, e.item)}: ` : ''}
                {textoErro(e)}
              </p>
              {op ? <BotaoCorrigir e={e} x={x} /> : null}
            </div>
          ))}
          {semErro.map((o) => (
            <p key={o.nObj} className="campo-erro">
              Item {o.nObj}: {ESTADOS_ITEM[o.estadoItem ?? ''] ?? o.estadoItem ?? 'sem resposta'}.
            </p>
          ))}
        </div>
      ) : null}
      {conf == null ? null : conf.length ? (
        <p className="reg-confere-nao">Diferente do destacado na nota: {conf.join('; ')}.</p>
      ) : (
        <p className="reg-confere">Confere com os valores destacados na nota.</p>
      )}
      <DetalheCalculo x={x} erros={erros} />
    </div>
  );
}

// ── The result ──────────────────────────────────────────────────────────────

export interface ResultadoProps {
  resultado: ResultadoSalvo;
  /** every operation (marked), in review order */
  ops: OperacaoRegular[];
  desatualizado: boolean;
  /** this month's invoices changed after the calculation */
  mesVelho: (mes: string) => boolean;
  aoRecalcular: () => void;
  nomeEmpresa: string;
}

export function Resultado({ resultado, ops, desatualizado, mesVelho, aoRecalcular, nomeEmpresa }: ResultadoProps) {
  const ctx = useRegular();
  const { resposta, calculadoEm } = resultado;
  const porNota = useMemo(() => new Map(ops.map((o) => [o.notaId, o])), [ops]);
  const errosPorNota = useMemo(() => new Map(resposta.resultados.map((x) => [x.notaId, errosDoCalculo(x)])), [resposta]);
  const mesesSimulados = useMemo(() => new Set(resposta.resultados.filter((x) => x.simulado).map((x) => x.data?.slice(0, 7))), [resposta]);
  const meses = resposta.resumo.filter((m) => m.mes >= '2026-01');
  const antes = resposta.resumo.filter((m) => m.mes < '2026-01');
  const comXml = useMemo(() => resposta.resultados.filter((x) => situacaoXml(x).disponivel), [resposta]);

  // XML cache of this calculation
  const cache = useRef(new Map<string, EstadoXml>());
  const doCalculo = useRef(calculadoEm);
  if (doCalculo.current !== calculadoEm) {
    doCalculo.current = calculadoEm;
    cache.current = new Map();
  }
  const [, setVersaoXml] = useState(0);
  const atualizarXml = (notaId: string, e: EstadoXml) => {
    cache.current.set(notaId, e);
    setVersaoXml((v) => v + 1);
  };
  const obter = useCallback(async (x: ResultadoRegular): Promise<string | null> => {
    const atual = cache.current.get(x.notaId);
    if (atual?.texto != null) return atual.texto;
    const mapa = cache.current;
    atualizarXml(x.notaId, { gerando: true });
    try {
      const texto = await gerarXml(x);
      if (mapa === cache.current) atualizarXml(x.notaId, { texto });
      return texto;
    } catch (e) {
      const erro = e instanceof Error ? e.message : String(e);
      if (mapa === cache.current) atualizarXml(x.notaId, { erro });
      anunciar(erro);
      return null;
    }
  }, []);
  const xml = useMemo<ContextoXml>(() => ({ estado: (id) => cache.current.get(id) ?? {}, obter }), [obter]);

  const [zip, setZip] = useState<string | null>(null);
  const baixarZip = async () => {
    const arquivos: { nome: string; texto: string }[] = [];
    const falhas: string[] = [];
    for (const [i, x] of comXml.entries()) {
      setZip(`Gerando ${i + 1} de ${comXml.length}…`);
      const texto = await obter(x);
      if (texto == null) falhas.push(tituloDoResultado(x));
      else arquivos.push({ nome: nomeXml(x), texto });
    }
    setZip(null);
    if (arquivos.length) baixarArquivo(`xml-ibscbs-${nomeDeArquivo(nomeEmpresa)}-${periodoDasNotas()}.zip`, await montarZip(arquivos));
    anunciar(falhas.length ? `${plural(arquivos.length, 'XML no ZIP', 'XMLs no ZIP')}. Não foi possível gerar: ${falhas.join(', ')}.` : `${plural(arquivos.length, 'XML baixado', 'XMLs baixados')} num arquivo ZIP.`);
  };

  // file names carry the period of the data (as in the Simples), not today's date
  const periodoDasNotas = () => periodoDeArquivo(ops.map((o) => o.data?.slice(0, 7)));
  const baixarItens = () => {
    const resultados = new Map(resposta.resultados.map((x) => [x.notaId, x]));
    baixarCsv(`regular-notas-e-itens-${nomeDeArquivo(nomeEmpresa)}-${periodoDasNotas()}`, COLUNAS_ITENS, linhasItens(ops, resultados, ctx.nomes as Map<number, string>));
  };
  const baixarResumo = () => baixarCsv(`regular-resumo-por-mes-${nomeDeArquivo(nomeEmpresa)}-${periodoDeArquivo(resposta.resumo.map((m) => m.mes))}`, COLUNAS_RESUMO, linhasResumo(resposta.resumo, mesVelho));

  const colunas: ColunaTabela<ResultadoRegular>[] = [
    {
      id: 'nota',
      titulo: 'Nota',
      principal: true,
      largura: '38%',
      celula: (x) => <CelulaNotaResultado x={x} op={porNota.get(x.notaId)} erros={errosPorNota.get(x.notaId) ?? []} />,
      ordenar: (x) => x.data ?? '',
    },
    { id: 'base', titulo: 'Base', alinhar: 'fim', celula: (x) => brl(x.resposta?.total?.tribCalc?.IBSCBSTot?.vBCIBSCBS), ordenar: (x) => paraNumero(x.resposta?.total?.tribCalc?.IBSCBSTot?.vBCIBSCBS) },
    { id: 'cbs', titulo: 'CBS', alinhar: 'fim', celula: (x) => brl(x.resposta?.total?.tribCalc?.IBSCBSTot?.gCBS?.vCBS), ordenar: (x) => paraNumero(x.resposta?.total?.tribCalc?.IBSCBSTot?.gCBS?.vCBS) },
    { id: 'ibs', titulo: 'IBS', alinhar: 'fim', celula: (x) => brl(x.resposta?.total?.tribCalc?.IBSCBSTot?.gIBS?.vIBS), ordenar: (x) => paraNumero(x.resposta?.total?.tribCalc?.IBSCBSTot?.gIBS?.vIBS) },
    { id: 'is', titulo: 'IS', tituloTexto: 'Imposto Seletivo', alinhar: 'fim', celula: (x) => (x.resposta?.total?.tribCalc?.ISTot ? brl(x.resposta.total.tribCalc.ISTot.vIS) : '—'), ordenar: (x) => paraNumero(x.resposta?.total?.tribCalc?.ISTot?.vIS) },
    { id: 'xml', titulo: 'XML IBS/CBS', celula: (x) => <CelulaXml x={x} /> },
  ];

  const observacao = (mes: string): ReactNode => {
    if (mes.startsWith('2026')) return 'Em 2026 a CBS (0,9%) e o IBS (0,1%) são de teste: vão destacados na nota, mas são compensados com PIS/Cofins. Quem cumpre as obrigações acessórias não paga esse valor a mais.';
    if (mesesSimulados.has(mes)) return 'Simulação: as alíquotas deste ano ainda não estão na tabela oficial, então o cálculo usou as alíquotas que você informou. As reduções e regras da classificação são as oficiais.';
    return 'Estimativa para conferência pela calculadora oficial da Receita. Valem os valores destacados nas notas e apurados nos sistemas da Receita.';
  };

  return (
    <XmlContexto.Provider value={xml}>
      <div className="reg-resultado pilha-larga">
        <div className="reg-resultado-topo">
          <p className="dica">Valores da calculadora oficial da Receita (regime regular), nota a nota, somados por mês.</p>
          <div className="linha-acoes nao-imprimir">
            <Botao variante="secundario" tamanho="pequeno" onClick={() => imprimir(document.getElementById('reg-resultado'))}>
              Imprimir ou salvar em PDF
            </Botao>
            <Botao variante="secundario" tamanho="pequeno" onClick={baixarItens}>
              Baixar notas e itens (CSV)
            </Botao>
            <Botao variante="secundario" tamanho="pequeno" onClick={baixarResumo}>
              Baixar resumo por mês (CSV)
            </Botao>
            {comXml.length ? (
              <Botao variante="secundario" tamanho="pequeno" ocupado={zip != null} textoOcupado={zip ?? 'Gerando…'} onClick={() => void baixarZip()}>
                Baixar todos os XMLs (ZIP, {inteiroBR(comXml.length)})
              </Botao>
            ) : null}
          </div>
        </div>

        {desatualizado ? (
          <div className="reg-desatualizado">
            <Desatualizado texto="Desatualizado: a conferência mudou depois deste cálculo" aoRecalcular={aoRecalcular} />
          </div>
        ) : null}

        {resposta.naoCalculadasSemMes ? (
          <Aviso tipo="alerta" titulo={`${plural(resposta.naoCalculadasSemMes, 'nota sem data válida não foi calculada', 'notas sem data válida não foram calculadas')}`}>
            Informe a data do fato gerador na conferência e calcule de novo. Veja nota por nota abaixo.
          </Aviso>
        ) : null}

        {antes.length ? (
          <Aviso tipo="info" titulo="Notas anteriores a 2026 ficaram de fora">
            {antes.map((m) => `${capital(mesLongo(m.mes))}: ${plural(m.notas + m.notasNaoCalculadas, 'nota', 'notas')}`).join('; ')}. A CBS e o IBS só existem a partir de 2026; notas anteriores não têm esses tributos.
          </Aviso>
        ) : null}

        {meses.length ? (
          <div className="reg-guias">
            {meses.map((m) => {
              const ano = m.mes.slice(0, 4);
              const faltas = [m.notasNaoCalculadas ? plural(m.notasNaoCalculadas, 'nota não calculada', 'notas não calculadas') : '', m.itensNaoCalculados ? plural(m.itensNaoCalculados, 'item não calculado', 'itens não calculados') : ''].filter(Boolean);
              return (
                <GuiaDoMes
                  key={m.mes}
                  id={`reg-mes-${m.mes}`}
                  titulo="CBS, IBS e Imposto Seletivo"
                  rotuloValor="Tributos destacados nas notas"
                  competencia={m.mes}
                  valor={m.notas ? m.total : null}
                  revelar
                  selo={ano === '2026' ? 'Ano de teste (2026)' : mesesSimulados.has(m.mes) ? `Regras de ${ano}, alíquotas informadas` : `Regras de ${ano}`}
                  desatualizado={mesVelho(m.mes) ? <SeloDesatualizado /> : undefined}
                  aviso={
                    faltas.length ? (
                      <Aviso tipo="alerta" compacto>
                        Total incompleto: {faltas.join(' e ')}. Veja nota por nota.
                      </Aviso>
                    ) : undefined
                  }
                  caixas={[
                    // no invoice calculated: no amount (never a false R$ 0,00)
                    { rotulo: 'Base de cálculo somada', valor: m.notas ? brl(m.vBC) : '—', numerico: true },
                    { rotulo: 'IBS (estadual + municipal)', valor: m.notas ? brl(m.vIBS) : '—', numerico: true },
                    { rotulo: 'Notas calculadas', valor: inteiroBR(m.notas), numerico: true },
                  ]}
                  rotuloDivisao="Divisão entre os tributos"
                  divisao={[
                    { chave: 'CBS', rotulo: 'CBS (federal)', valor: m.vCBS },
                    { chave: 'IBSUF', rotulo: 'IBS estadual', valor: m.vIBSUF },
                    { chave: 'IBSMun', rotulo: 'IBS municipal', valor: m.vIBSMun },
                    { chave: 'IS', rotulo: 'Imposto Seletivo', valor: m.vIS },
                  ]}
                  observacao={observacao(m.mes)}
                />
              );
            })}
          </div>
        ) : (
          <Aviso tipo="info">Nenhum mês de 2026 em diante foi calculado.</Aviso>
        )}

        <section aria-labelledby="reg-nota-por-nota" className="pilha">
          <h3 id="reg-nota-por-nota">Nota por nota</h3>
          <Tabela
            className="reg-tabela-resultado"
            legenda="Resultado de cada nota calculada"
            linhas={resposta.resultados}
            chave={(x) => x.notaId}
            colunas={colunas}
            classeLinha={(x) => (todosCalculados(x) ? undefined : 'reg-linha-pendente')}
            janela={ctx.imprimindo ? Number.MAX_SAFE_INTEGER : 300}
          />
        </section>
      </div>
    </XmlContexto.Provider>
  );
}
