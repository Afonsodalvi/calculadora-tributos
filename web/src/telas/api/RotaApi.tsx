// One route of the documentation: a <details> with the method, path and summary; its body (built
// only when opened) has the description, parameters, example body, the curl and PowerShell lines and
// "Executar aqui".
import { useMemo, useState } from 'react';
import { dicaAntesDeRodar, montarChamada } from '../../lib/regras/apiDoc';
import type { OpenApiDoc } from '../../lib/tipos';
import { Aviso, BotaoCopiar } from '../../ui';
import { alteraDadosSalvos, curlComSaida, extensaoDaResposta, formatarCorpo, lerCurl, montarPowerShell, nomeArquivoSaida, partesComCodigo, type RotaDoc } from './chamadas';
import { ExecutarAqui } from './ExecutarAqui';

export interface RotaApiProps {
  doc: OpenApiDoc;
  rota: RotaDoc;
  /** absolute base of the examples ("http://localhost:5180/api") */
  base: string;
  /** the server requires a token: examples carry the header */
  token: boolean;
}

function TextoComCodigo({ texto }: { texto: string }) {
  return (
    <>
      {partesComCodigo(texto).map((p, i) => (p.codigo ? <code key={i}>{p.texto}</code> : <span key={i}>{p.texto}</span>))}
    </>
  );
}

const NOTA_VERSAO_STATUS =
  'No modo offline (o padrão), "dbAtualizada": false só quer dizer que a calculadora não procurou versões novas na internet. A base em uso é a de "versaoDbLocal".';

export function RotaApi({ doc, rota, base, token }: RotaApiProps) {
  const [aberta, setAberta] = useState(false);
  const { path, metodo, op } = rota;
  return (
    <details className="api-rota" onToggle={(e) => setAberta(e.currentTarget.open)}>
      <summary className="api-rota-resumo">
        <span className={`api-metodo api-metodo-${metodo.toLowerCase()}`}>{metodo}</span>
        <code className="api-caminho">{path}</code>
        {op.summary ? <span className="api-rota-sumario">{op.summary}</span> : null}
      </summary>
      {aberta ? <CorpoRota doc={doc} rota={rota} base={base} token={token} /> : null}
    </details>
  );
}

function CorpoRota({ doc, rota, base, token }: RotaApiProps) {
  const { path, metodo, op } = rota;
  const auth = token ? " -H 'Authorization: Bearer SEU_TOKEN'" : '';
  const chamada = useMemo(() => montarChamada(doc, base, path, metodo, op, { auth }), [doc, base, path, metodo, op, auth]);
  // the same call relative to /api, for "Executar aqui"
  const local = useMemo(() => lerCurl(montarChamada(doc, '', path, metodo, op).curl), [doc, path, metodo, op]);
  const ext = extensaoDaResposta(op);
  const saida = ext ? nomeArquivoSaida(path, ext) : null;
  const curl = curlComSaida(chamada.curl, saida);
  const powershell = montarPowerShell(lerCurl(chamada.curl), { token, saida });
  const parametros = op.parameters ?? [];
  const aceitaJson = Boolean(op.requestBody?.content?.['application/json']);
  const bloqueada = alteraDadosSalvos(metodo, path);

  return (
    <div className="api-rota-corpo pilha">
      {op.description ? (
        <p className="api-descricao">
          <TextoComCodigo texto={op.description} />
        </p>
      ) : null}
      {path === '/versao/status' ? <p className="dica">{NOTA_VERSAO_STATUS}</p> : null}
      {metodo === 'DELETE' && path === '/dados' ? (
        <Aviso tipo="erro" compacto titulo="Esta linha apaga tudo">
          Ela apaga todas as empresas e todos os cálculos salvos nesta calculadora, e não dá para desfazer. Antes, baixe um backup (GET /dados/backup ou a tela Empresas).
        </Aviso>
      ) : null}
      {parametros.length ? (
        <div className="pilha api-parametros">
          <h5>Parâmetros</h5>
          <ul>
            {parametros.map((p) => (
              <li key={`${p.in}-${p.name}`}>
                <code>{p.name}</code> <span className="dica">({p.in === 'query' ? 'na URL, depois do ?' : p.in === 'path' ? 'no caminho' : p.in === 'header' ? 'cabeçalho' : p.in}{p.required ? ', obrigatório' : ', opcional'})</span>
                {p.description ? (
                  <>
                    {': '}
                    <TextoComCodigo texto={p.description} />
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {chamada.corpo != null ? (
        <div className="pilha">
          <h5>Exemplo de corpo</h5>
          <pre className="api-codigo" tabIndex={0}>
            {formatarCorpo(chamada.corpo)}
          </pre>
        </div>
      ) : null}
      {chamada.esquema != null ? (
        <div className="pilha">
          <h5>Campos do corpo</h5>
          <p className="dica">Os tipos de cada campo, para mostrar o formato. Não é um exemplo pronto.</p>
          <pre className="api-codigo" tabIndex={0}>
            {JSON.stringify(chamada.esquema, null, 2)}
          </pre>
        </div>
      ) : null}
      {chamada.dica ? <p className="dica">{chamada.dica}</p> : null}

      <div className="pilha">
        <div className="api-linha-titulo">
          <h5>curl (macOS, Linux ou Git Bash)</h5>
          <BotaoCopiar texto={curl} rotulo="Copiar" descricao={`a linha curl de ${metodo} ${path}`} />
        </div>
        <pre className="api-codigo" tabIndex={0}>
          {curl}
        </pre>
      </div>
      <div className="pilha">
        <div className="api-linha-titulo">
          <h5>PowerShell (Windows)</h5>
          <BotaoCopiar texto={powershell} rotulo="Copiar" descricao={`a linha do PowerShell de ${metodo} ${path}`} />
        </div>
        <pre className="api-codigo" tabIndex={0}>
          {powershell}
        </pre>
      </div>
      {dicaAntesDeRodar(chamada) ? <p className="dica">{dicaAntesDeRodar(chamada)}</p> : null}

      <div className="pilha api-executar-bloco">
        <h5>Executar aqui</h5>
        {bloqueada ? (
          <p className="dica">
            Esta rota altera ou apaga os dados salvos neste computador. Para não fazer isso por engano, ela não roda por aqui: use a tela Empresas ou as linhas acima.
          </p>
        ) : (
          <ExecutarAqui metodo={metodo} partes={local} aceitaJson={aceitaJson} dicaArquivo={chamada.dica} nomeSaida={saida} />
        )}
      </div>
    </div>
  );
}
