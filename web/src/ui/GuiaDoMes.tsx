// The month's result as a payment-guide facsimile: competência and due date in ruled boxes, the
// amount to pay in large tabular figures, and the division by tribute as one stacked strip with
// its legend (the legend is a table with every value, so nothing depends on color alone).
// It is an ESTIMATE: the footer says so, and nothing imitates the official DAS layout or logos.
//   <GuiaDoMes titulo="DAS do Simples Nacional" competencia="2027-02" vencimento={vencimentoDas('2027-02')}
//     valor={das.total} caixas={[{ rotulo: 'Receita do mês', valor: brl(das.receita), numerico: true }]}
//     divisao={Object.entries(das.porTributo).map(([t, v]) => ({ chave: t, rotulo: TRIBUTOS[t], valor: v }))} />
// Colors follow the tribute (CORES_TRIBUTO), never its rank: IRPJ is always the same blue.
import { useId, useState, type ReactNode } from 'react';
import { paraNumero } from '../lib/decimal';
import { brl, dataBR, mesLongo, mesNumerico, pctBR } from '../lib/formato';
import './GuiaDoMes.css';

/** Fixed slot (1–8 of the validated palette, tokens --serie-N) per tribute. */
export const CORES_TRIBUTO: Record<string, number> = {
  IRPJ: 1,
  CSLL: 2,
  COFINS: 3,
  PIS: 4,
  CPP: 5,
  ICMS: 6,
  IPI: 7,
  ISS: 8,
  // Reforma: CBS takes the place of PIS/Cofins, IBS of ICMS/ISS (never in the same strip as them)
  CBS: 3,
  IBS: 4,
  IBSUF: 4,
  IBSMun: 5,
  IS: 7,
};
/** Strip order (entity order, so months compare at a glance). */
const ORDEM = ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CBS', 'IBS', 'IBSUF', 'IBSMun', 'CPP', 'ICMS', 'IPI', 'ISS', 'IS'];

export interface ParcelaGuia {
  chave: string;
  rotulo: string;
  /** decimal text */
  valor: string;
  /** palette slot 1–8 (default: CORES_TRIBUTO[chave]) */
  cor?: number;
}

export interface CaixaGuia {
  rotulo: ReactNode;
  valor: ReactNode;
  numerico?: boolean;
  dica?: ReactNode;
}

export interface GuiaDoMesProps {
  /** what is being paid ("DAS do Simples Nacional", "CBS, IBS e Imposto Seletivo") */
  titulo: ReactNode;
  competencia: string;
  vencimento?: { data: string; ajustado?: boolean; original?: string } | null;
  /** label of the amount ("Valor a pagar") */
  rotuloValor?: ReactNode;
  /** decimal text, or null while it cannot be computed */
  valor: string | null;
  caixas?: CaixaGuia[];
  divisao?: ParcelaGuia[];
  rotuloDivisao?: ReactNode;
  /** small stamp next to the title ("Simulação com as regras de 2027") */
  selo?: ReactNode;
  /** message under the amount (e.g. <Aviso tipo="alerta">Total incompleto…</Aviso>) */
  aviso?: ReactNode;
  /** badge when the inputs changed after calculating (<Desatualizado/>) */
  desatualizado?: ReactNode;
  observacao?: ReactNode;
  acoes?: ReactNode;
  /** heading level of the title (default 3) */
  nivel?: 2 | 3 | 4;
  /** play the single reveal animation when it appears */
  revelar?: boolean;
  id?: string;
}

