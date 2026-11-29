// Tela "Gerar DANFSe" (#/danfse): NFS-e XMLs (files, folders, ZIPs) → DANFSe PDFs, one request per
// XML to POST /api/danfse (src/danfse/modulo.js). Per note: situação (watermark) and canhoto; for
// all: the mode (corrigido, default, or byte-identical to the official generator), remembered per
// company with useEstadoSalvo(empresa.id, 'danfse'). PDFs are generated as soon as the files come
// in and again whenever an option of a note with a PDF changes, so a PDF on screen always matches
// its options. Nothing is saved but the preferences: files and PDFs live in this page only.
// No preview: the page CSP (object-src 'none', no frame-src) blocks showing a blob: PDF, so the
// PDFs are only downloaded.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ehAbortado, ErroApi } from '../../lib/api';
import { anunciar } from '../../lib/anunciar';
import { expandirArquivos, nomeDeOrigem, type ArquivoIgnorado } from '../../lib/arquivos';
import { baixarArquivo } from '../../lib/csv';
import { hoje } from '../../lib/datas';
import { useEmpresas } from '../../lib/empresas';
import { brl, dataBR, plural } from '../../lib/formato';
import { useInfo } from '../../lib/info';
import { useEstadoSalvo } from '../../lib/persistencia';
import { Aviso, Botao, CabecalhoTela, Selecao, Tabela, type ColunaTabela } from '../../ui';
import { CORRECOES } from './correcoes';
import { gerarPdf, type ResultadoPdf } from './gerar';
import {
  aplicarSituacoes,
  comArquivo,
  estadoDoItem,
  opcoesDoItem,
  pdfEmDia,
  reenfileirar,
  resumoGeracao,
  resumoLeitura,
  rotuloItem,
  trocaArquivo,
  type EventoGuardado,
  type ItemDanfse,
} from './itens';
import { LIMITE_XML, mesmasOpcoes, nomePdf, nomesUnicos, nomeZip, normalizarPreferencias, PREFERENCIAS_PADRAO, rotuloSituacao, SITUACOES, tamanho, type Modo, type PreferenciasDanfse } from './regras';
import { lerXml, type LeituraNfse, type Situacao } from './xml';
import { ZonaXml } from './ZonaXml';
import './danfse.css';

interface Progresso {
  feitos: number;
  nome: string;
  pausa: number | null;
}

const OPCOES_SITUACAO = SITUACOES.map((s) => ({ valor: String(s.valor), rotulo: s.rotulo }));

