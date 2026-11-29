// The shell around every screen: skip link, header (name, company switcher, save status),
// navigation, server-down banner, token screen, first-run flow, print header, footer, and the
// polite live region for result summaries (lib/anunciar.ts).
import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { aoAnunciar } from '../lib/anunciar';
import { formatarDocumento } from '../lib/documento';
import { useEmpresas } from '../lib/empresas';
import { dataHoraBR } from '../lib/formato';
import { useInfo, useRecarregarInfo, versaoDaBase } from '../lib/info';
import { hrefDe, navegar, useRota } from '../lib/rota';
import { Aviso, Botao, BotaoLink, CabecalhoTela, CaixaFiscal, Carregando, GradeFiscal } from '../ui';
import { FaixaServidor } from './FaixaServidor';
import { PrimeiraEmpresa } from './PrimeiraEmpresa';
import { MENU, TELAS_APP } from './rotas';
import { SeletorEmpresa } from './SeletorEmpresa';
import { StatusSalvamento } from './StatusSalvamento';
import { TelaToken } from './TelaToken';
import './casca.css';

const NOME_APP = 'Calculadora de tributos';

function Marca() {
  return (
    <svg className="marca" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" fill="var(--verde)" />
      <rect x="7" y="6" width="18" height="20" fill="var(--papel)" />
      <path d="M10 11h12M10 15h12" stroke="var(--tinta)" strokeWidth="1.5" />
      <rect x="14.5" y="18.5" width="7.5" height="4.5" fill="none" stroke="var(--verde)" strokeWidth="1.5" />
    </svg>
  );
}

function Anunciador() {
  const [texto, setTexto] = useState('');
  useEffect(
    () =>
      aoAnunciar((t) => {
        setTexto('');
        setTimeout(() => setTexto(t), 60);
      }),
    [],
  );
  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {texto}
    </div>
  );
}

/** Runs once the screen (inside the same Suspense boundary) has committed. */
function AoMontar({ fazer }: { fazer: () => void }) {
  useLayoutEffect(() => fazer(), [fazer]);
  return null;
}

class ErroDeTela extends Component<{ children: ReactNode }, { erro: Error | null }> {
  override state = { erro: null as Error | null };
  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }
  override componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('Erro na tela:', erro.message, info.componentStack?.split('\n')[1]?.trim());
  }
  override render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="tela">
        <CabecalhoTela titulo="Esta tela parou de funcionar" />
        <Aviso
          tipo="erro"
          titulo="Algo deu errado ao mostrar esta tela."
          acoes={
            <>
              <Botao variante="secundario" onClick={() => location.reload()}>
                Recarregar a página
              </Botao>
              <BotaoLink href={hrefDe('empresas')} variante="discreto">
                Ir para Empresas
              </BotaoLink>
            </>
          }
        >
          O que já foi salvo continua guardado. Na tela Empresas dá para exportar a cópia de segurança ou trocar de empresa. Detalhe para quem dá suporte:{' '}
          {this.state.erro.message}
        </Aviso>
      </div>
    );
  }
}

function CabecalhoImpressao() {
  const { atual } = useEmpresas();
  const info = useInfo();
  const [agora, setAgora] = useState(() => new Date().toISOString());
  useEffect(() => {
    const antes = () => setAgora(new Date().toISOString());
    window.addEventListener('beforeprint', antes);
    return () => window.removeEventListener('beforeprint', antes);
  }, []);
  return (
    <div className="so-impressao cabecalho-impressao">
      <p className="cabecalho-impressao-nome">{NOME_APP}</p>
      <GradeFiscal colunas={4}>
        <CaixaFiscal rotulo="Empresa" valor={atual?.nome ?? '—'} />
        <CaixaFiscal rotulo="CNPJ ou CPF" valor={atual?.cnpj ? formatarDocumento(atual.cnpj) : '—'} />
        <CaixaFiscal rotulo="Impresso em" valor={dataHoraBR(agora)} />
        <CaixaFiscal rotulo="Base oficial da Receita" valor={versaoDaBase(info) ?? '—'} />
      </GradeFiscal>
    </div>
  );
}

function Rodape() {
  const info = useInfo();
  const { pasta } = useEmpresas();
  const versao = versaoDaBase(info);
  return (
    <footer className="rodape">
      <div className="moldura rodape-grade">
        <p className="rodape-aviso">Valores estimados para conferência. A apuração oficial é feita no PGDAS-D e nos sistemas da Receita Federal.</p>
        <dl className="rodape-dados">
          {versao ? (
            <div>
              <dt>Base oficial da Receita</dt>
              <dd className="numero">{versao}</dd>
            </div>
          ) : null}
          {pasta ? (
            <div>
              <dt>Seus dados ficam em</dt>
              <dd>
                <code>{pasta}</code>
              </dd>
            </div>
          ) : null}
        </dl>
        <ul className="rodape-links nao-imprimir">
          <li>
            <a href={hrefDe('empresas')}>Empresas</a>
          </li>
          <li>
            <a href={hrefDe('api')}>API para desenvolvedores</a>
          </li>
          <li>
            <a href={hrefDe('ajuda')}>Ajuda</a>
          </li>
        </ul>
      </div>
    </footer>
  );
}

/** A screen that works on saved companies, on a server published without a token (src/app.js
 *  dadosSalvos false: /api/dados/** answer 403). Plain words instead of the server's message. */
