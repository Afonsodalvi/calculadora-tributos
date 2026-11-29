// The invoices of the Simples screen, grouped by competência, with filters (month, only what needs
// action, only what is out of the calculation, search by number or client). Each row shows why an
// invoice is out, with its toggle ("Incluir mesmo assim" for another CNPJ, "Tirar do cálculo",
// "Incluir de novo"), and lets the person fill what the file lacked (month, value) and choose the
// activity. Tables window above 300 rows and become cards on narrow screens (ui/Tabela).
import { useEffect, useMemo, useRef, useState } from 'react';
import { anunciar } from '../../lib/anunciar';
import { brl, capital, codigoServico, mesLongo, mesValido, nbsFmt, plural } from '../../lib/formato';
import { somarLista } from '../../lib/decimal';
import { issTexto } from '../../lib/regras/simples';
import type { AtividadeSimples, SimplesInfo } from '../../lib/tipos';
import { Botao, Campo, CampoValor, Dialogo, EstadoVazio, Selecao, Tabela, type ColunaTabela, type OpcaoSelecao } from '../../ui';
import { ehDeArquivo, ehDigitada, type NotaGuardada } from './estado';
import {
  aplicarEscolha,
  descreverNota,
  escolhaDaNota,
  faltasDaNota,
  FILTRO_INICIAL,
  filtrarNotas,
  idCampoNota,
  incluida,
  mesCoberto,
  nomeNota,
  precisaDeAcao,
  temMes,
  temValor,
  type EscolhaInclusao,
  type Filtro,
  type ModoFiltro,
} from './regras';

export interface TabelaNotasProps {
  notas: NotaGuardada[];
  motivos: Map<string, string | null>;
  /** ids of the invoices of another CNPJ/CPF (to tell "kept anyway" apart) */
  outroCnpj: ReadonlySet<string>;
  atividades: AtividadeSimples[];
  periodos: SimplesInfo['periodos'] | undefined;
  filtro: Filtro;
  aoFiltrar: (f: Filtro) => void;
  aoMudarNota: (id: string, mudar: (n: NotaGuardada) => NotaGuardada) => void;
  aoRemover: (ids: string[], descricao: string) => void;
  /** moves the focus to an element id after the next render (`reserva` when it is gone) */
  focar: (id: string, reserva?: string) => void;
}

export const ID_TITULO_NOTAS = 'simples-notas-titulo';
export const idGrupoNotas = (mes: string): string => `grupo-notas-${mes}`;

const ROTULO_ESCOLHA: Record<Exclude<EscolhaInclusao, null>, string> = {
  'incluir-mesmo-assim': 'Incluir mesmo assim',
  'desfazer-inclusao': 'Tirar do cálculo',
  'incluir-de-novo': 'Incluir de novo',
  tirar: 'Tirar do cálculo',
};

/** "11/2026" or "2026-11" → "2026-11"; "" → ""; anything else → null. */
export function lerMes(t: string): string | null {
  const s = t.trim();
  if (!s) return '';
  if (mesValido(s)) return s;
  const m = /^(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(s);
  if (!m) return null;
  const c = `${m[2]}-${(m[1] ?? '').padStart(2, '0')}`;
  return mesValido(c) ? c : null;
}

/**
 * Month of an invoice whose file had none. Kept as local text while typing (browsers without a
 * month picker show a text box); saved on blur or Enter. The row then moves to its month's group,
 * so the focus goes back to where it was heading (same control id in the moved row).
 */
function CampoMesNota({ n, falta, aoConfirmar }: { n: NotaGuardada; falta: boolean; aoConfirmar: (mes: string | null, proximoFoco: string | null) => void }) {
  const id = idCampoNota(n.id, 'mes');
  const [texto, setTexto] = useState(n.competencia ?? '');
  const [invalido, setInvalido] = useState(false);
  useEffect(() => {
    setTexto(n.competencia ?? '');
  }, [n.competencia]);
  const confirmar = (proximoFoco: string | null) => {
    const v = lerMes(texto);
    if (v === null) {
      setInvalido(true);
      return;
    }
    setInvalido(false);
    const novo = v || null;
    if (novo !== (n.competencia ?? null)) aoConfirmar(novo, proximoFoco);
  };
  return (
    <Campo
      id={id}
      rotulo={`Mês de competência da ${descreverNota(n)}`}
      rotuloOculto
      type="month"
      placeholder="AAAA-MM"
      value={texto}
      erro={invalido ? 'Use o formato AAAA-MM, por exemplo 2026-11' : falta ? 'Informe o mês' : undefined}
      classeCampo="campo-na-linha"
      onChange={(e) => {
        setTexto(e.target.value);
        if (invalido && lerMes(e.target.value) !== null) setInvalido(false);
      }}
      onBlur={(e) => confirmar((e.relatedTarget as HTMLElement | null)?.id || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          confirmar(id);
        }
      }}
    />
  );
}

