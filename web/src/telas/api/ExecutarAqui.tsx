// "Executar aqui": sends one route of the documentation to this same server (same origin, the token
// of this tab when the server needs one) and shows the status and the body. A file answer (the
// DANFSe PDF) is offered as a download. The address, the JSON body and the file can be changed.
import { useId, useRef, useState } from 'react';
import { anunciar } from '../../lib/anunciar';
import { api, ErroApi, type OpcoesApi } from '../../lib/api';
import { baixarArquivo } from '../../lib/csv';
import { Aviso, Botao, Campo, Rotulado, useIdsCampo } from '../../ui';
import { ehTextual, formatarCorpo, recortar, tamanhoBR, validarEndereco, type PartesChamada } from './chamadas';

const STATUS: Record<number, string> = {
  200: 'OK',
  201: 'Criado',
  204: 'Sem conteúdo',
  400: 'Pedido recusado',
  401: 'Precisa de token',
  403: 'Acesso recusado',
  404: 'Não encontrado',
  405: 'Método não aceito',
  406: 'Formato de resposta não aceito',
  413: 'Pedido grande demais',
  415: 'Tipo de conteúdo não aceito',
  422: 'Dados não aceitos',
  429: 'Muitas requisições',
  500: 'Erro interno',
  503: 'Indisponível',
};

type Resposta =
  | { tipo: 'texto'; status: number; conteudo: string; tipoConteudo: string; bytes: number; ms: number; cortado: boolean; simulado: string | null; textoInteiro: string }
  | { tipo: 'arquivo'; status: number; nome: string; blob: Blob; tipoConteudo: string; ms: number }
  | { tipo: 'falha'; mensagem: string };

export interface ExecutarAquiProps {
  metodo: string;
  /** curl parts built with base "" (url = path after /api) */
  partes: PartesChamada;
  /** whether the route takes a JSON body */
  aceitaJson: boolean;
  /** what goes in the file, when the body is a file */
  dicaArquivo: string | null;
  /** suggested name when the answer is a file */
  nomeSaida: string | null;
}