export default function TelaDanfse() {
  const { atual: empresa } = useEmpresas();
  const info = useInfo();
  const [salvas, setSalvas] = useEstadoSalvo<PreferenciasDanfse>(empresa?.id ?? null, 'danfse', () => PREFERENCIAS_PADRAO);
  const prefs = normalizarPreferencias(salvas);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  // the list: the ref is the truth for the generation loop, the state draws it
  const [itens, setItensEstado] = useState<ItemDanfse[]>([]);
  const itensRef = useRef<ItemDanfse[]>([]);
  const setItens = useCallback((f: (l: ItemDanfse[]) => ItemDanfse[]) => {
    itensRef.current = f(itensRef.current);
    setItensEstado(itensRef.current);
  }, []);
  const eventos = useRef(new Map<string, EventoGuardado>());
  const substituidas = useRef(new Map<string, string | null>());
  const proximoId = useRef(0);

  const [lendo, setLendo] = useState(false);
  const [ignorados, setIgnorados] = useState<ArquivoIgnorado[]>([]);
  const [msgLeitura, setMsgLeitura] = useState('');
  const [msgGeracao, setMsgGeracao] = useState('');
  const [progresso, setProgresso] = useState<Progresso | null>(null);
  const [zipando, setZipando] = useState(false);
  const [erroZip, setErroZip] = useState<string | null>(null);

  const rodando = useRef(false);
  const controle = useRef<AbortController | null>(null);
  const fila = useRef<Promise<void>>(Promise.resolve());
  const montado = useRef(true);
  const resumoRef = useRef<HTMLParagraphElement>(null);
  const areaLeitura = useRef<HTMLDivElement>(null);
  const canhotoGeral = useRef<HTMLInputElement>(null);
  const idModo = useId();
  const idProgresso = useId();

  useEffect(() => {
    // set here too: StrictMode (dev) runs the cleanup once and mounts again
    montado.current = true;
    return () => {
      montado.current = false;
      controle.current?.abort();
    };
  }, []);

  const atualizarItem = useCallback(
    (id: string, mudar: Partial<ItemDanfse>) => setItens((l) => l.map((i) => (i.id === id ? { ...i, ...mudar } : i))),
    [setItens],
  );

  // Focus goes to the summary after it is drawn, and only when nothing else holds the focus (the
  // button pressed is gone, or the person is still on the drop zone).
  const [pedidoFoco, setPedidoFoco] = useState(0);
  const focarResumo = useCallback(() => setPedidoFoco((n) => n + 1), []);
  useEffect(() => {
    if (!pedidoFoco) return;
    const ativo = document.activeElement;
    const livre = !ativo || ativo === document.body || ativo.closest('.tela-cabecalho') != null || areaLeitura.current?.contains(ativo);
    if (!livre) return;
    // the summary is gone when the list became empty: back to the file picker
    if (resumoRef.current) resumoRef.current.focus();
    else areaLeitura.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [pedidoFoco]);

  // ── generation queue: one XML at a time, items with naFila ─────────────────
  const processar = useCallback(async () => {
    if (rodando.current || !montado.current) return;
    rodando.current = true;
    const ctl = new AbortController();
    controle.current = ctl;
    let feitos = 0;
    let gerados = 0;
    let falhas = 0;
    let parada: string | null = null;
    try {
      for (;;) {
        if (ctl.signal.aborted) break;
        const item = itensRef.current.find((i) => i.naFila && !i.gerando);
        if (!item) break;
        const opcoes = opcoesDoItem(item, prefsRef.current.modo);
        setProgresso({ feitos, nome: rotuloItem(item), pausa: null });
        atualizarItem(item.id, { gerando: true, erro: null });
        let r: ResultadoPdf;
        try {
          r = await gerarPdf(item.arquivo, opcoes, {
            signal: ctl.signal,
            aoPausar: (s) => setProgresso((p) => (p ? { ...p, pausa: s } : p)),
          });
        } catch (e) {
          if (ehAbortado(e)) {
            atualizarItem(item.id, { gerando: false });
            break;
          }
          r = { ok: false, erro: { mensagem: e instanceof ErroApi ? e.message : 'Não foi possível gerar o PDF.', detalhe: null }, parar: false };
        }
        feitos++;
        const agora = itensRef.current.find((i) => i.id === item.id);
        if (!agora) continue; // removed while it was being generated
        if (r.ok) {
          gerados++;
          // an option changed during the request: this PDF is already old, generate again
          const mudou = !mesmasOpcoes(opcoes, opcoesDoItem(agora, prefsRef.current.modo));
          atualizarItem(item.id, { gerando: false, naFila: mudou, pdf: { blob: r.pdf, opcoes } });
        } else {
          falhas++;
          atualizarItem(item.id, { gerando: false, naFila: false, erro: r.erro });
          if (r.parar) {
            parada = r.erro.mensagem;
            break;
          }
        }
      }
    } finally {
      rodando.current = false;
      controle.current = null;
    }
    if (!montado.current) return;
    const cancelado = ctl.signal.aborted;
    let semPdf = 0;
    if (cancelado || parada) {
      semPdf = itensRef.current.filter((i) => i.naFila || i.gerando).length;
      setItens((l) => l.map((i) => (i.naFila || i.gerando ? { ...i, naFila: false, gerando: false } : i)));
    }
    setProgresso(null);
    // nothing to tell: no request was made, or the list was cleared meanwhile
    if ((!feitos && !cancelado) || !itensRef.current.length) return;
    const texto = resumoGeracao({ gerados, falhas, cancelado, semPdf, parada });
    setMsgGeracao(texto);
    anunciar(texto);
    // a run of several notes ends with the focus on the summary (unless the person is elsewhere)
    if (feitos > 1 || cancelado || parada) focarResumo();
  }, [atualizarItem, focarResumo, setItens]);

  // ── files in ────────────────────────────────────────────────────────────
  const adicionar = useCallback(
    async (lista: File[]) => {
      setLendo(true);
      setMsgLeitura('');
      setMsgGeracao('');
      const { arquivos, ignorados: ign } = await expandirArquivos(lista);
      const novosIgnorados = [...ign];
      const novos: ItemDanfse[] = [];
      // access key → the note already in the list, or the index of one read in this same batch
      const porChave = new Map<string, { id: string } | { indice: number }>();
      for (const i of itensRef.current) if (i.leitura.chave) porChave.set(i.leitura.chave, { id: i.id });
      // a note with an error (or that the browser could not read) gets the new file of the same note
      const trocas = new Map<string, { arquivo: File; leitura: LeituraNfse }>();
      let repetidas = 0;
      const eventosLidos: string[] = [];
      for (const f of arquivos) {
        if (/\.pdf$/i.test(f.name)) {
          novosIgnorados.push({ nome: nomeDeOrigem(f), motivo: 'É um PDF. O DANFSe sai do XML da NFS-e: envie o XML.' });
          continue;
        }
        if (f.size > LIMITE_XML) {
          novosIgnorados.push({ nome: nomeDeOrigem(f), motivo: 'Arquivo maior que 5 MB, o limite do gerador. Um XML de NFS-e tem poucos KB.' });
          continue;
        }
        let texto: string;
        try {
          texto = await f.text();
        } catch {
          novosIgnorados.push({ nome: nomeDeOrigem(f), motivo: 'Não foi possível abrir o arquivo.' });
          continue;
        }
        const l = lerXml(texto);
        if (l.tipo === 'outro') {
          novosIgnorados.push({ nome: nomeDeOrigem(f), motivo: l.motivo });
          continue;
        }
        if (l.tipo === 'evento') {
          eventos.current.set(l.chave, { situacao: l.situacao, descricao: l.descricao, arquivo: f.name });
          eventosLidos.push(l.chave);
          continue;
        }
        if (l.substitui) substituidas.current.set(l.substitui, l.numero);
        const ja = l.chave ? porChave.get(l.chave) : undefined;
        if (ja) {
          if ('id' in ja) {
            const antigo = itensRef.current.find((i) => i.id === ja.id);
            if (antigo && trocaArquivo(antigo, l) && !trocas.has(antigo.id)) trocas.set(antigo.id, { arquivo: f, leitura: l });
            else repetidas++;
          } else {
            const antigo = novos[ja.indice];
            if (antigo && trocaArquivo(antigo, l)) novos[ja.indice] = comArquivo(antigo, f, l);
            repetidas++;
          }
          continue;
        }
        if (l.chave) porChave.set(l.chave, { indice: novos.length });
        novos.push({
          id: `d${++proximoId.current}`,
          arquivo: f,
          nome: f.name,
          leitura: l,
          situacao: 0,
          origem: null,
          canhoto: prefsRef.current.canhoto,
          naFila: true,
          gerando: false,
          erro: null,
          pdf: null,
        });
      }
      if (!montado.current) return;
      let marcadas = 0;
      setItens((l) => {
        const atuais = trocas.size
          ? l.map((i) => {
              const t = trocas.get(i.id);
              return t && !i.gerando ? comArquivo(i, t.arquivo, t.leitura) : i;
            })
          : l;
        const r = aplicarSituacoes([...atuais, ...novos], eventos.current, substituidas.current);
        marcadas = r.marcadas;
        return r.itens;
      });
      const naLista = new Set(itensRef.current.map((i) => i.leitura.chave));
      const texto = resumoLeitura({
        adicionadas: novos.length,
        trocadas: trocas.size,
        repetidas,
        eventos: eventosLidos.length,
        marcadas,
        eventosSemNota: eventosLidos.filter((c) => !naLista.has(c)).length,
        ignorados: novosIgnorados.length,
      });
      if (novosIgnorados.length) setIgnorados((x) => [...x, ...novosIgnorados]);
      setMsgLeitura(texto);
      setLendo(false);
      anunciar(texto);
      if (!itensRef.current.some((i) => i.naFila)) focarResumo();
      // not awaited: files dropped during a long run are read right away and join the running queue
      void processar();
    },
    [focarResumo, processar, setItens],
  );

  const receber = useCallback(
    (lista: File[]) => {
      fila.current = fila.current
        .then(() => adicionar(lista))
        .catch(() => {
          setLendo(false);
          const t = 'Não foi possível ler os arquivos. Recarregue a página e tente de novo.';
          setMsgLeitura(t);
          anunciar(t);
        });
    },
    [adicionar],
  );

  // ── options ───────────────────────────────────────────────────────────────
  const mudarModo = (modo: Modo) => {
    if (modo === prefs.modo) return;
    prefsRef.current = { ...prefsRef.current, modo };
    setSalvas((p) => ({ ...normalizarPreferencias(p), modo }));
    setItens((l) => l.map(reenfileirar));
    void processar();
  };

  // The saved mode can arrive after the first files (it loads from the server): PDFs made with
  // another mode go back to the queue, so a PDF on screen always matches the mode shown.
  const modoSalvo = prefs.modo;
  useEffect(() => {
    if (!itensRef.current.some((i) => i.pdf && !i.naFila && !i.gerando && i.pdf.opcoes.modo !== modoSalvo)) return;
    setItens((l) => l.map((i) => (i.pdf && i.pdf.opcoes.modo !== modoSalvo ? reenfileirar(i) : i)));
    void processar();
  }, [modoSalvo, processar, setItens]);

  const mudarCanhotoGeral = (canhoto: boolean) => {
    prefsRef.current = { ...prefsRef.current, canhoto };
    setSalvas((p) => ({ ...normalizarPreferencias(p), canhoto }));
    setItens((l) => l.map((i) => (i.canhoto === canhoto ? i : reenfileirar({ ...i, canhoto }))));
    void processar();
  };

  const mudarItem = (id: string, mudar: { situacao?: Situacao; canhoto?: boolean }) => {
    setItens((l) =>
      l.map((i) => {
        if (i.id !== id) return i;
        const novo: ItemDanfse = { ...i, ...mudar };
        if (mudar.situacao != null && mudar.situacao !== i.situacao) novo.origem = { tipo: 'manual', texto: '' };
        return reenfileirar(novo);
      }),
    );
    void processar();
  };

  const gerarItem = (id: string) => {
    setItens((l) => l.map((i) => (i.id === id ? { ...i, naFila: true, erro: null } : i)));
    void processar();
  };

  const remover = (item: ItemDanfse) => {
    setItens((l) => l.filter((i) => i.id !== item.id));
    anunciar(`${rotuloItem(item)} removida da lista.`);
    // the row and its button are gone: the focus goes to the list summary, not to the page body
    focarResumo();
  };

  const limpar = () => {
    controle.current?.abort();
    setItens(() => []);
    eventos.current.clear();
    substituidas.current.clear();
    setMsgLeitura('');
    setMsgGeracao('');
    setErroZip(null);
    setIgnorados([]);
    anunciar('Lista limpa.');
    areaLeitura.current?.querySelector<HTMLButtonElement>('button')?.focus();
  };

  const cancelar = () => controle.current?.abort();

  // ── downloads ────────────────────────────────────────────────────────────
  const baixar = (i: ItemDanfse) => {
    if (!i.pdf) return;
    baixarArquivo(nomePdf(i.leitura.numero, i.nome, i.pdf.opcoes.stc), i.pdf.blob);
  };

  const modo = prefs.modo;
  const prontos = useMemo(() => itens.filter((i) => pdfEmDia(i, modo) && !i.gerando), [itens, modo]);
  const faltam = useMemo(() => itens.filter((i) => !i.naFila && !i.gerando && !i.erro && !pdfEmDia(i, modo)), [itens, modo]);
  const comErro = itens.filter((i) => i.erro && !i.naFila && !i.gerando).length;
  const ocupado = progresso != null;
  // the total follows the list: files dropped (or options changed) during a run join it
  const totalProgresso = progresso ? progresso.feitos + itens.filter((i) => i.naFila).length : 0;

  const baixarTodos = async () => {
    setErroZip(null);
    const lista = prontos;
    const [unico] = lista;
    if (lista.length === 1 && unico) {
      baixar(unico);
      return;
    }
    setZipando(true);
    try {
      const { zipSync } = await import('fflate');
      const nomes = nomesUnicos(lista.map((i) => nomePdf(i.leitura.numero, i.nome, i.pdf?.opcoes.stc ?? i.situacao)));
      const entradas: Record<string, Uint8Array> = {};
      for (const [k, i] of lista.entries()) if (i.pdf) entradas[nomes[k] ?? `DANFSe-${k + 1}.pdf`] = new Uint8Array(await i.pdf.blob.arrayBuffer());
      // PDFs are already compressed: store them as they are
      const zip = zipSync(entradas, { level: 0 });
      baixarArquivo(nomeZip(hoje()), new Blob([zip as BlobPart], { type: 'application/zip' }));
      anunciar(`ZIP com ${plural(lista.length, 'PDF', 'PDFs')} pronto para salvar.`);
    } catch {
      setErroZip('Não foi possível montar o ZIP. Tente de novo ou baixe os PDFs um a um na lista.');
    } finally {
      setZipando(false);
    }
  };

  // the general canhoto box shows "mixed" when some notes differ from it
  const misto = itens.some((i) => i.canhoto !== prefs.canhoto);
  useEffect(() => {
    if (canhotoGeral.current) canhotoGeral.current.indeterminate = misto;
  }, [misto]);

  const naoLocal = info?.modo === 'servidor';

  const colunas: ColunaTabela<ItemDanfse>[] = [
    {
      id: 'nota',
      titulo: 'Nota',
      principal: true,
      ordenar: (i) => (i.leitura.numero && /^\d+$/.test(i.leitura.numero) ? Number(i.leitura.numero) : rotuloItem(i)),
      celula: (i) => (
        <div className="danfse-nota">
          <span className="danfse-nota-numero">{rotuloItem(i)}</span>
          {i.leitura.homologacao ? <span className="danfse-etiqueta">Nota de teste (homologação)</span> : null}
          {i.leitura.tomador ? <span className="danfse-nota-linha">Tomador: {i.leitura.tomador}</span> : null}
          {i.leitura.numero ? <span className="danfse-nota-linha danfse-nota-arquivo">Arquivo: {i.nome}</span> : null}
        </div>
      ),
    },
    {
      id: 'data',
      titulo: 'Emissão',
      ordenar: (i) => i.leitura.data ?? '',
      celula: (i) => <span className="numero">{i.leitura.data ? dataBR(i.leitura.data) : '—'}</span>,
    },
    {
      id: 'valor',
      titulo: 'Valor do serviço',
      alinhar: 'fim',
      ordenar: (i) => (i.leitura.valor ? Number(i.leitura.valor) : null),
      celula: (i) => brl(i.leitura.valor),
    },
    {
      // situação and canhoto share a column: the table fits a laptop screen without side scroll
      id: 'situacao',
      titulo: 'Situação e canhoto',
      celula: (i) => (
        <div className="danfse-situacao">
          <div className="nao-imprimir">
            <Selecao
              rotulo={`Situação da ${rotuloItem(i)}`}
              rotuloOculto
              opcoes={OPCOES_SITUACAO}
              valor={String(i.situacao)}
              aoMudar={(v) => mudarItem(i.id, { situacao: Number(v) as Situacao })}
            />
          </div>
          <span className="so-impressao">{rotuloSituacao(i.situacao)}</span>
          {i.origem && i.origem.tipo !== 'manual' ? <span className="danfse-nota-linha">{i.origem.texto}</span> : null}
          <label className="opcao danfse-canhoto nao-imprimir">
            <input type="checkbox" checked={i.canhoto} aria-label={`Com canhoto: ${rotuloItem(i)}`} onChange={(e) => mudarItem(i.id, { canhoto: e.target.checked })} />
            <span aria-hidden="true">Com canhoto</span>
          </label>
          <span className="so-impressao">{i.canhoto ? 'Com canhoto' : 'Sem canhoto'}</span>
        </div>
      ),
    },
    {
      id: 'pdf',
      titulo: 'PDF',
      celula: (i) => <CelulaPdf item={i} modo={modo} aoBaixar={baixar} aoGerar={gerarItem} aoRemover={remover} />,
    },
  ];

  return (
    <div className="tela danfse">
      <CabecalhoTela titulo="Gerar DANFSe">Transforma o XML de uma NFS-e no PDF do DANFSe, para imprimir ou enviar ao cliente.</CabecalhoTela>

      <Aviso tipo="info" compacto titulo="O DANFSe é só uma representação da NFS-e">
        Sozinho, o PDF não tem valor fiscal: a nota que vale é a NFS-e registrada no Sistema Nacional, que o cliente confere pelo QR Code do
        DANFSe.{' '}
        {naoLocal
          ? 'O PDF é gerado pela calculadora, no servidor em que ela está publicada; o XML não fica guardado lá.'
          : 'O PDF é gerado neste computador, pela própria calculadora: o XML não vai para nenhum site e nada fica guardado.'}
      </Aviso>

      <section className="danfse-opcoes nao-imprimir" aria-labelledby={`${idModo}-titulo`}>
        <h2 id={`${idModo}-titulo`} className="danfse-titulo-secao">
          Opções do PDF
        </h2>
        <div className="danfse-opcoes-grade">
          <fieldset className="grupo-opcoes">
            <legend>Modelo</legend>
            <label className="opcao">
              <input type="radio" name={`${idModo}-modo`} value="corrigido" checked={modo === 'corrigido'} onChange={() => mudarModo('corrigido')} />
              <span className="opcao-texto">
                <span>Corrigido (recomendado)</span>
                <small>O leiaute do gerador oficial da Receita, com 9 correções para seguir a norma técnica do DANFSe (NT-008).</small>
              </span>
            </label>
            <label className="opcao">
              <input type="radio" name={`${idModo}-modo`} value="fiel" checked={modo === 'fiel'} onChange={() => mudarModo('fiel')} />
              <span className="opcao-texto">
                <span>Igual ao gerador oficial (byte a byte)</span>
                <small>O mesmo PDF que o gerador da Receita produz, inclusive os erros. Use para conferir com um PDF oficial.</small>
              </span>
            </label>
            <details className="danfse-correcoes">
              <summary>O que o modelo corrigido corrige ({CORRECOES.length} pontos)</summary>
              <ol>
                {CORRECOES.map((c) => (
                  <li key={c.titulo}>
                    <strong>{c.titulo}.</strong> {c.texto}
                  </li>
                ))}
              </ol>
            </details>
          </fieldset>
          <div className="danfse-opcoes-canhoto">
            <label className="opcao">
              <input ref={canhotoGeral} type="checkbox" checked={prefs.canhoto} onChange={(e) => mudarCanhotoGeral(e.target.checked)} />
              <span className="opcao-texto">
                <span>Com canhoto de recebimento</span>
                <small>
                  A faixa no alto do DANFSe para o cliente assinar e datar o recebimento. Vale para todas as notas da lista e para as próximas; dá
                  para mudar em cada nota.
                </small>
              </span>
            </label>
            <p className="dica">
              {empresa ? `A calculadora lembra o modelo e o canhoto para ${empresa.nome}.` : 'Cadastre uma empresa para a calculadora lembrar o modelo e o canhoto.'}
            </p>
          </div>
        </div>
      </section>

      <section className="danfse-lista" aria-labelledby={`${idModo}-notas`}>
        <h2 id={`${idModo}-notas`} className="danfse-titulo-secao">
          Notas
        </h2>
        <div ref={areaLeitura} className="zona-arquivos nao-imprimir">
          <ZonaXml aoEscolher={receber} />
          {lendo ? (
            <div className="zona-progresso" role="status">
              <p>Abrindo os arquivos…</p>
            </div>
          ) : null}
          {progresso ? (
            <div className="zona-progresso">
              <label className="zona-progresso-texto" htmlFor={idProgresso}>
                {progresso.pausa != null
                  ? `O servidor pediu uma pausa (limite de pedidos por minuto). Continuando em ${progresso.pausa} s…`
                  : `Gerando ${Math.min(progresso.feitos + 1, totalProgresso)} de ${totalProgresso}: ${progresso.nome}…`}
              </label>
              <progress id={idProgresso} max={Math.max(totalProgresso, 1)} value={progresso.feitos} className={progresso.pausa != null ? 'em-pausa' : undefined}>
                {progresso.feitos} de {totalProgresso}
              </progress>
              <div>
                <Botao variante="secundario" tamanho="pequeno" onClick={cancelar}>
                  Cancelar
                </Botao>
              </div>
            </div>
          ) : null}
          {ignorados.length ? (
            <details className="zona-ignorados">
              <summary>{plural(ignorados.length, 'arquivo ignorado', 'arquivos ignorados')} (não viram DANFSe)</summary>
              <ul>
                {ignorados.map((x, k) => (
                  <li key={`${x.nome}-${k}`}>
                    <span className="zona-falha-nome">{x.nome}</span>: {x.motivo}
                  </li>
                ))}
              </ul>
              <Botao variante="discreto" tamanho="pequeno" onClick={() => setIgnorados([])}>
                Limpar esta lista
              </Botao>
            </details>
          ) : null}
        </div>

        {itens.length || msgLeitura ? (
          <div className="danfse-barra">
            <div className="danfse-resumo">
              <p ref={resumoRef} tabIndex={-1} className="danfse-contagem">
                {itens.length
                  ? [
                      plural(itens.length, 'nota', 'notas'),
                      `${plural(prontos.length, 'PDF pronto', 'PDFs prontos')}`,
                      comErro ? `${comErro} com erro` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Nenhuma nota na lista.'}
              </p>
              {msgLeitura ? <p className="dica">{msgLeitura}</p> : null}
              {msgGeracao && !ocupado ? <p className="dica">{msgGeracao}</p> : null}
            </div>
            {itens.length ? (
              <div className="linha-acoes nao-imprimir">
                {prontos.length ? (
                  <Botao onClick={() => void baixarTodos()} ocupado={zipando} textoOcupado="Montando o ZIP…">
                    {prontos.length === 1 ? 'Baixar o PDF' : `Baixar os ${prontos.length} PDFs (ZIP)`}
                  </Botao>
                ) : null}
                {faltam.length && !ocupado ? (
                  <Botao
                    variante={prontos.length ? 'secundario' : 'primario'}
                    onClick={() => {
                      const ids = new Set(faltam.map((i) => i.id));
                      setItens((l) => l.map((i) => (ids.has(i.id) ? { ...i, naFila: true } : i)));
                      void processar();
                    }}
                  >
                    {faltam.length === 1 ? 'Gerar o PDF que falta' : `Gerar os ${faltam.length} PDFs que faltam`}
                  </Botao>
                ) : null}
                <Botao variante="discreto" onClick={limpar}>
                  Limpar a lista
                </Botao>
              </div>
            ) : null}
          </div>
        ) : null}
        {erroZip ? (
          <Aviso tipo="erro" anunciar compacto>
            {erroZip}
          </Aviso>
        ) : null}

        {itens.length ? <Tabela legenda="Notas e seus PDFs" colunas={colunas} linhas={itens} chave={(i) => i.id} /> : null}
      </section>
    </div>
  );
}

function CelulaPdf({
  item,
  modo,
  aoBaixar,
  aoGerar,
  aoRemover,
}: {
  item: ItemDanfse;
  modo: Modo;
  aoBaixar: (i: ItemDanfse) => void;
  aoGerar: (id: string) => void;
  aoRemover: (i: ItemDanfse) => void;
}) {
  const estado = estadoDoItem(item, modo);
  const rotulo = rotuloItem(item);
  const nome = item.pdf ? nomePdf(item.leitura.numero, item.nome, item.pdf.opcoes.stc) : '';
  // one action button that changes with the state: the focus stays on it while it generates
  let acao: { texto: string; rotulo: string; fazer: () => void; variante: 'primario' | 'secundario' } | null = null;
  if (estado === 'pronto') acao = { texto: 'Baixar PDF', rotulo: `Baixar PDF da ${rotulo}`, fazer: () => aoBaixar(item), variante: 'primario' };
  else if (estado === 'erro') acao = { texto: 'Tentar de novo', rotulo: `Tentar de novo: ${rotulo}`, fazer: () => aoGerar(item.id), variante: 'secundario' };
  else if (estado === 'sem-pdf' || estado === 'desatualizado')
    acao = { texto: estado === 'desatualizado' ? 'Gerar de novo' : 'Gerar PDF', rotulo: `${estado === 'desatualizado' ? 'Gerar de novo' : 'Gerar PDF'}: ${rotulo}`, fazer: () => aoGerar(item.id), variante: 'secundario' };

  return (
    <div className={`danfse-pdf danfse-pdf-${estado}`}>
      <div className="danfse-pdf-estado">
        {estado === 'gerando' ? <span>Gerando o PDF…</span> : null}
        {estado === 'fila' ? <span>Na fila para gerar</span> : null}
        {estado === 'pronto' && item.pdf ? (
          <>
            <span className="danfse-pdf-pronto">PDF pronto ({tamanho(item.pdf.blob.size)})</span>
            <span className="danfse-nota-linha danfse-nota-arquivo">{nome}</span>
          </>
        ) : null}
        {estado === 'desatualizado' ? <span>As opções mudaram: o PDF precisa ser gerado de novo.</span> : null}
        {estado === 'sem-pdf' ? <span>Ainda sem PDF.</span> : null}
        {estado === 'erro' && item.erro ? (
          <>
            <span className="danfse-erro-texto">{item.erro.mensagem}</span>
            {item.erro.detalhe ? (
              <details className="danfse-detalhe">
                <summary>Detalhe técnico</summary>
                <code>{item.erro.detalhe}</code>
              </details>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="linha-acoes nao-imprimir">
        {acao ? (
          <Botao key="acao" variante={acao.variante} tamanho="pequeno" aria-label={acao.rotulo} onClick={acao.fazer}>
            {acao.texto}
          </Botao>
        ) : (
          <Botao key="acao" variante="secundario" tamanho="pequeno" ocupado textoOcupado={estado === 'gerando' ? 'Gerando…' : 'Na fila…'} aria-label={`${estado === 'gerando' ? 'Gerando' : 'Na fila'}: ${rotulo}`}>
            Gerar PDF
          </Botao>
        )}
        <Botao variante="discreto" tamanho="pequeno" aria-label={`Remover ${rotulo} da lista`} onClick={() => aoRemover(item)}>
          Remover
        </Botao>
      </div>
    </div>
  );
}
