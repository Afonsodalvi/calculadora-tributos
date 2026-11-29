// Tela "API para desenvolvedores" (#/api): every route of /api/openapi.json in three groups
// (Aplicação, Regime regular oficial, Simples Nacional oficial), each with method, path, summary,
// a curl line and a PowerShell line built by lib/regras/apiDoc (montarChamada), and "Executar aqui".
import { useMemo, useState } from 'react';
import { apiJson } from '../../lib/api';
import { contemTermos, inteiroBR, plural } from '../../lib/formato';
import { useInfo } from '../../lib/info';
import { listarRotas, montarChamada } from '../../lib/regras/apiDoc';
import type { Info, OpenApiDoc, OpenApiOperacao } from '../../lib/tipos';
import { useCarregar } from '../../lib/useCarregar';
import { Aviso, Botao, BotaoCopiar, CabecalhoTela, Campo, Carregando, EstadoVazio } from '../../ui';
import { agruparRotas, lerCurl, montarPowerShell } from './chamadas';
import { RotaApi } from './RotaApi';
import './api.css';

function NotaServidor({ info }: { info: Info | null }) {
  if (!info) return null;
  if (info.autenticacao) {
    return (
      <Aviso tipo="info" titulo="Este servidor pede um token">
        <p>
          Envie o cabeçalho <code>Authorization: Bearer &lt;token&gt;</code> (ou <code>X-API-Key: &lt;token&gt;</code>) em toda chamada. Peça o token a quem
          publicou a calculadora. Os exemplos abaixo já trazem o cabeçalho: troque <code>SEU_TOKEN</code> pelo token. O botão "Executar aqui" usa o token
          desta aba. Saúde, informações e este documento (<code>/saude</code>, <code>/info</code>, <code>/openapi.json</code>) não pedem token.
        </p>
      </Aviso>
    );
  }
  // published without a token: PUBLIC_API=1 on the network, or ALLOWED_HOSTS / TRUST_PROXY behind a proxy
  // (modo stays "local" then, but the saved data is switched off: src/app.js dadosLigados)
  if (info.modo === 'servidor' || info.dadosSalvos === false) {
    return (
      <Aviso tipo="alerta" titulo="Este servidor foi publicado sem token">
        <p>
          Qualquer pessoa que alcance este endereço pode usar a API (<code>PUBLIC_API=1</code>, ou <code>ALLOWED_HOSTS</code> e <code>TRUST_PROXY</code> sem{' '}
          <code>API_TOKEN</code>). As rotas de dados salvos (<code>/dados</code>) ficam desligadas. Para pedir token, inicie o servidor com{' '}
          <code>API_TOKEN</code>.
        </p>
      </Aviso>
    );
  }
  return (
    <Aviso tipo="info" titulo="Modo local">
      <p>
        O servidor só aceita chamadas deste computador e não pede token. Para publicar a API para outras pessoas, inicie com <code>HOST</code>,{' '}
        <code>API_TOKEN</code> e <code>ALLOWED_HOSTS</code> e coloque um proxy com HTTPS na frente (veja "Publicar a API para outras pessoas" no README).
      </p>
    </Aviso>
  );
}

