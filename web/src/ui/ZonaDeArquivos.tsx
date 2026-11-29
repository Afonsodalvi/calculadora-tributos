// Where invoices come in: drag and drop, file picker, a whole folder, or a .zip of XML/PDF.
// Files go to POST /api/notas one at a time (lib/envio.ts): a progress bar with Cancelar, the
// server's 429 pauses with a countdown, and a list of the files that failed with "Tentar de novo"
// and "Remover". Files dropped while a batch is being sent wait for it.
//   <ZonaDeArquivos aoLer={(notas, eventos) => {
//     const r = receberLeitura(estado, notas, eventos);   // the screen's own rules
//     return r;                                            // { lidas, repetidas, canceladas } for the summary
//   }} />
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ACEITAR, arquivosDoArraste, expandirArquivos, type ArquivoIgnorado } from '../lib/arquivos';
import { enviarArquivos, mensagemLendo, mensagemPausa, resumoLeitura, type FalhaEnvio, type ProgressoEnvio } from '../lib/envio';
import { plural } from '../lib/formato';
import type { EventoCancelamento, NotaLida } from '../lib/tipos';
import { Botao } from './Botao';
import './ZonaDeArquivos.css';

export interface ResumoRecebimento {
  lidas?: number;
  repetidas?: number;
  canceladas?: number;
}

export interface ZonaDeArquivosProps {
  aoLer: (notas: NotaLida[], eventos: EventoCancelamento[]) => ResumoRecebimento | void;
  titulo?: ReactNode;
  dica?: ReactNode;
  desabilitado?: boolean;
  /** show "Escolher uma pasta" (default true) */
  permitirPasta?: boolean;
}

type Fase = 'parado' | 'preparando' | 'enviando';

