// Tela "Ajuda" (#/ajuda): primeiros passos, como calculamos, onde ficam os dados, sobre (versões,
// períodos, como atualizar, licença), problemas comuns e o glossário. Every section has a stable
// anchor (secoes.ts): "#/ajuda/fator-r" scrolls to that section and moves focus to its heading;
// "#/ajuda/glossario/rbt12" does the same for one glossary entry.
import { useEffect, useRef, type ReactNode } from 'react';
import { listaGlossario } from '../../lib/glossario';
import { useInfo } from '../../lib/info';
import { hrefDe, useRota } from '../../lib/rota';
import { imprimir } from '../../lib/imprimir';
import { Botao, CabecalhoTela } from '../../ui';
import { ComoCalculamos } from './ComoCalculamos';
import { alvoDaRota, hrefAjuda, idSecao, idTermo, type SecaoAjuda } from '../../lib/ajuda';
import { OndeFicamMeusDados, Sobre } from './Sobre';
import './ajuda.css';

const SUMARIO: { secao: SecaoAjuda; rotulo: string }[] = [
  { secao: 'primeiros-passos', rotulo: 'Primeiros passos' },
  { secao: 'como-calculamos', rotulo: 'Como calculamos' },
  { secao: 'onde-ficam-meus-dados', rotulo: 'Onde ficam meus dados' },
  { secao: 'sobre', rotulo: 'Sobre e como atualizar' },
  { secao: 'problemas-comuns', rotulo: 'Problemas comuns' },
  { secao: 'glossario', rotulo: 'Glossário' },
];

const PROBLEMAS: { pergunta: string; resposta: ReactNode }[] = [
  {
    pergunta: 'A página diz que não consegue falar com a calculadora',
    resposta: (
      <>
        A calculadora roda numa janela de terminal no seu computador. Se essa janela foi fechada, abra de novo (dois cliques em <code>Iniciar</code> ou{' '}
        <code>npm start</code> na pasta) e clique em "Tentar de novo". O que já foi salvo continua guardado.
      </>
    ),
  },
  {
    pergunta: 'O PDF da nota não foi lido',
    resposta: (
      <>
        Envie o XML da nota sempre que puder: ele traz mais informação que o PDF. A calculadora lê o PDF do DANFSe (nota de serviço), mas não lê imagens
        (JPG, PNG), PDFs protegidos por senha nem PDFs escaneados.
      </>
    ),
  },
  {
    pergunta: 'Uma nota cancelada continua no cálculo',
    resposta: (
      <>
        O XML da NFS-e nacional não diz que a nota foi cancelada. Envie também o XML do <a href={hrefAjuda('glossario', 'evento-de-cancelamento')}>evento de cancelamento</a>, que fica no portal da NFS-e junto da nota. Ele pode chegar antes ou depois da
        nota.
      </>
    ),
  },
  {
    pergunta: 'A calculadora pede um token de acesso',
    resposta: (
      <>
        Ela foi publicada num servidor para várias pessoas, com <code>API_TOKEN</code>. Peça o token a quem a publicou. No seu próprio computador, iniciada
        do jeito normal, ela não pede token.
      </>
    ),
  },
  {
    pergunta: 'Não abre pelo celular ou por outro computador',
    resposta: (
      <>
        No modo normal a calculadora só aceita o próprio computador (<code>localhost</code>), por segurança. Para usar de outro aparelho é preciso
        publicá-la com token (veja "Publicar a API para outras pessoas" no README).
      </>
    ),
  },
  {
    pergunta: 'Não há alíquota de 2027 nas consultas ou no regime regular',
    resposta: (
      <>
        As alíquotas de 2027 em diante ainda não foram fixadas pelo Senado, pelos estados e pelos municípios. Informe as alíquotas no cálculo do regime
        regular; o resultado sai marcado como simulado.
      </>
    ),
  },
  {
    pergunta: 'O DAS daqui é diferente do PGDAS-D',
    resposta: (
      <>
        Confira o <a href={hrefAjuda('glossario', 'rbt12')}>RBT12</a> do mês, a atividade de cada nota, a folha (quando o <a href={hrefAjuda('fator-r')}>Fator "r"</a> conta), o
        ISS retido e a resposta sobre o sublimite, e veja <a href={hrefAjuda('limites')}>o que a calculadora não faz</a>. Os valores daqui são estimativas para
        conferência; o oficial é o do PGDAS-D.
      </>
    ),
  },
  {
    pergunta: 'Sumiram empresas ou meses salvos',
    resposta: (
      <>
        Os dados ficam numa pasta deste computador (veja <a href={hrefAjuda('onde-ficam-meus-dados')}>Onde ficam meus dados</a>). Se a calculadora foi
        iniciada com outra pasta (<code>DATA_DIR</code>) ou em outro usuário do computador, os dados estão lá. Uma cópia de segurança feita na tela{' '}
        <a href={hrefDe('empresas')}>Empresas</a> pode ser importada de volta.
      </>
    ),
  },
  {
    pergunta: 'A porta 5180 está ocupada',
    resposta: (
      <>
        Sem a variável <code>PORT</code>, a calculadora tenta as próximas portas sozinha e mostra no terminal o endereço certo. Com <code>PORT</code> definida,
        escolha outra porta ou feche o programa que está usando essa.
      </>
    ),
  },
];

