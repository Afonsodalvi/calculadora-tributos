// Editor of one item of an operation (E8), in a dialog so every field has room (also at 375px):
// classification and CST, NCM/NBS, base de cálculo and — when the invoice brings them — the regular
// taxation group (tributacaoRegular) and the Imposto Seletivo group. Changes apply as they are typed
// (the result turns stale); the errors of the last calculation show next to the field that caused
// them and disappear once that field changes.
import type { ReactNode } from 'react';
import { nbsFmt, ncmFmt } from '../../lib/formato';
import { desde2027 } from '../../lib/regras/regular';
import type { ImpostoSeletivoItem, ItemOperacao, OperacaoRegular } from '../../lib/tipos';
import { Botao, Campo, CampoValor, Dialogo, Termo } from '../../ui';
import { CampoClassificacao, CampoCodigo } from './campos';
import { idCampo, useRegular } from './contexto';
import { textoErro, type CampoErro } from './erros';
import { sem, tituloOperacao } from './estado';

/** The item editor of `op.itens[i]`, or nothing when that item no longer exists. */
export function DialogoItem({ op, i, aoFechar }: { op: OperacaoRegular | null; i: number; aoFechar: () => void }) {
  const it = op?.itens[i];
  const aberto = Boolean(op && it);
  const produto = it ? (it.ncm ? `NCM ${ncmFmt(it.ncm)}` : it.nbs ? `NBS ${nbsFmt(it.nbs)}` : 'sem NCM ou NBS') : '';
  return (
    <Dialogo
      aberto={aberto}
      aoFechar={aoFechar}
      largura="larga"
      titulo={op && it ? `Item ${it.numero} de ${tituloOperacao(op)}` : 'Item'}
      descricao={it ? [produto, it.descricao].filter(Boolean).join(' · ') : undefined}
      acoes={<Botao onClick={aoFechar}>Pronto</Botao>}
    >
      {op && it ? <EditorItem op={op} it={it} i={i} /> : null}
    </Dialogo>
  );
}

