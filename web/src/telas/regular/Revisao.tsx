// Review of the operations before calculating ("Confira antes de calcular"): one row per invoice
// with the date, the município where the IBS is due and the items with their classification.
// Long lists stay fast: the table is windowed above 300 rows, the município picker is mounted only
// in the row being edited and the classification picker only in the item dialog (never one list
// per row, B7), and the rows keep their DOM node (stable key) so focus survives edits (B6).
import { brl, nbsFmt, ncmFmt, plural } from '../../lib/formato';
import { ehMotivoOutroCnpj } from '../../lib/regras/notas';
import { desde2027, temAliquotaIS } from '../../lib/regras/regular';
import type { ItemOperacao, OperacaoRegular } from '../../lib/tipos';
import { Botao, Campo, CampoValor, Tabela, type ColunaTabela } from '../../ui';
import { CampoMunicipio } from './campos';
import { chaveEditorMunicipio, idCampo, useRegular } from './contexto';
import { CAMPOS_DO_EDITOR, textoErro, type CampoErro } from './erros';
import { itemTemBase, tituloOperacao } from './estado';

const SEM_MUNICIPIO = /^Município do fato gerador não identificado/;

function ErrosDoCampo({ notaId, campos, item = null }: { notaId: string; campos: CampoErro[]; item?: number | null }) {
  const ctx = useRegular();
  const lista = (ctx.erros.get(notaId) ?? []).filter((e) => campos.includes(e.campo) && (item == null || e.item === item));
  if (!lista.length) return null;
  return (
    <>
      {lista.map((e, k) => (
        <p key={k} className="campo-erro reg-erro">
          {textoErro(e)}
        </p>
      ))}
    </>
  );
}