function SemDadosSalvos({ titulo }: { titulo: string }) {
  return (
    <div className="tela">
      <CabecalhoTela titulo={titulo} />
      <Aviso tipo="info" titulo="Esta calculadora não guarda empresas nem cálculos">
        Esta calculadora foi publicada sem token de acesso, então não guarda empresas nem cálculos. <a href={hrefDe('empresas')}>Saiba por quê</a>. Você ainda pode
        usar as <a href={hrefDe('consultas')}>Consultas</a>, o <a href={hrefDe('danfse')}>Gerar DANFSe</a> e a <a href={hrefDe('api')}>API</a>.
      </Aviso>
    </div>
  );
}

function NaoEncontrada() {
  return (
    <div className="tela">
      <CabecalhoTela titulo="Esta página não existe">O endereço pode ter sido digitado errado.</CabecalhoTela>
      <p>
        <a href={hrefDe('simples')}>Ir para o Simples Nacional</a> ou <a href={hrefDe('regular')}>para o regime regular</a>.
      </p>
    </div>
  );
}

export function Casca() {
  const rota = useRota();
  const empresas = useEmpresas();
  const info = useInfo();
  const recarregarInfo = useRecarregarInfo();
  const primeiraCarga = useRef(true);
  const def = rota.tela ? TELAS_APP[rota.tela] : null;

  // "#/" or empty: the current company's regime
  useEffect(() => {
    if (!rota.tela && rota.partes.length === 0 && !empresas.carregando) navegar(hrefDe(empresas.atual?.regime ?? 'simples'), { substituir: true });
  }, [rota.tela, rota.partes.length, empresas.carregando, empresas.atual?.regime]);

  useEffect(() => {
    document.title = def ? `${def.titulo} | ${NOME_APP}` : NOME_APP;
  }, [def]);

  // after a route change, move focus to the new screen's title (not on the first load)
  const focarTitulo = useCallback(() => {
    if (primeiraCarga.current) {
      primeiraCarga.current = false;
      return;
    }
    const h1 = document.querySelector<HTMLElement>('#conteudo h1');
    h1?.focus({ preventScroll: false });
    window.scrollTo({ top: 0 });
  }, []);

  const aoVoltarServidor = useCallback(() => {
    void empresas.recarregar();
    recarregarInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresas.recarregar, recarregarInfo]);

  let conteudo: ReactNode;
  if (!def) {
    conteudo = rota.partes.length || rota.tela ? <NaoEncontrada /> : <Carregando>Abrindo a calculadora…</Carregando>;
  } else if (def.precisaEmpresa && info?.dadosSalvos === false) {
    conteudo = <SemDadosSalvos titulo={def.titulo} />;
  } else if (def.precisaEmpresa && empresas.carregando) {
    conteudo = <Carregando>Abrindo os dados salvos…</Carregando>;
  } else if (def.precisaEmpresa && empresas.erro && !empresas.empresas.length) {
    conteudo = (
      <div className="tela">
        <CabecalhoTela titulo={def.titulo} />
        <Aviso
          tipo="erro"
          titulo={`Não foi possível abrir os dados salvos ${info?.modo === 'servidor' ? 'no servidor' : 'neste computador'}.`}
          acoes={
            <Botao variante="secundario" onClick={() => void empresas.recarregar()}>
              Tentar de novo
            </Botao>
          }
        >
          {empresas.erro}
        </Aviso>
      </div>
    );
  } else if (def.precisaEmpresa && !empresas.atual) {
    // the screen that opens after the first company is created takes the focus (title), as a route change does
    conteudo = (
      <PrimeiraEmpresa
        aoCriar={() => {
          primeiraCarga.current = false;
        }}
      />
    );
  } else {
    const Tela = def.componente;
    conteudo = (
      <Suspense fallback={<Carregando>Abrindo {def.titulo}…</Carregando>}>
        <Tela key={def.precisaEmpresa ? (empresas.atual?.id ?? 'sem-empresa') : 'livre'} />
        <AoMontar key={def.precisaEmpresa ? `${rota.tela}-${empresas.atual?.id ?? ''}` : (rota.tela ?? '')} fazer={focarTitulo} />
      </Suspense>
    );
  }

  return (
    <>
      <a className="pular" href="#conteudo" onClick={(e) => {
        e.preventDefault();
        const main = document.getElementById('conteudo');
        (main?.querySelector<HTMLElement>('h1') ?? main)?.focus();
      }}>
        Pular para o conteúdo
      </a>
      <header className="cabecalho" role="banner">
        <div className="moldura cabecalho-linha">
          <a className="nome-app" href={hrefDe(empresas.atual?.regime ?? 'simples')}>
            <Marca />
            <span>{NOME_APP}</span>
          </a>
          <div className="cabecalho-acoes">
            <SeletorEmpresa />
            <StatusSalvamento />
          </div>
        </div>
        <nav className="moldura navegacao" aria-label="Principal">
          <ul>
            {MENU.map((m) => (
              <li key={m.tela}>
                <a href={hrefDe(m.tela)} aria-current={rota.tela === m.tela ? 'page' : undefined}>
                  {m.rotulo}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <FaixaServidor aoVoltar={aoVoltarServidor} />
      <main id="conteudo" className="moldura conteudo" tabIndex={-1}>
        <CabecalhoImpressao />
        {/* the company in the key: choosing another company in the header clears the error */}
        <ErroDeTela key={`${rota.tela ?? ''}-${empresas.atual?.id ?? ''}`}>{conteudo}</ErroDeTela>
      </main>
      <Rodape />
      <TelaToken />
      <Anunciador />
    </>
  );
}
