// "Onde ficam meus dados" and "Sobre esta calculadora" (versions, periods covered by the Simples
// tables, how to update, license and credits). Versions come from /api/info (loaded by the shell);
// the periods from /api/simples/info.
import { idSecao } from '../../lib/ajuda';
import { apiJson } from '../../lib/api';
import { dataBR, mesLongo } from '../../lib/formato';
import { hrefDe } from '../../lib/rota';
import type { Info, SimplesInfo } from '../../lib/tipos';
import { useCarregar } from '../../lib/useCarregar';
import { Aviso, BotaoCopiar, CaixaFiscal, Carregando, GradeFiscal } from '../../ui';

/** Tag of calculadora-rtc-gerador-danfse that src/danfse ports (NOTICE, item 1.3); used only when
 * /api/info does not say it (calculadorasOficiais.geradorDanfse). */
export const VERSAO_GERADOR_DANFSE = '1.0.0';

const REPOSITORIOS = [
  { nome: 'calculadora-rtc-regime-regular', url: 'https://github.com/ReceitaFederal/calculadora-rtc-regime-regular', para: 'CBS, IBS e Imposto Seletivo do regime regular, e as tabelas oficiais' },
  { nome: 'calculadora-rtc-simples-nacional', url: 'https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional', para: 'CBS e IBS das notas do Simples Nacional' },
  { nome: 'calculadora-rtc-gerador-danfse', url: 'https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse', para: 'o PDF do DANFSe a partir do XML da NFS-e' },
];

/** Plain description of a period of the Simples tables (ids of data/anexos.json "periodos"). */
export function leiDoPeriodo(id: string): string {
  if (id.startsWith('lc123')) return 'tabelas da LC 123/2006, com PIS, Cofins, ICMS e ISS';
  if (id === 'lc214-2027-2028') return 'tabelas da LC 214/2025: a CBS no lugar do PIS e da Cofins, e o começo do IBS';
  if (/^lc214-20(29|3[0-2])$/.test(id)) return 'tabelas da LC 214/2025: o ICMS e o ISS diminuem e o IBS aumenta';
  if (id.startsWith('lc214') && id.includes('em-diante')) return 'tabelas da LC 214/2025: o IBS no lugar do ICMS e do ISS';
  if (id.startsWith('lc214')) return 'tabelas da LC 214/2025 (Reforma Tributária)';
  return id;
}