function CelulaNota({ op }: { op: OperacaoRegular }) {
  const ctx = useRegular();
  const t = tituloOperacao(op);
  const outro = ehMotivoOutroCnpj(op.ignorar);
  const avisos = (op.avisos ?? []).filter((a) => !(op.municipio && SEM_MUNICIPIO.test(a)));
  const pend = ctx.pendencias.get(op.notaId) ?? [];
  return (
    <div className="reg-nota">
      <strong className="reg-nota-titulo">{t}</strong>
      {op.emitente ? <span className="reg-sub">Emitida por {op.emitente}</span> : null}
      {op.destinatario ? <span className="reg-sub">Para {op.destinatario}</span> : null}
      {op.arquivo ? <span className="reg-sub reg-arquivo">{op.arquivo}</span> : null}
      {op.ignorar ? (
        <p className="reg-fora">
          <span className="reg-carimbo">Fora do cálculo</span>
          <span className="sr-only">:</span> {op.ignorar}
        </p>
      ) : null}
      {outro ? (
        <div className="linha-acoes">
          <Botao id={idCampo(op.notaId, 'inclusao')} variante="secundario" tamanho="pequeno" onClick={() => ctx.incluirMesmoAssim(op.notaId, true)} aria-label={`Incluir mesmo assim: ${t}`}>
            Incluir mesmo assim
          </Botao>
        </div>
      ) : null}
      {op.incluirMesmoAssim && !op.ignorar && ctx.incluidasDeOutro.has(op.notaId) ? (
        <>
          <span className="reg-sub">Incluída mesmo sendo de outro CNPJ ou CPF.</span>
          <div className="linha-acoes">
            <Botao id={idCampo(op.notaId, 'inclusao')} variante="discreto" tamanho="pequeno" onClick={() => ctx.incluirMesmoAssim(op.notaId, false)} aria-label={`Tirar do cálculo: ${t}`}>
              Tirar do cálculo
            </Botao>
          </div>
        </>
      ) : null}
      {!op.ignorar && pend.length ? (
        <p className="reg-pendente">
          <span className="sr-only">Precisa de ajuste: </span>
          {plural(pend.length, 'coisa para resolver', 'coisas para resolver')}
        </p>
      ) : null}
      <ErrosDoCampo notaId={op.notaId} campos={['tpDoc', 'geral']} />
      {avisos.length ? (
        <ul className="reg-avisos" aria-label={`Avisos da leitura de ${t}`}>
          {avisos.map((a, k) => (
            <li key={k}>{a}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CelulaData({ op }: { op: OperacaoRegular }) {
  const ctx = useRegular();
  const erros = (ctx.erros.get(op.notaId) ?? []).filter((e) => e.campo === 'data');
  const falta = !op.ignorar && !op.data;
  return (
    <Campo
      id={idCampo(op.notaId, 'data')}
      type="date"
      rotulo={`Data do fato gerador de ${tituloOperacao(op)}`}
      rotuloOculto
      value={op.data ?? ''}
      onChange={(e) => {
        const v = e.target.value;
        ctx.atualizar(op.notaId, (o) => ({ ...o, data: v || null }));
      }}
      dica={op.origem?.data}
      erro={erros.length ? erros.map(textoErro).join(' ') : falta ? 'Informe a data.' : undefined}
      classeCampo="reg-campo-data"
    />
  );
}

function CelulaMunicipio({ op }: { op: OperacaoRegular }) {
  const ctx = useRegular();
  const t = tituloOperacao(op);
  const chave = chaveEditorMunicipio(op.notaId);
  const editando = ctx.abertos.has(chave);
  const erros = (ctx.erros.get(op.notaId) ?? []).filter((e) => e.campo === 'municipio');
  const nome = op.municipio ? (ctx.nomes.get(op.municipio) ?? `Código IBGE ${op.municipio}`) : null;
  return (
    <div className="reg-municipio">
      {editando ? (
        <>
          <CampoMunicipio
            id={idCampo(op.notaId, 'municipio')}
            rotulo={`Município onde o IBS de ${t} é devido`}
            rotuloOculto
            valor={op.municipio}
            erro={erros.length ? erros.map(textoErro).join(' ') : undefined}
            aoMudar={(codigo) => {
              if (!codigo) return;
              ctx.atualizar(op.notaId, (o) => ({ ...o, municipio: codigo, origem: { ...o.origem, municipio: 'escolhido por você' } }));
              ctx.abrir(chave, false);
              ctx.pedirFoco({ notaId: op.notaId, campo: 'alterar-municipio' });
            }}
          />
          <Botao
            variante="discreto"
            tamanho="pequeno"
            onClick={() => {
              ctx.abrir(chave, false);
              ctx.pedirFoco({ notaId: op.notaId, campo: 'alterar-municipio' });
            }}
          >
            Cancelar
          </Botao>
        </>
      ) : (
        <>
          {nome ? <span className="reg-municipio-nome">{nome}</span> : <span className={op.ignorar ? 'reg-sub' : 'reg-pendente'}>Não identificado</span>}
          {op.origem?.municipio ? <span className="reg-sub">{op.origem.municipio}</span> : null}
          <ErrosDoCampo notaId={op.notaId} campos={['municipio']} />
          <div className="linha-acoes">
            <Botao
              id={idCampo(op.notaId, 'alterar-municipio')}
              variante={op.municipio || op.ignorar ? 'discreto' : 'secundario'}
              tamanho="pequeno"
              aria-label={op.municipio ? `Alterar o município de ${t}` : `Escolher o município de ${t}`}
              onClick={() => {
                ctx.abrir(chave, true);
                ctx.pedirFoco({ notaId: op.notaId, campo: 'municipio' });
              }}
            >
              {op.municipio ? 'Alterar' : 'Escolher o município'}
            </Botao>
          </div>
        </>
      )}
    </div>
  );
}

function textoBase(it: ItemOperacao): string | null {
  if (it.baseCalculo != null && it.baseCalculo !== '') return `Base ${brl(it.baseCalculo)}`;
  if (it.impostoSeletivo) return 'Base: a do Imposto Seletivo mais o IS da nota';
  if (it.gComponentesBC && Object.keys(it.gComponentesBC).length) return 'Base: pelos valores da nota';
  return null;
}

/** Imposto Seletivo rates of one item from 2027 (the official table has none): prefilled from the invoice. */
function AliquotasIS({ op, it, i }: { op: OperacaoRegular; it: ItemOperacao; i: number }) {
  const ctx = useRegular();
  const mudar = (k: 'adValorem' | 'adRem', v: string) =>
    ctx.atualizarItem(op.notaId, i, (x) => {
      const a = { ...(x.aliquotasIS ?? {}) };
      if (v) a[k] = v;
      else delete a[k];
      return { ...x, aliquotasIS: a };
    });
  const falta = !op.ignorar && !temAliquotaIS(it);
  return (
    <div className="reg-aliquotas-is">
      <CampoValor
        id={idCampo(op.notaId, 'aliquotasIS', i)}
        rotulo="Alíquota do IS (%)"
        tipo="percentual"
        casas={4}
        max="100"
        obrigatorio={false}
        placeholder="ex.: 10"
        valor={it.aliquotasIS?.adValorem ?? ''}
        aoMudar={(v) => mudar('adValorem', v)}
        mensagemInvalido="Digite um número como 10 ou 2,50"
      />
      <CampoValor
        id={idCampo(op.notaId, 'aliquotasIS-adRem', i)}
        rotulo="IS por unidade (R$)"
        casas={4}
        obrigatorio={false}
        placeholder="opcional"
        valor={it.aliquotasIS?.adRem ?? ''}
        aoMudar={(v) => mudar('adRem', v)}
        mensagemInvalido="Digite um número como 10 ou 2,50"
      />
      {falta ? <p className="reg-pendente">Informe a alíquota do Imposto Seletivo deste item.</p> : null}
    </div>
  );
}

function ItemDaOperacao({ op, it, i }: { op: OperacaoRegular; it: ItemOperacao; i: number }) {
  const ctx = useRegular();
  const produto = it.ncm ? `NCM ${ncmFmt(it.ncm)}` : it.nbs ? `NBS ${nbsFmt(it.nbs)}` : 'sem NCM ou NBS';
  const cls = ctx.descricoes.get(it.cClassTrib);
  const base = textoBase(it);
  const errosEditor = (ctx.erros.get(op.notaId) ?? []).filter((e) => e.item === i && CAMPOS_DO_EDITOR.has(e.campo));
  return (
    <li className="reg-item">
      <div className="reg-item-topo">
        <span className="reg-item-nome">
          Item {it.numero}: {produto}
        </span>
        {it.descricao ? <span className="reg-sub">{it.descricao}</span> : null}
      </div>
      <span className="reg-item-linha">
        Classificação <span className="numero">{it.cClassTrib}</span>
        {cls?.descricaoTratamentoTributario ? ` · ${cls.descricaoTratamentoTributario}` : ''} · CST <span className="numero">{it.cst}</span>
      </span>
      {it.tributacaoRegular ? (
        <span className="reg-sub">
          Tributação regular: CST {it.tributacaoRegular.cst ?? '—'}, classificação {it.tributacaoRegular.cClassTrib ?? '—'}
        </span>
      ) : null}
      {base ? <span className="reg-sub">{base}</span> : !op.ignorar ? <span className="reg-pendente">Falta a base de cálculo</span> : null}
      {it.impostoSeletivo ? <span className="reg-sub">Com Imposto Seletivo</span> : null}
      {it.impostoSeletivo && desde2027(op) ? <AliquotasIS op={op} it={it} i={i} /> : null}
      {errosEditor.length ? (
        <ul className="reg-erros-item">
          {errosEditor.map((e, k) => (
            <li key={k} className="campo-erro">
              {textoErro(e)}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="linha-acoes">
        <Botao
          id={idCampo(op.notaId, 'editar-item', i)}
          variante={errosEditor.length || (!op.ignorar && !itemTemBase(it)) ? 'secundario' : 'discreto'}
          tamanho="pequeno"
          aria-haspopup="dialog"
          aria-label={`${errosEditor.length ? 'Corrigir' : 'Ajustar'} o item ${it.numero} de ${tituloOperacao(op)}`}
          onClick={() => {
            const campo = errosEditor[0]?.campo;
            if (campo) ctx.pedirFoco({ notaId: op.notaId, campo, item: i });
            else ctx.editarItem(op.notaId, i);
          }}
        >
          {errosEditor.length ? 'Corrigir o item' : 'Ajustar o item'}
        </Botao>
      </div>
    </li>
  );
}

function CelulaItens({ op }: { op: OperacaoRegular }) {
  return (
    <ul className="reg-itens" aria-label={`Itens de ${tituloOperacao(op)}`}>
      {op.itens.map((it, i) => (
        <ItemDaOperacao key={`${it.numero}-${i}`} op={op} it={it} i={i} />
      ))}
    </ul>
  );
}

export function TabelaRevisao({ linhas }: { linhas: OperacaoRegular[] }) {
  const ctx = useRegular();
  const colunas: ColunaTabela<OperacaoRegular>[] = [
    { id: 'nota', titulo: 'Nota', principal: true, largura: '24%', celula: (op) => <CelulaNota op={op} />, ordenar: (op) => tituloOperacao(op) },
    { id: 'data', titulo: 'Data do fato gerador', largura: '11rem', celula: (op) => <CelulaData op={op} />, ordenar: (op) => op.data ?? '' },
    { id: 'local', titulo: 'Local do IBS', largura: '18%', celula: (op) => <CelulaMunicipio op={op} />, ordenar: (op) => (op.municipio ? (ctx.nomes.get(op.municipio) ?? String(op.municipio)) : '') },
    { id: 'itens', titulo: 'Itens e classificação', celula: (op) => <CelulaItens op={op} /> },
    {
      id: 'remover',
      titulo: 'Remover',
      tituloOculto: true,
      celula: (op) => (
        <Botao id={idCampo(op.notaId, 'remover')} variante="discreto" tamanho="pequeno" onClick={() => ctx.remover(op.notaId)} aria-label={`Remover ${tituloOperacao(op)}`}>
          Remover
        </Botao>
      ),
    },
  ];
  return (
    <Tabela
      className="reg-tabela-revisao"
      legenda="Operações que serão calculadas"
      linhas={linhas}
      chave={(op) => op.notaId}
      colunas={colunas}
      classeLinha={(op) => (op.ignorar ? 'linha-excluida' : ctx.pendencias.has(op.notaId) || ctx.erros.has(op.notaId) ? 'reg-linha-pendente' : undefined)}
      janela={ctx.imprimindo ? Number.MAX_SAFE_INTEGER : 300}
    />
  );
}
