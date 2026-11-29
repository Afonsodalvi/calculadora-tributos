// Parts of "Confira antes de calcular" around the table: what must be fixed (counted, each item
// takes the person to its field), one município for every invoice without one, and the rates the
// official calculator needs from 2027.
import { forwardRef, useState } from 'react';
import { plural } from '../../lib/formato';
import { Aviso, Botao, CampoValor, Termo } from '../../ui';
import { CampoMunicipio } from './campos';
import { idCampo, useRegular } from './contexto';
import type { AliquotasInformadas, Pendencia } from './estado';

const VISIVEIS = 8;

export const ResumoPendencias = forwardRef<HTMLSpanElement, { pendencias: Pendencia[] }>(function ResumoPendencias({ pendencias }, ref) {
  const ctx = useRegular();
  const [todas, setTodas] = useState(false);
  if (!pendencias.length) return null;
  const lista = todas ? pendencias : pendencias.slice(0, VISIVEIS);
  return (
    <Aviso
      tipo="alerta"
      className="reg-pendencias"
      titulo={
        <span ref={ref} tabIndex={-1} id="reg-pendencias-titulo">
          {plural(pendencias.length, 'coisa para resolver', 'coisas para resolver')} antes de calcular
        </span>
      }
      acoes={
        pendencias.length > VISIVEIS ? (
          <Botao variante="discreto" tamanho="pequeno" onClick={() => setTodas((t) => !t)} aria-expanded={todas}>
            {todas ? 'Mostrar menos' : `Mostrar as ${pendencias.length}`}
          </Botao>
        ) : null
      }
    >
      <ul className="reg-lista-pendencias">
        {lista.map((p) => (
          <li key={p.id}>
            <button type="button" className="reg-link" onClick={() => ctx.pedirFoco({ notaId: p.notaId, campo: p.campo === 'aliquotas' ? 'aliquotas' : p.campo, item: p.item })}>
              {p.mensagem}
            </button>
          </li>
        ))}
      </ul>
    </Aviso>
  );
});

/** One choice for every included invoice without a município (common with NF-e from some systems). */
export function AplicarMunicipio({ semMunicipio, aoAplicar }: { semMunicipio: number; aoAplicar: (codigo: number) => void }) {
  const [codigo, setCodigo] = useState<number | null>(null);
  if (semMunicipio < 2) return null;
  return (
    <div className="reg-aplicar-municipio">
      <CampoMunicipio
        id="reg-municipio-em-lote"
        rotulo={`Município do IBS para as ${semMunicipio} notas sem município`}
        valor={codigo}
        aoMudar={setCodigo}
        dica="Use quando todas foram para o mesmo lugar. Depois dá para mudar nota por nota."
      />
      <Botao variante="secundario" disabled={!codigo} onClick={() => codigo && aoAplicar(codigo)}>
        Usar em todas
      </Botao>
    </div>
  );
}

/** CBS, IBS estadual and IBS municipal for operations from 2027 (the official table has none yet). */
export function FormularioAliquotas({ aliquotas, aoMudar, mostrarFaltas }: { aliquotas: AliquotasInformadas; aoMudar: (a: AliquotasInformadas) => void; mostrarFaltas: boolean }) {
  const campo = (k: keyof AliquotasInformadas) => (v: string) => aoMudar({ ...aliquotas, [k]: v });
  const falta = (k: keyof AliquotasInformadas) => (mostrarFaltas && !aliquotas[k] ? 'Informe esta alíquota.' : undefined);
  return (
    <fieldset className="reg-aliquotas" id={idCampo(null, 'aliquotas')} tabIndex={-1}>
      <legend>Alíquotas das notas de 2027 em diante</legend>
      <p className="dica">
        A partir de 2027 a calculadora oficial exige as alíquotas vigentes: o Senado fixa a de referência e cada estado e município fixa a sua. Na documentação da Receita o exemplo de 2027 usa CBS de 8,8%, IBS estadual
        de 0,05% e IBS municipal de 0,05%. Confirme os valores que valem para a sua empresa.
      </p>
      <div className="reg-aliquotas-grade">
        <CampoValor
          id={idCampo(null, 'aliquota-cbs')}
          rotulo={
            <>
              <Termo id="cbs" /> (%)
            </>
          }
          tipo="percentual"
          casas={4}
          max="100"
          placeholder="8,8"
          valor={aliquotas.cbs}
          aoMudar={campo('cbs')}
          erro={falta('cbs')}
        />
        <CampoValor
          id={idCampo(null, 'aliquota-ibsEstadual')}
          rotulo={
            <>
              <Termo id="ibs" /> estadual (%)
            </>
          }
          tipo="percentual"
          casas={4}
          max="100"
          placeholder="0,05"
          valor={aliquotas.ibsEstadual}
          aoMudar={campo('ibsEstadual')}
          erro={falta('ibsEstadual')}
        />
        <CampoValor
          id={idCampo(null, 'aliquota-ibsMunicipal')}
          rotulo={
            <>
              <Termo id="ibs" /> municipal (%)
            </>
          }
          tipo="percentual"
          casas={4}
          max="100"
          placeholder="0,05"
          valor={aliquotas.ibsMunicipal}
          aoMudar={campo('ibsMunicipal')}
          erro={falta('ibsMunicipal')}
        />
      </div>
      <p className="dica">
        O <Termo id="is">Imposto Seletivo</Termo> tem alíquota por item: ela aparece na conferência, em cada item que traz o grupo do IS.
      </p>
    </fieldset>
  );
}

/** "Em 2026…" explanation of the test rates. */
export function Aviso2026() {
  return (
    <Aviso tipo="info" titulo="2026 é o ano de teste da CBS e do IBS">
      Em 2026 as alíquotas vêm da tabela oficial: CBS de 0,9% e IBS de 0,1%. O valor sai destacado na nota, mas é compensado com o PIS e a Cofins: quem cumpre as obrigações acessórias não paga esse valor a mais.
    </Aviso>
  );
}