export function opcoesAtividade(atividades: AtividadeSimples[]): OpcaoSelecao[] {
  return atividades.map((a) => ({ valor: a.id, rotulo: a.nome, grupo: a.grupo, titulo: `Exemplos: ${a.exemplos}` }));
}

function Servico({ n }: { n: NotaGuardada }) {
  if (ehDigitada(n)) {
    return (
      <>
        <span>{n.descricao ?? 'Valor digitado'}</span>
        {n.issRetido ? <span className="nota-sub">ISS retido pelo cliente</span> : null}
      </>
    );
  }
  const avisos = [...(n.avisos ?? []), ...(n.avisosSimples ?? [])];
  const corpo =
    n.tipo === 'NFS-e' ? (
      <>
        <span>{[codigoServico(n.cTribNac), n.descricao ?? n.itemLc116].filter(Boolean).join(' · ') || 'Serviço'}</span>
        {n.nbs || issTexto(n) ? <span className="nota-sub">{[n.nbs ? `NBS ${nbsFmt(n.nbs)}` : null, issTexto(n)].filter(Boolean).join(' · ')}</span> : null}
      </>
    ) : (
      <>
        <span>{plural(n.itens?.length ?? 0, 'item', 'itens')}</span>
        {n.itens?.length ? (
          <span className="nota-sub">
            {n.itens
              .slice(0, 2)
              .map((i) => `${i.descricao ?? 'item'}${i.cfop ? ` (CFOP ${i.cfop})` : ''}`)
              .join('; ')}
            {n.itens.length > 2 ? '…' : ''}
          </span>
        ) : null}
      </>
    );
  return (
    <>
      {corpo}
      {avisos.map((a, i) => (
        <span key={i} className="nota-aviso">
          {a}
        </span>
      ))}
    </>
  );
}

