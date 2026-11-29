// Classification (cClassTrib) search: the official list in force on a date, filtered as the person
// types (code, description or everyday words like "cesta básica"), 20 per page, with the columns an
// accountant needs (reduction, type of rate, presumed credit, accepted invoices) and "Copiar código".
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { anunciar } from '../../lib/anunciar';
import { ehAbortado } from '../../lib/api';
import { hoje } from '../../lib/datas';
import { dataBR, inteiroBR, plural } from '../../lib/formato';
import { buscarClassificacoes } from '../../lib/referencia';
import type { ClassificacaoTributaria } from '../../lib/tipos';
import { Aviso, Botao, BotaoCopiar, Campo, Carregando, EstadoVazio, Tabela, Termo, type ColunaTabela } from '../../ui';
import { dataValida, descreverCreditoPresumido, descreverNomenclatura, descreverReducao, documentosAceitos, filtrarClassificacoes, paginar, type Pagina } from './regras';

interface Estado {
  lista: ClassificacaoTributaria[] | null;
  /** date the list belongs to */
  data: string | null;
  erro: string | null;
  carregando: boolean;
}

const COLUNAS: ColunaTabela<ClassificacaoTributaria>[] = [
  {
    id: 'codigo',
    titulo: 'cClassTrib',
    principal: true,
    largura: '9rem',
    celula: (c) => (
      <span className="consulta-codigo">
        <code className="numero">{c.codigo}</code>
        <BotaoCopiar texto={c.codigo} rotulo="Copiar código" descricao={`o código ${c.codigo}`} />
      </span>
    ),
  },
  {
    id: 'descricao',
    titulo: 'Descrição',
    celula: (c) => (
      <span className="consulta-descricao">
        <span>{c.descricao}</span>
        {c.descricaoTratamentoTributario ? <span className="dica">{c.descricaoTratamentoTributario}</span> : null}
        {descreverNomenclatura(c.nomenclatura) ? <span className="dica">{descreverNomenclatura(c.nomenclatura)}</span> : null}
      </span>
    ),
  },
  {
    id: 'aliquota',
    titulo: 'Alíquota e crédito',
    celula: (c) => (
      <dl className="consulta-detalhes">
        <div>
          <dt>Redução</dt>
          <dd>{descreverReducao(c)}</dd>
        </div>
        <div>
          <dt>Tipo de alíquota</dt>
          <dd>{c.tipoAliquota ?? '—'}</dd>
        </div>
        <div>
          <dt>Crédito presumido</dt>
          <dd>{descreverCreditoPresumido(c)}</dd>
        </div>
      </dl>
    ),
  },
  { id: 'documentos', titulo: 'Documentos aceitos', celula: (c) => <span className="consulta-documentos">{documentosAceitos(c)}</span> },
];