export function ZonaDeArquivos({
  aoLer,
  titulo = 'Arraste aqui os PDFs ou XMLs das notas',
  dica = 'Aceita DANFSe (PDF), XML de NFS-e e de NF-e/NFC-e, eventos de cancelamento e arquivos ZIP com eles.',
  desabilitado = false,
  permitirPasta = true,
}: ZonaDeArquivosProps) {
  const idDica = useId();
  const entradaArquivos = useRef<HTMLInputElement>(null);
  const entradaPasta = useRef<HTMLInputElement>(null);
  const fila = useRef<Promise<void>>(Promise.resolve());
  const controle = useRef<AbortController | null>(null);
  const aoLerRef = useRef(aoLer);
  aoLerRef.current = aoLer;
  const montado = useRef(true);
  // Set back to true inside the effect: under <StrictMode> React mounts, unmounts and mounts again,
  // and a ref only cleared in the cleanup would stay false and drop every file.
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      controle.current?.abort();
    };
  }, []);

  const [fase, setFase] = useState<Fase>('parado');
  const [arrastando, setArrastando] = useState(0);
  const [progresso, setProgresso] = useState<ProgressoEnvio | null>(null);
  const [resumo, setResumo] = useState<string>('');
  const [anuncio, setAnuncio] = useState('');
  const [falhas, setFalhas] = useState<FalhaEnvio[]>([]);
  const [ignorados, setIgnorados] = useState<ArquivoIgnorado[]>([]);
  const [faltaram, setFaltaram] = useState<File[]>([]);

  /** bumped by "Cancelar o envio": batches already waiting in the queue do not start */
  const geracao = useRef(0);

  const processar = useCallback(async (lista: File[], jaExpandidos = false, minha = geracao.current) => {
    if (!lista.length || !montado.current) return;
    setFase('preparando');
    setResumo('');
    const { arquivos, ignorados: ign } = jaExpandidos ? { arquivos: lista, ignorados: [] } : await expandirArquivos(lista);
    // cancelled while the files were being opened ("Abrindo os arquivos…")
    if (geracao.current !== minha) {
      if (montado.current) setFase('parado');
      return;
    }
    if (ign.length) setIgnorados((x) => [...x, ...ign]);
    if (!arquivos.length) {
      setFase('parado');
      setResumo(ign.length ? 'Nenhum arquivo de nota para enviar.' : '');
      return;
    }
    const ctl = new AbortController();
    controle.current = ctl;
    setFase('enviando');
    setAnuncio(`Enviando ${plural(arquivos.length, 'arquivo', 'arquivos')}.`);
    let pausaAnunciada = false;
    const r = await enviarArquivos(arquivos, {
      signal: ctl.signal,
      aoProgresso: (p) => {
        if (!montado.current) return;
        setProgresso(p);
        if (p.pausa != null && !pausaAnunciada) {
          pausaAnunciada = true;
          setAnuncio(`O servidor pediu uma pausa de ${p.pausa} segundos. O envio continua sozinho.`);
        }
        if (p.pausa == null) pausaAnunciada = false;
      },
    });
    controle.current = null;
    if (!montado.current) return;
    const recebido = r.notas.length || r.eventos.length ? (aoLerRef.current(r.notas, r.eventos) ?? {}) : {};
    const partes = [
      resumoLeitura({ lidas: recebido.lidas ?? r.notas.length, repetidas: recebido.repetidas, eventos: r.eventos.length, canceladas: recebido.canceladas }),
      r.falhas.length ? `${plural(r.falhas.length, 'arquivo não foi lido', 'arquivos não foram lidos')}: veja abaixo.` : '',
      r.cancelado ? `Envio cancelado: ${plural(r.naoEnviados.length, 'arquivo ficou', 'arquivos ficaram')} sem enviar.` : '',
      !r.cancelado && r.naoEnviados.length ? `${plural(r.naoEnviados.length, 'arquivo ficou', 'arquivos ficaram')} sem enviar.` : '',
    ].filter(Boolean);
    const texto = partes.join(' ') || 'Nenhuma nota nova.';
    setResumo(texto);
    setAnuncio(texto);
    setFalhas((f) => [...f, ...r.falhas]);
    setFaltaram(r.naoEnviados);
    setProgresso(null);
    setFase('parado');
  }, []);

  const enfileirar = useCallback(
    (lista: File[], jaExpandidos = false) => {
      const minha = geracao.current;
      // one batch at a time (the chain stays whole); a batch waiting when "Cancelar" is pressed is skipped
      fila.current = fila.current
        .then(() => (geracao.current === minha ? processar(lista, jaExpandidos, minha) : undefined))
        .catch(() => {
          if (!montado.current) return;
          setProgresso(null);
          setFase('parado');
          const t = 'Não foi possível abrir os arquivos. Recarregue a página e tente de novo.';
          setResumo(t);
          setAnuncio(t);
        });
    },
    [processar],
  );

  const cancelar = () => {
    geracao.current += 1; // batches waiting in the queue will not start
    controle.current?.abort(); // the batch being sent stops; its files go to "faltaram"
  };

  const tentarDeNovo = (lista: FalhaEnvio[]) => {
    setFalhas((f) => f.filter((x) => !lista.includes(x)));
    enfileirar(
      lista.map((x) => x.arquivo),
      true,
    );
  };

  const ocupado = fase !== 'parado';
  const pausa = progresso?.pausa != null;

  return (
    <div className="zona-arquivos">
      <div
        className={['zona-alvo', arrastando > 0 ? 'zona-ativa' : '', desabilitado ? 'zona-desabilitada' : ''].filter(Boolean).join(' ')}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!desabilitado) setArrastando((n) => n + 1);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = desabilitado ? 'none' : 'copy';
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setArrastando((n) => Math.max(0, n - 1));
        }}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(0);
          if (desabilitado) return;
          const promessa = arquivosDoArraste(e.dataTransfer); // reads the items before the event ends
          void promessa.then((lista) => enfileirar(lista));
        }}
      >
        <svg className="zona-icone" viewBox="0 0 48 48" aria-hidden="true">
          <path d="M12 6h18l8 8v28H12z" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M30 6v8h8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 12v32h24" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.5" />
          <path d="M25 34V20m-5 5 5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="zona-textos">
          <p className="zona-titulo">{titulo}</p>
          <p className="zona-dica" id={idDica}>
            {dica}
          </p>
          <div className="linha-acoes">
            <Botao variante="secundario" disabled={desabilitado} aria-describedby={idDica} onClick={() => entradaArquivos.current?.click()}>
              Escolher arquivos
            </Botao>
            {permitirPasta ? (
              <Botao variante="discreto" disabled={desabilitado} onClick={() => entradaPasta.current?.click()}>
                Escolher uma pasta inteira
              </Botao>
            ) : null}
          </div>
        </div>
        <input
          ref={entradaArquivos}
          type="file"
          multiple
          accept={ACEITAR}
          hidden
          tabIndex={-1}
          onChange={(e) => {
            enfileirar([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        <input
          ref={entradaPasta}
          type="file"
          multiple
          hidden
          tabIndex={-1}
          {...{ webkitdirectory: '', directory: '' }}
          onChange={(e) => {
            enfileirar([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>

      {ocupado ? (
        <div className="zona-progresso">
          {fase === 'preparando' ? (
            <p>Abrindo os arquivos…</p>
          ) : progresso ? (
            <>
              <label className="zona-progresso-texto" htmlFor={`${idDica}-progresso`}>
                {pausa ? mensagemPausa(progresso) : mensagemLendo(progresso)}
              </label>
              <progress id={`${idDica}-progresso`} max={progresso.total} value={progresso.indice} className={pausa ? 'em-pausa' : undefined}>
                {progresso.indice} de {progresso.total}
              </progress>
            </>
          ) : null}
          <div>
            <Botao variante="secundario" tamanho="pequeno" onClick={cancelar}>
              Cancelar o envio
            </Botao>
          </div>
        </div>
      ) : null}

      <p className="sr-only" role="status" aria-live="polite">
        {anuncio}
      </p>
      {resumo && !ocupado ? <p className="zona-resumo">{resumo}</p> : null}

      {faltaram.length && !ocupado ? (
        <div className="linha-acoes">
          <Botao
            variante="secundario"
            tamanho="pequeno"
            onClick={() => {
              const l = faltaram;
              setFaltaram([]);
              enfileirar(l, true);
            }}
          >
            {faltaram.length === 1 ? 'Enviar o arquivo que faltou' : `Enviar os ${plural(faltaram.length, 'arquivo', 'arquivos')} que faltaram`}
          </Botao>
        </div>
      ) : null}

      {falhas.length ? (
        <div className="zona-falhas">
          <div className="zona-falhas-topo">
            <p className="zona-falhas-titulo">{plural(falhas.length, 'arquivo não foi lido', 'arquivos não foram lidos')}</p>
            {falhas.length > 1 ? (
              <Botao variante="discreto" tamanho="pequeno" disabled={ocupado} onClick={() => tentarDeNovo(falhas)}>
                Tentar todos de novo
              </Botao>
            ) : null}
          </div>
          <ul>
            {falhas.map((f, i) => (
              <li key={`${f.nome}-${i}`}>
                <div className="zona-falha-texto">
                  <span className="zona-falha-nome">{f.nome}</span>
                  <span>{f.erro}</span>
                </div>
                <div className="linha-acoes">
                  <Botao variante="secundario" tamanho="pequeno" disabled={ocupado} onClick={() => tentarDeNovo([f])} aria-label={`Tentar de novo: ${f.nome}`}>
                    Tentar de novo
                  </Botao>
                  <Botao variante="discreto" tamanho="pequeno" onClick={() => setFalhas((x) => x.filter((y) => y !== f))} aria-label={`Remover da lista: ${f.nome}`}>
                    Remover
                  </Botao>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {ignorados.length ? (
        <details className="zona-ignorados">
          <summary>{plural(ignorados.length, 'arquivo ignorado', 'arquivos ignorados')} (não são notas)</summary>
          <ul>
            {ignorados.map((x, i) => (
              <li key={`${x.nome}-${i}`}>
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
  );
}