export function GuiaDoMes({
  titulo,
  competencia,
  vencimento,
  rotuloValor = 'Valor a pagar',
  valor,
  caixas = [],
  divisao = [],
  rotuloDivisao = 'Divisão por tributo',
  selo,
  aviso,
  desatualizado,
  observacao = 'Estimativa para conferência. A guia oficial é emitida nos sistemas da Receita (PGDAS-D).',
  acoes,
  nivel = 3,
  revelar = false,
  id,
}: GuiaDoMesProps) {
  const idTitulo = useId();
  const [destaque, setDestaque] = useState<string | null>(null);
  const Titulo = `h${nivel}` as 'h3';
  const parcelas = divisao
    .filter((p) => paraNumero(p.valor) > 0)
    .sort((a, b) => (ORDEM.indexOf(a.chave) + 1 || 99) - (ORDEM.indexOf(b.chave) + 1 || 99));
  const soma = parcelas.reduce((s, p) => s + paraNumero(p.valor), 0);
  const cor = (p: ParcelaGuia) => `var(--serie-${p.cor ?? CORES_TRIBUTO[p.chave] ?? 1})`;
  const fracao = (p: ParcelaGuia) => (soma > 0 ? paraNumero(p.valor) / soma : 0);
  const emFoco = parcelas.find((p) => p.chave === destaque) ?? null;

  return (
    <section id={id} className={['guia', revelar ? 'revelar' : ''].filter(Boolean).join(' ')} aria-labelledby={idTitulo}>
      <header className="guia-cabeca">
        <div className="guia-identificacao">
          <span className="guia-sobretitulo">Guia do mês</span>
          <Titulo id={idTitulo} className="guia-titulo">
            {titulo}
            <span className="sr-only">, {mesLongo(competencia)}</span>
          </Titulo>
          {selo || desatualizado ? (
            <div className="guia-selos">
              {selo ? <span className="guia-selo">{selo}</span> : null}
              {desatualizado}
            </div>
          ) : null}
        </div>
        <dl className="guia-datas">
          <div className="guia-data">
            <dt>Competência</dt>
            <dd className="numero">{mesNumerico(competencia)}</dd>
          </div>
          {vencimento ? (
            <div className="guia-data">
              <dt>Vencimento</dt>
              <dd className="numero">{dataBR(vencimento.data)}</dd>
              {vencimento.ajustado && vencimento.original ? <dd className="guia-data-dica">dia {dataBR(vencimento.original).slice(0, 5)} não é dia útil</dd> : null}
            </div>
          ) : null}
        </dl>
      </header>

      <div className={['guia-meio', caixas.length ? '' : 'guia-meio-so-valor'].filter(Boolean).join(' ')}>
        <div className="guia-valor">
          <span className="guia-rotulo">{rotuloValor}</span>
          <span className="guia-numero numero">{valor == null ? '—' : brl(valor)}</span>
          {aviso ? <div className="guia-aviso">{aviso}</div> : null}
        </div>
        {caixas.length ? (
          <dl className="guia-lateral">
            {caixas.map((c, i) => (
              <div key={i} className={['guia-caixa', c.numerico ? 'caixa-numerica' : ''].filter(Boolean).join(' ')}>
                <dt>{c.rotulo}</dt>
                <dd>{c.valor}</dd>
                {c.dica ? <dd className="guia-caixa-dica">{c.dica}</dd> : null}
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      {parcelas.length ? (
        <figure className="guia-divisao">
          <figcaption className="guia-rotulo">{rotuloDivisao}</figcaption>
          <div className="guia-fita" aria-hidden="true" onMouseLeave={() => setDestaque(null)}>
            {parcelas.map((p) => (
              <span
                key={p.chave}
                className={['guia-segmento', destaque && destaque !== p.chave ? 'apagado' : ''].filter(Boolean).join(' ')}
                style={{ flexGrow: fracao(p), background: cor(p) }}
                onMouseEnter={() => setDestaque(p.chave)}
              />
            ))}
            {emFoco ? (
              <span className="guia-dica-fita" role="presentation">
                <strong>{emFoco.rotulo}</strong> {brl(emFoco.valor)} ({pctBR((fracao(emFoco) * 100).toFixed(4), 1, 1)})
              </span>
            ) : null}
          </div>
          <table className="guia-legenda">
            <caption className="sr-only">{rotuloDivisao}</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Tributo</th>
                <th scope="col">Valor</th>
                <th scope="col">Parte do total</th>
              </tr>
            </thead>
            <tbody>
              {parcelas.map((p) => (
                <tr key={p.chave} className={destaque === p.chave ? 'em-foco' : undefined} onMouseEnter={() => setDestaque(p.chave)} onMouseLeave={() => setDestaque(null)}>
                  <th scope="row">
                    <span className="guia-amostra" style={{ background: cor(p) }} aria-hidden="true" />
                    {p.rotulo}
                  </th>
                  <td className="numero-col">{brl(p.valor)}</td>
                  <td className="numero-col guia-parte">{pctBR((fracao(p) * 100).toFixed(4), 1, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      ) : null}

      <footer className="guia-rodape">
        <p>{observacao}</p>
        {acoes ? <div className="guia-acoes linha-acoes nao-imprimir">{acoes}</div> : null}
      </footer>
    </section>
  );
}