/** `buscaPedida`: the word of the address (#/consultas?busca=…), also when it changes while the screen is open. */
export function BuscaClassificacao({ buscaPedida = null }: { buscaPedida?: string | null }) {
  const [data, setData] = useState(hoje);
  const [erroData, setErroData] = useState<string | null>(null);
  const [busca, setBusca] = useState(buscaPedida ?? '');
  const [ultimaPedida, setUltimaPedida] = useState(buscaPedida);
  if (buscaPedida && buscaPedida !== ultimaPedida) {
    setUltimaPedida(buscaPedida);
    setBusca(buscaPedida);
  }
  const [estado, setEstado] = useState<Estado>({ lista: null, data: null, erro: null, carregando: true });
  const [pagina, setPagina] = useState(1);
  const titulo = useRef<HTMLHeadingElement>(null);
  const pedido = useRef(0);

  async function carregar(d: string): Promise<ClassificacaoTributaria[] | null> {
    const vez = ++pedido.current;
    setEstado((e) => ({ ...e, erro: null, carregando: true }));
    try {
      const lista = await buscarClassificacoes(d);
      if (vez !== pedido.current) return null;
      setEstado({ lista, data: d, erro: null, carregando: false });
      setPagina(1);
      return lista;
    } catch (e) {
      if (vez !== pedido.current || ehAbortado(e)) return null;
      setEstado((s) => ({ ...s, erro: e instanceof Error ? e.message : String(e), carregando: false }));
      return null;
    }
  }

  useEffect(() => {
    void carregar(hoje());
    return () => {
      pedido.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // on paper, every classification found, not only the page on screen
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

  const resultado = useMemo(() => filtrarClassificacoes(estado.lista ?? [], busca), [estado.lista, busca]);
  const pag = imprimindo ? paginar(resultado.achadas, 1, Math.max(1, resultado.achadas.length)) : paginar(resultado.achadas, pagina);

  // a new search starts on the first page
  useEffect(() => setPagina(1), [busca]);

  const resumo = (n: number, d: string) =>
    busca.trim()
      ? `${plural(n, 'classificação encontrada', 'classificações encontradas')} para "${busca.trim()}", vigentes em ${dataBR(d)}`
      : `${plural(n, 'classificação vigente', 'classificações vigentes')} em ${dataBR(d)}`;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!dataValida(data)) {
      setErroData('Escolha uma data válida, como 01/06/2026.');
      document.getElementById('consulta-class-data')?.focus();
      return;
    }
    setErroData(null);
    let lista = estado.lista;
    if (estado.data !== data || !lista) lista = await carregar(data);
    if (!lista) return;
    const n = filtrarClassificacoes(lista, busca).achadas.length;
    anunciar(resumo(n, data));
    requestAnimationFrame(() => titulo.current?.focus());
  }

  function irPara(p: number, onde: 'topo' | 'base') {
    const nova = paginar(resultado.achadas, p);
    setPagina(nova.pagina);
    anunciar(`Página ${nova.pagina} de ${nova.paginas}.`);
    // from the bottom bar the new page starts above: bring its title into view and focus it
    if (onde === 'base') {
      requestAnimationFrame(() => {
        titulo.current?.scrollIntoView?.({ block: 'start' });
        titulo.current?.focus({ preventScroll: true });
      });
    }
  }

  return (
    <div className="pilha-larga">
      <p className="consulta-intro">
        A <Termo id="cclasstrib">classificação tributária</Termo> diz como a CBS e o IBS tratam o item: tributação integral, redução, isenção ou
        regime específico. Use o código na nota ou na revisão do regime regular.
      </p>
      <form className="consulta-form nao-imprimir" onSubmit={enviar} noValidate>
        <Campo
          id="consulta-class-data"
          rotulo="Vigente em"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          erro={erroData}
          obrigatorio
          classeCampo="consulta-campo-data"
        />
        <Campo
          rotulo="Buscar por código ou palavra"
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="cesta básica, medicamentos, 200028…"
          dica="Pode usar palavras do dia a dia: cesta básica, remédio, escola, transporte, aluguel."
          classeCampo="consulta-campo-busca"
          autoComplete="off"
        />
        <div className="consulta-botoes">
          <Botao type="submit" ocupado={estado.carregando} textoOcupado="Consultando…">
            Buscar
          </Botao>
        </div>
      </form>

      {estado.erro ? (
        <Aviso
          tipo="erro"
          anunciar
          titulo="Não foi possível carregar as classificações."
          acoes={
            <Botao variante="secundario" onClick={() => void carregar(dataValida(data) ? data : hoje())}>
              Tentar de novo
            </Botao>
          }
        >
          {estado.erro}
        </Aviso>
      ) : null}

      {estado.carregando && !estado.lista ? <Carregando>Carregando as classificações oficiais…</Carregando> : null}

      {estado.lista && estado.data ? (
        <section className="pilha" aria-labelledby="consulta-class-titulo">
          <h2 id="consulta-class-titulo" ref={titulo} tabIndex={-1} className="consulta-titulo-resultado">
            {resumo(resultado.achadas.length, estado.data)}
          </h2>
          {resultado.usados.length ? (
            <p className="dica">
              Também buscamos pelos termos da tabela oficial: {resultado.usados.map((u, i) => (
                <span key={u}>
                  {i ? ', ' : ''}
                  <q>{u}</q>
                </span>
              ))}
              .
            </p>
          ) : null}
          {resultado.achadas.length === 0 ? (
            <EstadoVazio
              titulo={`Nenhuma classificação com "${busca.trim()}"`}
              acao={
                <Botao variante="secundario" onClick={() => setBusca('')}>
                  Limpar a busca
                </Botao>
              }
            >
              Tente outra palavra (por exemplo: alimentos, saúde, transporte) ou o código de 6 dígitos.
            </EstadoVazio>
          ) : (
            <>
              {pag.paginas > 1 ? <Paginacao pag={pag} onde="topo" aoIr={irPara} /> : null}
              <Tabela
                legenda={`Classificações tributárias, página ${pag.pagina} de ${pag.paginas}`}
                linhas={pag.itens}
                chave={(c) => c.codigo}
                colunas={COLUNAS}
                className="consulta-tabela-class"
              />
              {pag.paginas > 1 ? <Paginacao pag={pag} onde="base" aoIr={irPara} /> : null}
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}

/** Previous / next page bar. A button that becomes disabled at an end hands focus to the other one. */
function Paginacao({ pag, onde, aoIr }: { pag: Pagina<unknown>; onde: 'topo' | 'base'; aoIr: (p: number, onde: 'topo' | 'base') => void }) {
  const anterior = useRef<HTMLButtonElement>(null);
  const proxima = useRef<HTMLButtonElement>(null);
  const ir = (p: number, de: 'anterior' | 'proxima') => {
    aoIr(p, onde);
    if (onde === 'topo' && de === 'proxima' && p >= pag.paginas) requestAnimationFrame(() => anterior.current?.focus());
    if (onde === 'topo' && de === 'anterior' && p <= 1) requestAnimationFrame(() => proxima.current?.focus());
  };
  return (
    <nav className="consulta-paginas nao-imprimir" aria-label={onde === 'topo' ? 'Páginas do resultado' : 'Páginas do resultado (fim da lista)'}>
      <Botao ref={anterior} variante="secundario" tamanho="pequeno" disabled={pag.pagina <= 1} onClick={() => ir(pag.pagina - 1, 'anterior')}>
        Página anterior
      </Botao>
      <span className="consulta-paginas-texto numero">
        Página {inteiroBR(pag.pagina)} de {inteiroBR(pag.paginas)} · {inteiroBR(pag.de)} a {inteiroBR(pag.ate)} de {inteiroBR(pag.total)}
      </span>
      <Botao ref={proxima} variante="secundario" tamanho="pequeno" disabled={pag.pagina >= pag.paginas} onClick={() => ir(pag.pagina + 1, 'proxima')}>
        Próxima página
      </Botao>
    </nav>
  );
}