/** "V0074, de 26/11/2026" */
function baseEmPalavras(info: Info | null): string | null {
  const v = info?.versaoBase;
  if (!v?.v) return null;
  const d = String(v.d ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${v.v}, de ${dataBR(d)}` : v.v;
}

export function OndeFicamMeusDados({ info }: { info: Info | null }) {
  const id = idSecao('onde-ficam-meus-dados');
  const pasta = info?.pastaDados ?? null;
  const remoto = info != null && !pasta && (info.modo === 'servidor' || info.autenticacao);
  return (
    <section id={id} className="ajuda-secao pilha" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} tabIndex={-1}>
        Onde ficam meus dados
      </h2>
      {info?.dadosSalvos === false ? (
        <Aviso tipo="alerta" titulo="Neste servidor os dados salvos estão desligados.">
          Ele foi publicado sem token: as contas funcionam, mas nada fica guardado. Quem publicou pode ligar os dados definindo <code>API_TOKEN</code>.
        </Aviso>
      ) : null}
      {pasta ? (
        <div className="pilha">
          <p>Tudo o que você salva fica neste computador, num arquivo chamado <code>dados.db</code>, nesta pasta:</p>
          <p className="ajuda-caminho">
            <code>{pasta}</code> <BotaoCopiar texto={pasta} rotulo="Copiar caminho" descricao="o caminho da pasta" variante="secundario" />
          </p>
        </div>
      ) : remoto ? (
        <p>
          Esta calculadora roda em outro computador (um servidor). Os dados ficam lá, na pasta escolhida por quem a publicou. Para saber onde, fale com essa
          pessoa.
        </p>
      ) : (
        <div className="pilha">
          <p>Tudo o que você salva fica neste computador, num arquivo chamado <code>dados.db</code>. A pasta padrão depende do sistema:</p>
          <dl className="ajuda-pastas">
            <div>
              <dt>Windows</dt>
              <dd>
                <code>%APPDATA%\Calculadora de Tributos</code>
              </dd>
            </div>
            <div>
              <dt>macOS</dt>
              <dd>
                <code>~/Library/Application Support/Calculadora de Tributos</code>
              </dd>
            </div>
            <div>
              <dt>Linux</dt>
              <dd>
                <code>~/.local/share/calculadora-tributos</code>
              </dd>
            </div>
          </dl>
        </div>
      )}
      <ul className="ajuda-lista">
        <li>
          Ficam guardados as empresas, os dados lidos das notas, as escolhas de cada tela e os resultados de cada mês. Os arquivos das notas (PDF e XML) não
          são guardados.
        </li>
        <li>Nada é enviado para a internet: as contas e as tabelas oficiais estão no seu computador.</li>
        <li>
          Atualizar a calculadora não apaga os dados, porque eles ficam fora da pasta do programa. Para levar tudo para outro computador ou guardar uma cópia,
          use a cópia de segurança na tela <a href={hrefDe('empresas')}>Empresas</a>.
        </li>
        <li>
          Para guardar em outra pasta (por exemplo, um pendrive), inicie a calculadora com a variável <code>DATA_DIR</code> apontando para ela. Não use uma pasta sincronizada (iCloud, OneDrive, Dropbox, Google Drive) nem a mesma pasta em dois computadores ao mesmo tempo: os dados podem se perder. Para levar os dados a outro computador, use a cópia de segurança.
        </li>
      </ul>
    </section>
  );
}

function Periodos() {
  const { dados, erro, carregando } = useCarregar((sinal) => apiJson<SimplesInfo>('/api/simples/info', { signal: sinal }), []);
  if (carregando && !dados) return <Carregando compacto>Carregando os períodos das tabelas…</Carregando>;
  if (erro || !dados) return <p className="dica">Não foi possível ler os períodos das tabelas agora. {erro}</p>;
  return (
    <ul className="ajuda-lista ajuda-periodos">
      {dados.periodos.map((p) => (
        <li key={p.id}>
          <span className="numero">
            {p.fim ? `De ${mesLongo(p.inicio.slice(0, 7))} a ${mesLongo(p.fim.slice(0, 7))}` : `De ${mesLongo(p.inicio.slice(0, 7))} em diante`}
          </span>
          : {leiDoPeriodo(p.id)}
        </li>
      ))}
    </ul>
  );
}

export function Sobre({ info }: { info: Info | null }) {
  const id = idSecao('sobre');
  const idAtualizar = idSecao('como-atualizar');
  const of = info?.calculadorasOficiais;
  return (
    <section id={id} className="ajuda-secao pilha-larga" aria-labelledby={`${id}-titulo`}>
      <div className="pilha">
        <h2 id={`${id}-titulo`} tabIndex={-1}>
          Sobre esta calculadora
        </h2>
        <GradeFiscal colunas={3} rotulo="Versões">
          <CaixaFiscal rotulo="Versão da calculadora" valor={info?.versaoApp ?? '—'} numerico />
          <CaixaFiscal rotulo="Base oficial da Receita" valor={baseEmPalavras(info) ?? '—'} dica="Tabelas de classificações, alíquotas, NCM, NBS e municípios" />
          <CaixaFiscal rotulo="Node.js" valor={info?.versaoNode ?? '—'} numerico />
          <CaixaFiscal rotulo="Calculadora oficial do regime regular" valor={of?.regimeRegular ?? '—'} numerico />
          <CaixaFiscal rotulo="Calculadora oficial do Simples Nacional" valor={of?.simplesNacional ?? '—'} numerico />
          {/* /api/info does not send the generator's version yet: 1.0.0 is the tag ported (NOTICE 1.3, src/danfse/CORRECOES.md) */}
          <CaixaFiscal rotulo="Gerador oficial de DANFSe" valor={of?.geradorDanfse ?? VERSAO_GERADOR_DANFSE} numerico />
        </GradeFiscal>
        {!info ? <p className="dica">Não foi possível ler as versões agora: a calculadora continua aberta no terminal?</p> : null}
      </div>

      <div className="pilha">
        <h3>Períodos cobertos pelas tabelas do Simples Nacional</h3>
        <Periodos />
        <p className="dica">Uma nota com data fora desses períodos não tem tabela para o DAS: a tela avisa.</p>
      </div>

      <section id={idAtualizar} className="pilha" aria-labelledby={`${idAtualizar}-titulo`}>
        <h3 id={`${idAtualizar}-titulo`} tabIndex={-1}>
          Como atualizar
        </h3>
        <p>As tabelas oficiais vêm junto com a calculadora: atualizar o programa atualiza também a base da Receita. Seus dados continuam guardados.</p>
        <ol className="ajuda-lista">
          <li>
            <strong>Se você baixou o ZIP:</strong> feche a calculadora, baixe o ZIP novo no GitHub (botão "Code", "Download ZIP"), descompacte numa pasta nova
            e dê dois cliques em <code>Iniciar (Windows).bat</code>, <code>Iniciar (macOS).command</code> ou <code>iniciar.sh</code> (Linux). Na primeira vez
            ele instala o que precisa, o que exige internet.
          </li>
          <li>
            <strong>Se você usa git:</strong> feche a calculadora e, na pasta dela, rode <code>git pull</code> e <code>npm ci</code>; depois{' '}
            <code>npm start</code>.
          </li>
        </ol>
        <p className="dica">
          Para quem mantém o projeto: quando a Receita publica migrações novas da base, rode <code>npm run build-db -- &lt;pasta flyway/sql&gt;</code> e{' '}
          <code>npm test</code>.
        </p>
      </section>

      <div className="pilha">
        <h3>Licença e créditos</h3>
        <p>
          Código aberto, com licença MIT (arquivo <code>LICENSE</code>). As contas da Reforma Tributária e o gerador de DANFSe são portes, para JavaScript,
          de três repositórios que a Receita Federal publicou com licença MIT:
        </p>
        <ul className="ajuda-lista">
          {REPOSITORIOS.map((r) => (
            <li key={r.nome}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                {r.nome}
              </a>
              : {r.para}.
            </li>
          ))}
        </ul>
        <p>
          Os avisos de licença e o que foi derivado de cada um estão no arquivo <code>NOTICE</code>. Esta calculadora não é um produto oficial da Receita
          Federal nem do Serpro. Os valores são estimativas para conferência: a apuração oficial é feita no PGDAS-D e nos sistemas da Receita.
        </p>
      </div>
    </section>
  );
}