export default function TelaApi() {
  const info = useInfo();
  const { dados: doc, erro, carregando, recarregar } = useCarregar((sinal) => apiJson<OpenApiDoc>('/api/openapi.json', { signal: sinal }), []);
  const [filtro, setFiltro] = useState('');
  const base = `${location.origin}/api`;
  const token = Boolean(info?.autenticacao);

  const rotas = useMemo(() => (doc ? listarRotas(doc) : []), [doc]);
  const filtradas = useMemo(() => rotas.filter((r) => contemTermos(`${r.metodo} ${r.path} ${r.op.summary ?? ''} ${r.tag}`, filtro)), [rotas, filtro]);
  const grupos = useMemo(() => agruparRotas(filtradas), [filtradas]);

  const exemplo = useMemo(() => {
    const op: OpenApiOperacao | undefined = doc?.paths['/calculadora/observabilidade/regime-geral']?.post;
    if (!doc || !op) return null;
    const c = montarChamada(doc, base, '/calculadora/observabilidade/regime-geral', 'POST', op, { auth: token ? " -H 'Authorization: Bearer SEU_TOKEN'" : '' });
    return { curl: c.curl, powershell: montarPowerShell(lerCurl(c.curl), { token }) };
  }, [doc, base, token]);

  return (
    <div className="tela api">
      <CabecalhoTela titulo="API para desenvolvedores">
        As mesmas contas da tela, para usar em outro sistema. As rotas oficiais seguem o contrato das calculadoras da Receita Federal: um sistema feito para a
        API oficial funciona trocando só o endereço.
      </CabecalhoTela>

      <section className="pilha" aria-labelledby="api-como-chamar">
        <h2 id="api-como-chamar">Como chamar</h2>
        <dl className="api-base">
          <div>
            <dt>Endereço base</dt>
            <dd>
              <code>{base}</code> <BotaoCopiar texto={base} rotulo="Copiar" descricao="o endereço base" />
            </dd>
          </div>
          <div>
            <dt>Documento OpenAPI 3.1</dt>
            <dd>
              <a href="/api/openapi.json" target="_blank" rel="noopener">
                /api/openapi.json
              </a>{' '}
              <span className="dica">(importe no Postman, no Insomnia ou no Swagger Editor)</span>
            </dd>
          </div>
        </dl>
        <NotaServidor info={info} />
        {exemplo ? (
          <div className="pilha">
            <h3>Exemplo: cálculo de uma operação do regime regular</h3>
            <p className="dica">
              No macOS e no Linux, use o curl. No Windows, use o PowerShell: no Prompt de Comando (cmd), as aspas simples do curl não funcionam.
            </p>
            <div className="api-linha-titulo">
              <h4>curl</h4>
              <BotaoCopiar texto={exemplo.curl} rotulo="Copiar" descricao="o exemplo em curl" />
            </div>
            <pre className="api-codigo" tabIndex={0}>
              {exemplo.curl}
            </pre>
            <div className="api-linha-titulo">
              <h4>PowerShell</h4>
              <BotaoCopiar texto={exemplo.powershell} rotulo="Copiar" descricao="o exemplo em PowerShell" />
            </div>
            <pre className="api-codigo" tabIndex={0}>
              {exemplo.powershell}
            </pre>
          </div>
        ) : null}
      </section>

      <section className="pilha" aria-labelledby="api-rotas">
        <h2 id="api-rotas">Rotas</h2>
        {carregando && !doc ? <Carregando>Carregando a lista de rotas…</Carregando> : null}
        {erro ? (
          <Aviso
            tipo="erro"
            anunciar
            titulo="Não foi possível carregar a lista de rotas."
            acoes={
              <Botao variante="secundario" onClick={recarregar}>
                Tentar de novo
              </Botao>
            }
          >
            {erro}
          </Aviso>
        ) : null}
        {doc ? (
          <>
            <Campo
              rotulo="Filtrar rotas"
              type="search"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              dica="Pelo caminho, pelo nome ou pelo grupo: ncm, simples, notas, danfse…"
              autoComplete="off"
              classeCampo="api-filtro nao-imprimir"
            />
            <p className="dica" aria-live="polite">
              {filtro.trim() ? `${inteiroBR(filtradas.length)} de ${plural(rotas.length, 'rota', 'rotas')}` : plural(rotas.length, 'rota', 'rotas')}
            </p>
            {grupos.length === 0 ? (
              <EstadoVazio
                titulo={`Nenhuma rota com "${filtro.trim()}"`}
                acao={
                  <Botao variante="secundario" onClick={() => setFiltro('')}>
                    Limpar o filtro
                  </Botao>
                }
              >
                Tente outra palavra, como ncm, simples ou notas.
              </EstadoVazio>
            ) : (
              grupos.map((g) => (
                <section key={g.id} className="api-grupo pilha" aria-labelledby={`api-grupo-${g.id}`}>
                  <div className="api-grupo-cabeca">
                    <h3 id={`api-grupo-${g.id}`}>
                      {g.titulo} <span className="api-contagem numero">{plural(g.total, 'rota', 'rotas')}</span>
                    </h3>
                    <p className="dica">{g.descricao}</p>
                  </div>
                  {g.tags.map((t) => (
                    <div key={t.tag} className="api-tag pilha">
                      {g.tags.length > 1 ? <h4 className="api-tag-titulo">{t.tag}</h4> : null}
                      <div className="api-lista">
                        {t.rotas.map((r) => (
                          <RotaApi key={`${r.metodo} ${r.path}`} doc={doc} rota={r} base={base} token={token} />
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              ))
            )}
          </>
        ) : null}
      </section>
    </div>
  );
}