function EditorItem({ op, it, i }: { op: OperacaoRegular; it: ItemOperacao; i: number }) {
  const ctx = useRegular();
  const n = op.notaId;
  const erros = (ctx.erros.get(n) ?? []).filter((e) => e.item === i);
  const erro = (campo: CampoErro): ReactNode => {
    const lista = erros.filter((e) => e.campo === campo);
    return lista.length ? lista.map(textoErro).join(' ') : undefined;
  };
  const mudar = (f: (it: ItemOperacao) => ItemOperacao) => ctx.atualizarItem(n, i, f);
  const mudarIS = (parte: Partial<ImpostoSeletivoItem>) => mudar((x) => (x.impostoSeletivo ? { ...x, impostoSeletivo: { ...x.impostoSeletivo, ...parte } } : x));
  const id = (campo: string) => idCampo(n, campo, i);
  const outraBase = Boolean(it.impostoSeletivo) || Boolean(it.gComponentesBC && Object.keys(it.gComponentesBC).length);
  const antes2027 = !desde2027(op);

  return (
    <div className="reg-editor">
      {op.ignorar ? <p className="dica">Esta nota está fora do cálculo ({op.ignorar}). O que você mudar aqui só vale se ela voltar para o cálculo.</p> : null}
      <div className="reg-editor-grade">
        <CampoClassificacao
          id={id('cClassTrib')}
          rotulo={
            <>
              Classificação tributária (<Termo id="cclasstrib" />)
            </>
          }
          data={op.data}
          tpDoc={op.tpDoc}
          valor={it.cClassTrib}
          aoMudar={(c) => mudar((x) => ({ ...x, cClassTrib: c, cst: c.slice(0, 3) }))}
          dica="Quando a nota não traz a classificação, usamos 000001 (tributação integral)."
          erro={erro('cClassTrib')}
        />
        <CampoCodigo
          id={id('cst')}
          rotulo={<Termo id="cst" />}
          valor={it.cst}
          digitos={[3]}
          aoMudar={(v) => v && mudar((x) => ({ ...x, cst: v }))}
          dica="Os 3 primeiros dígitos da classificação."
          erro={erro('cst')}
        />
        {it.nbs != null && it.ncm == null ? (
          <CampoCodigo id={id('nbs')} rotulo={<Termo id="nbs" />} valor={it.nbs} digitos={[9]} opcional aoMudar={(v) => mudar((x) => ({ ...x, nbs: v }))} erro={erro('nbs')} placeholder="101011100" />
        ) : it.ncm != null ? (
          <CampoCodigo id={id('ncm')} rotulo={<Termo id="ncm" />} valor={it.ncm} digitos={[8]} opcional aoMudar={(v) => mudar((x) => ({ ...x, ncm: v }))} erro={erro('ncm')} placeholder="10063021" />
        ) : (
          <CampoCodigo
            id={id('ncm')}
            rotulo="NCM ou NBS"
            valor={null}
            digitos={[8, 9]}
            opcional
            dica="NCM (mercadoria) tem 8 dígitos; NBS (serviço), 9."
            aoMudar={(v) => mudar((x) => ({ ...x, ncm: v?.length === 8 ? v : null, nbs: v?.length === 9 ? v : null }))}
            erro={erro('ncm') ?? erro('nbs')}
            placeholder="10063021 ou 101011100"
          />
        )}
        <CampoValor
          id={id('baseCalculo')}
          rotulo={<Termo id="base-de-calculo">Base de cálculo</Termo>}
          obrigatorio={outraBase ? false : true}
          valor={it.baseCalculo ?? ''}
          aoMudar={(v) => mudar((x) => ({ ...x, baseCalculo: v || null }))}
          dica={
            it.impostoSeletivo
              ? 'Vazia: a calculadora usa a base do Imposto Seletivo mais o IS da nota.'
              : outraBase
                ? 'Vazia: a calculadora usa os valores da nota (produto, frete, seguro e outras despesas, menos o desconto).'
                : undefined
          }
          erro={erro('baseCalculo')}
          // empty means "use the invoice": never suggest "0,00" there
          placeholder={it.impostoSeletivo ? 'pela base do Imposto Seletivo' : outraBase ? 'pelos valores da nota' : undefined}
        />
      </div>

      {it.tributacaoRegular ? (
        <fieldset className="reg-grupo">
          <legend>Tributação regular</legend>
          <p className="dica">A nota informa como o item seria tributado sem o benefício (grupo gTribRegular). Corrija se a calculadora apontar erro aqui.</p>
          <div className="reg-editor-grade">
            <CampoCodigo
              id={id('tributacaoRegular.cst')}
              rotulo="CST da tributação regular"
              valor={it.tributacaoRegular.cst ?? null}
              digitos={[3]}
              aoMudar={(v) => v && mudar((x) => ({ ...x, tributacaoRegular: { ...x.tributacaoRegular, cst: v } }))}
              erro={erro('tributacaoRegular.cst')}
            />
            <CampoClassificacao
              id={id('tributacaoRegular.cClassTrib')}
              rotulo="Classificação da tributação regular"
              data={op.data}
              tpDoc={op.tpDoc}
              valor={it.tributacaoRegular.cClassTrib ?? null}
              aoMudar={(c) => mudar((x) => ({ ...x, tributacaoRegular: { ...x.tributacaoRegular, cClassTrib: c, cst: c.slice(0, 3) } }))}
              erro={erro('tributacaoRegular.cClassTrib')}
            />
          </div>
          <div className="linha-acoes">
            <Botao
              variante="discreto"
              tamanho="pequeno"
              onClick={() => {
                mudar((x) => sem(x, 'tributacaoRegular'));
                ctx.pedirFoco({ notaId: n, campo: 'cClassTrib', item: i });
              }}
            >
              Não usar a tributação regular deste item
            </Botao>
          </div>
        </fieldset>
      ) : null}

      {it.impostoSeletivo ? (
        <fieldset className="reg-grupo">
          <legend>
            Imposto Seletivo (<Termo id="is" />)
          </legend>
          {antes2027 ? <p className="dica">O Imposto Seletivo começa em 2027. Numa operação de 2026 a calculadora oficial recusa este grupo: tire-o para calcular a CBS e o IBS do item.</p> : null}
          <div className="reg-editor-grade">
            <CampoCodigo id={id('impostoSeletivo.cst')} rotulo="CST do Imposto Seletivo" valor={it.impostoSeletivo.cst ?? null} digitos={[3]} aoMudar={(v) => v && mudarIS({ cst: v })} erro={erro('impostoSeletivo.cst')} />
            <CampoClassificacao
              id={id('impostoSeletivo.cClassTrib')}
              rotulo="Classificação do Imposto Seletivo"
              imposto="is"
              data={op.data}
              valor={it.impostoSeletivo.cClassTrib ?? null}
              aoMudar={(c) => mudarIS({ cClassTrib: c, cst: c.slice(0, 3) })}
              erro={erro('impostoSeletivo.cClassTrib')}
            />
            <CampoValor
              id={id('impostoSeletivo.baseCalculo')}
              rotulo="Base do Imposto Seletivo"
              obrigatorio={false}
              valor={it.impostoSeletivo.baseCalculo ?? ''}
              aoMudar={(v) => mudarIS({ baseCalculo: v || null })}
              erro={erro('impostoSeletivo.baseCalculo')}
            />
            <CampoValor
              id={id('impostoSeletivo.quantidade')}
              rotulo="Quantidade tributada"
              tipo="numero"
              casas={4}
              obrigatorio={false}
              valor={it.impostoSeletivo.quantidade ?? ''}
              aoMudar={(v) => mudarIS({ quantidade: v || null })}
              erro={erro('impostoSeletivo.quantidade')}
            />
            <Campo
              id={id('impostoSeletivo.unidade')}
              rotulo="Unidade tributada"
              obrigatorio={false}
              maxLength={6}
              value={it.impostoSeletivo.unidade ?? ''}
              onChange={(e) => mudarIS({ unidade: e.target.value.trim() || null })}
              erro={erro('impostoSeletivo.unidade')}
              placeholder="KG, L, UN"
            />
            <CampoValor
              id={id('impostoSeletivo.impostoInformado')}
              rotulo="Imposto Seletivo destacado na nota"
              obrigatorio={false}
              valor={it.impostoSeletivo.impostoInformado ?? ''}
              aoMudar={(v) => mudarIS({ impostoInformado: v || null })}
            />
          </div>
          <div className="linha-acoes">
            <Botao
              variante={antes2027 ? 'secundario' : 'discreto'}
              tamanho="pequeno"
              onClick={() => {
                mudar((x) => sem(x, 'impostoSeletivo', 'aliquotasIS'));
                ctx.pedirFoco({ notaId: n, campo: 'baseCalculo', item: i });
              }}
            >
              Tirar o Imposto Seletivo deste item
            </Botao>
          </div>
        </fieldset>
      ) : null}

      {erros.filter((e) => e.campo === 'item').map((e, k) => (
        <p key={k} className="campo-erro reg-erro-item">
          {textoErro(e)}
        </p>
      ))}
    </div>
  );
}