function PrimeirosPassos() {
  const id = idSecao('primeiros-passos');
  return (
    <section id={id} className="ajuda-secao pilha" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} tabIndex={-1}>
        Primeiros passos
      </h2>
      <ol className="ajuda-passos">
        <li>
          <h3>Cadastre a empresa</h3>
          <p>
            Nome, CNPJ e regime: Simples Nacional ou Lucro Presumido e Lucro Real (regime regular). Dá para ter várias empresas e trocar pelo topo da
            página. <a href={hrefDe('empresas')}>Ir para Empresas</a>
          </p>
        </li>
        <li>
          <h3>Envie as notas do mês</h3>
          <p>
            Arraste os XMLs ou os PDFs (DANFSe) das notas que a empresa emitiu, ou o arquivo .zip que o portal exporta. Notas repetidas contam uma vez só, e
            nada sai do seu computador.
          </p>
        </li>
        <li>
          <h3>Confira e calcule</h3>
          <p>
            No <a href={hrefDe('simples')}>Simples Nacional</a>, informe o faturamento dos 12 meses anteriores (RBT12) e, se pedir, a folha; depois calcule o
            DAS. No <a href={hrefDe('regular')}>regime regular</a>, confira a data, o município e a classificação de cada nota e calcule a CBS, o IBS e o
            Imposto Seletivo. Depois baixe a planilha ou imprima para o contador.
          </p>
        </li>
      </ol>
    </section>
  );
}

function ProblemasComuns() {
  const id = idSecao('problemas-comuns');
  return (
    <section id={id} className="ajuda-secao pilha" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} tabIndex={-1}>
        Problemas comuns
      </h2>
      <div className="ajuda-perguntas">
        {PROBLEMAS.map((p) => (
          <details key={p.pergunta} className="ajuda-pergunta">
            <summary>{p.pergunta}</summary>
            <p>{p.resposta}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Glossario() {
  const id = idSecao('glossario');
  const verbetes = listaGlossario();
  return (
    <section id={id} className="ajuda-secao pilha" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} tabIndex={-1}>
        Glossário
      </h2>
      <p>Os termos que aparecem nas notas e nos cálculos, em palavras simples.</p>
      <dl className="glossario">
        {verbetes.map((v) => (
          <div key={v.id} className="glossario-item" id={idTermo(v.id)}>
            <dt tabIndex={-1}>{v.termo}</dt>
            <dd>{v.definicao}</dd>
            {v.onde ? <dd className="glossario-onde">{v.onde}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function TelaAjuda() {
  const rota = useRota();
  const info = useInfo();
  const alvo = alvoDaRota(rota.partes);

  // "#/ajuda/<secao>": scroll to the section and move focus to its heading (after the shell's own
  // focus on the <h1>, which runs in a layout effect)
  const alvoAnterior = useRef(alvo);
  useEffect(() => {
    const anterior = alvoAnterior.current;
    alvoAnterior.current = alvo;
    if (!alvo) {
      // back to "#/ajuda" from a section (the "Ajuda" link of the menu): the top of the page
      if (anterior) {
        (document.scrollingElement ?? document.documentElement).scrollTop = 0;
        document.querySelector<HTMLElement>('.ajuda h1')?.focus({ preventScroll: true });
      }
      return;
    }
    const el = document.getElementById(alvo);
    if (!el) return;
    const foco = el.matches('[tabindex="-1"]') ? el : (el.querySelector<HTMLElement>('[tabindex="-1"]') ?? el);
    const rolar = () => el.scrollIntoView?.({ block: 'start' });
    el.classList.add('ajuda-alvo');
    rolar();
    foco.focus({ preventScroll: true });
    // parts above may still be loading (versions, periods of the tables) and push the target down:
    // keep it in view for a few seconds, until the person scrolls, types or moves the focus
    const pagina = el.closest('.ajuda');
    const observador = pagina && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => document.activeElement === foco && rolar()) : null;
    if (pagina) observador?.observe(pagina);
    const parar = () => observador?.disconnect();
    const prazo = setTimeout(parar, 4000);
    const eventos = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
    for (const ev of eventos) window.addEventListener(ev, parar, { once: true, passive: true });
    return () => {
      parar();
      clearTimeout(prazo);
      for (const ev of eventos) window.removeEventListener(ev, parar);
      el.classList.remove('ajuda-alvo');
    };
  }, [alvo]);

  return (
    <div className="tela ajuda">
      <CabecalhoTela
        titulo="Ajuda"
        acoes={
          <Botao variante="secundario" onClick={() => imprimir()}>
            Imprimir a ajuda
          </Botao>
        }
      >
        Como usar a calculadora, como as contas são feitas e o que quer dizer cada termo, em palavras simples.
      </CabecalhoTela>
      <nav className="ajuda-sumario nao-imprimir" aria-label="Nesta página">
        <ul>
          {SUMARIO.map((s) => (
            <li key={s.secao}>
              <a href={hrefAjuda(s.secao)} aria-current={alvo === idSecao(s.secao) ? 'location' : undefined}>
                {s.rotulo}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <PrimeirosPassos />
      <ComoCalculamos />
      <OndeFicamMeusDados info={info} />
      <Sobre info={info} />
      <ProblemasComuns />
      <Glossario />
    </div>
  );
}