export function ExecutarAqui({ metodo, partes, aceitaJson, dicaArquivo, nomeSaida }: ExecutarAquiProps) {
  const [endereco, setEndereco] = useState(partes.url);
  const [erroEndereco, setErroEndereco] = useState<string | null>(null);
  const [corpo, setCorpo] = useState(() => (partes.corpo != null ? formatarCorpo(partes.corpo) : ''));
  const [erroCorpo, setErroCorpo] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [executando, setExecutando] = useState(false);
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const tituloResposta = useRef<HTMLHeadingElement>(null);
  const base = useId();
  const idsCorpo = useIdsCampo(`${base}-corpo`, true, Boolean(erroCorpo));
  const idsArquivo = useIdsCampo(`${base}-arquivo`, true, Boolean(erroArquivo));
  const temCorpoJson = aceitaJson && !partes.arquivo;

  async function executar() {
    const eEnd = validarEndereco(endereco);
    let eCorpo: string | null = null;
    if (temCorpoJson && corpo.trim()) {
      try {
        JSON.parse(corpo);
      } catch {
        eCorpo = 'O corpo não é um JSON válido. Confira as aspas, as vírgulas e as chaves.';
      }
    }
    const eArq = partes.arquivo && !arquivo ? `Escolha o arquivo a enviar (${partes.arquivo}).` : null;
    setErroEndereco(eEnd);
    setErroCorpo(eCorpo);
    setErroArquivo(eArq);
    if (eEnd || eCorpo || eArq) return;

    const cabecalhos: Record<string, string> = {};
    for (const [k, v] of partes.cabecalhos) {
      if (k.toLowerCase() === 'x-filename') cabecalhos[k] = encodeURIComponent(arquivo?.name ?? v);
      else cabecalhos[k] = v;
    }
    // binario: a file answer (the DANFSe PDF) comes as a Blob in this same request
    const opcoes: OpcoesApi = { method: metodo as OpcoesApi['method'], headers: cabecalhos, binario: true };
    if (partes.arquivo && arquivo) opcoes.body = arquivo;
    else if (temCorpoJson && corpo.trim()) opcoes.body = new Blob([corpo], { type: 'application/json' });
    // no body: no Content-Type either
    if (opcoes.body === undefined) for (const k of Object.keys(cabecalhos)) if (k.toLowerCase() === 'content-type') delete cabecalhos[k];

    const caminho = `/api${endereco.trim()}`;
    setExecutando(true);
    setResposta(null);
    const inicio = performance.now();
    let nova: Resposta;
    try {
      const r = await api(caminho, opcoes);
      const tipoConteudo = r.headers.get('content-type') ?? '';
      if (r.blob && !ehTextual(tipoConteudo)) {
        nova = { tipo: 'arquivo', status: r.status, nome: r.nomeArquivo ?? nomeSaida ?? 'resposta', blob: r.blob, tipoConteudo, ms: performance.now() - inicio };
      } else {
        const formatado = /json/i.test(tipoConteudo) ? formatarCorpo(r.texto) : r.texto;
        const { texto, cortado } = recortar(formatado);
        nova = {
          tipo: 'texto',
          status: r.status,
          conteudo: texto,
          textoInteiro: r.texto,
          cortado,
          tipoConteudo,
          bytes: new Blob([r.texto]).size,
          ms: performance.now() - inicio,
          simulado: r.headers.get('x-warning-dados-simulados'),
        };
      }
    } catch (e) {
      nova = { tipo: 'falha', mensagem: e instanceof ErroApi ? e.message : String(e) };
    }
    setExecutando(false);
    setResposta(nova);
    anunciar(nova.tipo === 'falha' ? nova.mensagem : `Resposta ${nova.status} ${STATUS[nova.status] ?? ''}`.trim());
    requestAnimationFrame(() => tituloResposta.current?.focus());
  }

  return (
    <div className="api-executar pilha">
      <Campo
        rotulo="Endereço"
        prefixo="/api"
        value={endereco}
        onChange={(e) => setEndereco(e.target.value)}
        erro={erroEndereco}
        spellCheck={false}
        autoComplete="off"
        className="api-endereco"
        dica={/[<>{}]/.test(partes.url) ? 'Troque o que está entre < > ou { } por um valor.' : undefined}
      />
      {temCorpoJson ? (
        <Rotulado rotulo="Corpo (JSON)" dica="Pode editar antes de executar." erro={erroCorpo} {...idsCorpo}>
          <div className="campo-caixa">
            <textarea
              id={idsCorpo.idControle}
              className="campo-entrada api-corpo"
              value={corpo}
              onChange={(e) => setCorpo(e.target.value)}
              aria-describedby={idsCorpo.descrito}
              aria-invalid={erroCorpo ? true : undefined}
              spellCheck={false}
              rows={Math.min(14, Math.max(4, corpo.split('\n').length + 1))}
            />
          </div>
        </Rotulado>
      ) : null}
      {partes.arquivo ? (
        <Rotulado rotulo="Arquivo para enviar" dica={dicaArquivo ?? 'O arquivo vai como corpo da requisição.'} erro={erroArquivo} {...idsArquivo}>
          <input
            id={idsArquivo.idControle}
            type="file"
            className="api-arquivo"
            aria-describedby={idsArquivo.descrito}
            aria-invalid={erroArquivo ? true : undefined}
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null);
              setErroArquivo(null);
            }}
          />
        </Rotulado>
      ) : null}
      <div className="linha-acoes">
        <Botao variante="secundario" onClick={() => void executar()} ocupado={executando} textoOcupado="Executando…">
          Executar aqui
        </Botao>
      </div>
      {resposta ? (
        <div className="api-resposta pilha">
          <h6 ref={tituloResposta} tabIndex={-1} className="api-resposta-titulo">
            {resposta.tipo === 'falha' ? 'Sem resposta' : (
              <>
                Resposta{' '}
                <span className={`api-status ${resposta.status < 300 ? 'api-status-ok' : resposta.status < 500 ? 'api-status-aviso' : 'api-status-erro'}`}>
                  <span className="numero">{resposta.status}</span> {STATUS[resposta.status] ?? ''}
                </span>
              </>
            )}
          </h6>
          {resposta.tipo === 'falha' ? <Aviso tipo="erro">{resposta.mensagem}</Aviso> : null}
          {resposta.tipo === 'texto' ? (
            <>
              <p className="dica">
                {resposta.tipoConteudo || 'sem corpo'} · {tamanhoBR(resposta.bytes)} · {Math.round(resposta.ms).toLocaleString('pt-BR')} ms
                {resposta.simulado ? ' · valores simulados pela tabela oficial (x-warning-dados-simulados)' : ''}
              </p>
              {resposta.conteudo ? (
                <pre className="api-codigo api-codigo-resposta" tabIndex={0} aria-label="Corpo da resposta">
                  {resposta.conteudo}
                </pre>
              ) : null}
              {resposta.cortado ? (
                <div className="linha-acoes">
                  <p className="dica">Resposta grande: mostrando só o começo.</p>
                  <Botao variante="secundario" tamanho="pequeno" onClick={() => baixarArquivo('resposta.json', resposta.textoInteiro, resposta.tipoConteudo || 'application/json')}>
                    Baixar a resposta inteira
                  </Botao>
                </div>
              ) : null}
            </>
          ) : null}
          {resposta.tipo === 'arquivo' ? (
            <Aviso
              tipo="sucesso"
              titulo="O servidor devolveu um arquivo."
              acoes={
                <Botao variante="secundario" onClick={() => baixarArquivo(resposta.nome, resposta.blob)}>
                  Baixar {resposta.nome}
                </Botao>
              }
            >
              {resposta.tipoConteudo} · {tamanhoBR(resposta.blob.size)} · {Math.round(resposta.ms).toLocaleString('pt-BR')} ms
            </Aviso>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