export function TabelaNotas({ notas, motivos, outroCnpj, atividades, periodos, filtro, aoFiltrar, aoMudarNota, aoRemover, focar }: TabelaNotasProps) {
  const [confirmar, setConfirmar] = useState<{ ids: string[]; mes: string } | null>(null);
  const nomesAtividade = useMemo(() => new Map(atividades.map((a) => [a.id, a.nome])), [atividades]);
  const opcoes = useMemo(() => opcoesAtividade(atividades), [atividades]);

  // rows shown under the current filter stay while the person works on them (regras.ts filtrarNotas)
  const fixas = useRef<{ chave: string; ids: Set<string> }>({ chave: '', ids: new Set() });
  const visiveis = useMemo(() => {
    const chave = JSON.stringify(filtro);
    if (fixas.current.chave !== chave) fixas.current = { chave, ids: new Set() };
    const lista = filtrarNotas(notas, motivos, filtro, fixas.current.ids);
    for (const n of lista) fixas.current.ids.add(n.id);
    return lista;
  }, [notas, motivos, filtro]);
  const contagem = useMemo(() => {
    const porMes = new Map<string, number>();
    let semMes = 0;
    for (const n of notas) {
      if (temMes(n)) porMes.set(n.competencia as string, (porMes.get(n.competencia as string) ?? 0) + 1);
      else semMes++;
    }
    return {
      porMes: [...porMes.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      semMes,
      pendencias: notas.filter((n) => precisaDeAcao(n, motivos)).length,
      fora: notas.filter((n) => !incluida(n, motivos)).length,
    };
  }, [notas, motivos]);

  // groups by competência (only when every month is shown)
  const grupos = useMemo(() => {
    const m = new Map<string, NotaGuardada[]>();
    for (const n of visiveis) {
      const k = temMes(n) ? (n.competencia as string) : 'sem-mes';
      m.set(k, [...(m.get(k) ?? []), n]);
    }
    return [...m.entries()].sort((a, b) => (a[0] === 'sem-mes' ? -1 : b[0] === 'sem-mes' ? 1 : a[0].localeCompare(b[0])));
  }, [visiveis]);

  const remover = (n: NotaGuardada, lista: NotaGuardada[]) => {
    const i = lista.findIndex((x) => x.id === n.id);
    const proxima = lista[i + 1] ?? lista[i - 1];
    aoRemover([n.id], descreverNota(n));
    focar(proxima ? idCampoNota(proxima.id, 'remover') : ID_TITULO_NOTAS, ID_TITULO_NOTAS);
  };

  const alternar = (n: NotaGuardada, escolha: Exclude<EscolhaInclusao, null>) => {
    aoMudarNota(n.id, (x) => aplicarEscolha(x, escolha));
    const nome = descreverNota(n);
    anunciar(escolha === 'tirar' || escolha === 'desfazer-inclusao' ? `${capital(nome)} saiu do cálculo.` : `${capital(nome)} voltou para o cálculo.`);
    // the same button, now with the opposite action
    focar(idCampoNota(n.id, 'incluir'), idCampoNota(n.id, 'remover'));
  };

  /** Month typed for an invoice whose file had none (the file's own month is the group's). */
  const campoMes = (n: NotaGuardada) => (
    <CampoMesNota
      n={n}
      falta={faltasDaNota(n, motivos).mes}
      aoConfirmar={(mes, proximoFoco) => {
        aoMudarNota(n.id, (x) => ({ ...x, competencia: mes, competenciaDigitada: true }) as NotaGuardada);
        if (mes) anunciar(`${capital(descreverNota(n))} foi para ${mesLongo(mes)}.`);
        if (proximoFoco) focar(proximoFoco);
      }}
    />
  );
  // only the group of invoices without a month has a month column: elsewhere the group says it
  const colunaMes: ColunaTabela<NotaGuardada> = { id: 'mes', titulo: 'Mês', largura: '9rem', celula: campoMes };

  const colunas = (lista: NotaGuardada[], mesGrupo: string): ColunaTabela<NotaGuardada>[] => [
    {
      id: 'nota',
      titulo: 'Nota',
      principal: true,
      largura: '24%',
      ordenar: (n) => (ehDeArquivo(n) ? (n.numero ?? '') : ''),
      celula: (n) => {
        const motivo = motivos.get(n.id) ?? null;
        return (
          <div className="nota-titulo">
            <span className="nota-nome">{nomeNota(n)}</span>
            {ehDeArquivo(n) && n.prestador?.nome ? <span className="nota-sub">Emitida por {n.prestador.nome}</span> : null}
            {ehDeArquivo(n) ? <span className="nota-sub">{n.tomador?.nome ? `Para ${n.tomador.nome}` : n.arquivo}</span> : null}
            {mesGrupo !== 'sem-mes' && ehDeArquivo(n) && n.competenciaDigitada ? (
              <span className="nota-mes-digitado">
                <span className="nota-sub" aria-hidden="true">
                  Mês digitado por você:
                </span>
                {campoMes(n)}
              </span>
            ) : null}
            {motivo ? (
              <span className="nota-fora-texto">Fora do cálculo: {motivo}</span>
            ) : escolhaDaNota(n, motivo, outroCnpj.has(n.id)) === 'desfazer-inclusao' ? (
              <span className="nota-incluida">Incluída mesmo sendo de outro CNPJ/CPF.</span>
            ) : null}
          </div>
        );
      },
    },
    ...(mesGrupo === 'sem-mes' ? [colunaMes] : []),
    {
      id: 'servico',
      titulo: 'Serviço ou produto',
      celula: (n) => (
        <div className="nota-servico">
          <Servico n={n} />
        </div>
      ),
    },
    {
      id: 'valor',
      titulo: 'Valor',
      alinhar: 'fim',
      largura: '9.5rem',
      ordenar: (n) => (temValor(n) ? Number(n.valor) : -1),
      celula: (n) => {
        if (temValor(n) && !n.valorDigitado) return <span className="numero">{brl(n.valor)}</span>;
        const falta = faltasDaNota(n, motivos).valor;
        return (
          <CampoValor
            id={idCampoNota(n.id, 'valor')}
            rotulo={`Valor da ${descreverNota(n)}`}
            rotuloOculto
            valor={n.valor ?? ''}
            erro={falta && !n.valorDigitado ? 'A nota não trouxe o valor: digite-o' : undefined}
            mensagemInvalido="Digite um valor como 1.500,00"
            classeCampo="campo-na-linha"
            aoMudar={(v) => aoMudarNota(n.id, (x) => ({ ...x, valor: v || null, valorDigitado: true }) as NotaGuardada)}
          />
        );
      },
    },
    {
      id: 'atividade',
      titulo: 'Atividade no Simples',
      largura: '16rem',
      ordenar: (n) => (n.atividade ? (nomesAtividade.get(n.atividade) ?? '') : ''),
      celula: (n) => {
        const falta = faltasDaNota(n, motivos).atividade;
        const sugestao = ehDeArquivo(n) ? n.sugestao : null;
        return (
          <div className="nota-atividade">
            <Selecao
              id={idCampoNota(n.id, 'atividade')}
              rotulo={`Tipo de atividade da ${descreverNota(n)}`}
              rotuloOculto
              vazio="Escolha…"
              opcoes={opcoes}
              valor={n.atividade ?? ''}
              erro={falta ? 'Escolha o tipo de atividade' : undefined}
              aoMudar={(v) => aoMudarNota(n.id, (x) => ({ ...x, atividade: v || null }) as NotaGuardada)}
            />
            {sugestao ? (
              <span className="nota-sub">
                {sugestao.atividade === n.atividade ? 'Sugestão' : `Sugestão: ${nomesAtividade.get(sugestao.atividade) ?? sugestao.atividade}`} com base em {sugestao.curto ?? sugestao.motivo}
              </span>
            ) : null}
            {sugestao?.curto && sugestao.motivo !== sugestao.curto ? (
              <details className="nota-porque">
                <summary>Por que esta sugestão?</summary>
                <span className="nota-motivo">{sugestao.motivo}</span>
              </details>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'acoes',
      titulo: 'Ações',
      tituloOculto: true,
      celula: (n) => {
        const escolha = escolhaDaNota(n, motivos.get(n.id) ?? null, outroCnpj.has(n.id));
        return (
          <div className="nota-acoes nao-imprimir">
            {escolha ? (
              <Botao
                variante={escolha === 'tirar' || escolha === 'desfazer-inclusao' ? 'discreto' : 'secundario'}
                tamanho="pequeno"
                id={idCampoNota(n.id, 'incluir')}
                aria-label={`${ROTULO_ESCOLHA[escolha]}: ${descreverNota(n)}`}
                onClick={() => alternar(n, escolha)}
              >
                {ROTULO_ESCOLHA[escolha]}
              </Botao>
            ) : null}
            <Botao variante="discreto" tamanho="pequeno" id={idCampoNota(n.id, 'remover')} aria-label={`Remover ${descreverNota(n)}`} onClick={() => remover(n, lista)}>
              Remover
            </Botao>
          </div>
        );
      },
    },
  ];

  // the month chosen in the filter has no invoices any more (removed, or moved to another month)
  const mesSumiu = filtro.mes !== 'todos' && (filtro.mes === 'sem-mes' ? !contagem.semMes : !contagem.porMes.some(([m]) => m === filtro.mes));
  useEffect(() => {
    if (mesSumiu && !visiveis.length) aoFiltrar({ ...filtro, mes: 'todos' });
  }, [mesSumiu, visiveis.length, filtro, aoFiltrar]);

  const filtrando = filtro.mes !== 'todos' || filtro.modo !== 'todas' || filtro.busca.trim() !== '';
  const opcoesMes: OpcaoSelecao[] = [
    { valor: 'todos', rotulo: `Todos os meses (${notas.length})` },
    ...contagem.porMes.map(([m, q]) => ({ valor: m, rotulo: `${capital(mesLongo(m))} (${q})` })),
    ...(contagem.semMes || filtro.mes === 'sem-mes' ? [{ valor: 'sem-mes', rotulo: `Sem mês (${contagem.semMes})` }] : []),
    ...(mesSumiu && filtro.mes !== 'sem-mes' ? [{ valor: filtro.mes, rotulo: `${capital(mesLongo(filtro.mes))} (0)` }] : []),
  ];
  const modos: { valor: ModoFiltro; rotulo: string; id: string }[] = [
    { valor: 'todas', rotulo: 'Todas', id: 'filtro-todas' },
    { valor: 'pendencias', rotulo: `Só as que precisam de ação (${contagem.pendencias})`, id: 'filtro-pendencias' },
    { valor: 'fora', rotulo: `Só as fora do cálculo (${contagem.fora})`, id: 'filtro-fora' },
  ];

  return (
    <div className="notas-simples">
      <div className="filtros-notas nao-imprimir">
        <Selecao rotulo="Mês" valor={filtro.mes} aoMudar={(mes) => aoFiltrar({ ...filtro, mes })} opcoes={opcoesMes} />
        <fieldset className="filtro-modo">
          <legend className="campo-rotulo">Mostrar</legend>
          <div className="filtro-modo-opcoes">
            {modos.map((m) => (
              <label key={m.valor} className="opcao">
                <input type="radio" name="modo-notas" id={m.id} value={m.valor} checked={filtro.modo === m.valor} onChange={() => aoFiltrar({ ...filtro, modo: m.valor })} />
                <span>{m.rotulo}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Campo rotulo="Buscar por número ou cliente" type="search" id="busca-notas" value={filtro.busca} onChange={(e) => aoFiltrar({ ...filtro, busca: e.target.value })} autoComplete="off" />
      </div>
      <div className="filtros-resumo nao-imprimir">
        <p className="dica" role="status">
          {filtrando ? `Mostrando ${plural(visiveis.length, 'nota', 'notas')} de ${notas.length}.` : `${plural(notas.length, 'nota', 'notas')}.`}
        </p>
        {filtrando ? (
          <Botao variante="discreto" tamanho="pequeno" onClick={() => aoFiltrar(FILTRO_INICIAL)}>
            Limpar filtros
          </Botao>
        ) : null}
      </div>

      {!visiveis.length ? (
        <EstadoVazio
          titulo="Nenhuma nota com esses filtros"
          acao={
            <Botao variante="secundario" onClick={() => aoFiltrar(FILTRO_INICIAL)}>
              Mostrar todas as notas
            </Botao>
          }
        >
          Mude o mês, a busca ou o que mostrar.
        </EstadoVazio>
      ) : (
        grupos.map(([mes, lista]) => {
          const dentro = lista.filter((n) => incluida(n, motivos));
          const total = somarLista(dentro.filter(temValor).map((n) => n.valor));
          const idGrupo = idGrupoNotas(mes);
          const titulo = mes === 'sem-mes' ? 'Notas sem mês de competência' : capital(mesLongo(mes));
          return (
            <section key={mes} className="grupo-notas" aria-label={mes === 'sem-mes' ? titulo : `Notas de ${mesLongo(mes)}`}>
              <div className="grupo-notas-cabeca">
                <div>
                  <h3 id={idGrupo} tabIndex={-1}>
                    {titulo}
                  </h3>
                  <p className="dica">
                    {plural(lista.length, 'nota', 'notas')}
                    {mes !== 'sem-mes' ? ` · ${brl(total)} no cálculo` : ''}
                    {lista.length - dentro.length ? ` · ${lista.length - dentro.length} fora do cálculo` : ''}
                  </p>
                  {mes === 'sem-mes' ? (
                    <p className="nota-aviso">O arquivo não trouxe o mês: digite o mês de competência de cada uma (AAAA-MM ou MM/AAAA).</p>
                  ) : !mesCoberto(mes, periodos) ? (
                    <p className="nota-aviso">As tabelas desta calculadora não cobrem {mesLongo(mes)}: este mês não será calculado.</p>
                  ) : null}
                </div>
                {mes !== 'sem-mes' && !filtro.busca && filtro.modo === 'todas' ? (
                  <Botao variante="discreto" tamanho="pequeno" className="nao-imprimir" onClick={() => setConfirmar({ ids: lista.map((n) => n.id), mes })}>
                    Remover as notas deste mês
                  </Botao>
                ) : null}
              </div>
              <Tabela
                legenda={`${titulo}: notas`}
                linhas={lista}
                chave={(n) => n.id}
                classeLinha={(n) => (incluida(n, motivos) ? (precisaDeAcao(n, motivos) ? 'linha-pendente' : undefined) : 'linha-excluida')}
                colunas={colunas(lista, mes)}
              />
            </section>
          );
        })
      )}

      <Dialogo
        aberto={confirmar != null}
        aoFechar={() => setConfirmar(null)}
        alerta
        titulo={confirmar ? `Remover as notas de ${mesLongo(confirmar.mes)}?` : ''}
        descricao={
          confirmar
            ? `${plural(confirmar.ids.length, 'nota sai', 'notas saem')} desta tela. Os arquivos no seu computador não são apagados; para trazê-las de volta, envie os arquivos de novo. Se o mês já foi calculado, o resultado continua no histórico.`
            : undefined
        }
        acoes={
          <>
            <Botao variante="secundario" onClick={() => setConfirmar(null)}>
              Cancelar
            </Botao>
            <Botao
              variante="perigo"
              onClick={() => {
                if (!confirmar) return;
                aoRemover(confirmar.ids, `${plural(confirmar.ids.length, 'nota', 'notas')} de ${mesLongo(confirmar.mes)}`);
                setConfirmar(null);
                focar(ID_TITULO_NOTAS);
              }}
            >
              Remover as notas
            </Botao>
          </>
        }
      />
    </div>
  );
}
