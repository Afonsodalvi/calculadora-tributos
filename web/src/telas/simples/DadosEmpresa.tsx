// Company data of each month (competência): the RBT12 window of that month (it moves in 2027),
// the payroll when an activity depends on the Fator "r" (shown live), and the sublimit question
// when the RBT12 passes R$ 3,6 milhões. When this screen's invoices cover the 12 months of the
// window, it suggests the RBT12 with its origin ("Usar este valor").
import { anunciar } from '../../lib/anunciar';
import { janelaRbt12 } from '../../lib/datas';
import { brl, capital, mesCurto, mesLongo, pctBR, plural } from '../../lib/formato';
import { acimaDoSublimite, dadosMesVazio, fatorR } from '../../lib/regras/simples';
import type { DadosMesEmpresa } from '../../lib/tipos';
import { Botao, CampoValor, Termo } from '../../ui';
import { idFolha, idRbt12, idSublimite, type Rbt12Sugerido } from './regras';

export const idTituloEmpresa = (mes: string): string => `empresa-${mes}-titulo`;

export interface MesEmpresaInfo {
  mes: string;
  notas: number;
  receita: string;
  precisaFolha: boolean;
  sugestao: Rbt12Sugerido | null;
}

export interface DadosEmpresaProps {
  meses: MesEmpresaInfo[];
  empresa: Record<string, DadosMesEmpresa>;
  aoMudar: (mes: string, mudar: (d: DadosMesEmpresa) => DadosMesEmpresa) => void;
  focar: (id: string) => void;
}

function LinhaFatorR({ dados }: { dados: DadosMesEmpresa }) {
  const r = fatorR(dados.folha12, dados.rbt12);
  return (
    <p className="fator-r">
      <Termo id="fator-r" />{' '}
      {r ? (
        <>
          = <strong className="numero">{pctBR(r.percentual, 2)}</strong>: {r.anexo === 'III' ? '28% ou mais, os serviços vão para o Anexo III (mais barato).' : 'abaixo de 28%, os serviços vão para o Anexo V.'}
        </>
      ) : (
        '= folha ÷ faturamento. Com 28% ou mais, os serviços do Fator "r" vão para o Anexo III (mais barato); abaixo disso, para o Anexo V.'
      )}
    </p>
  );
}

function MesEmpresa({ info, dados, aoMudar, focar }: { info: MesEmpresaInfo; dados: DadosMesEmpresa; aoMudar: DadosEmpresaProps['aoMudar']; focar: (id: string) => void }) {
  const { mes, sugestao } = info;
  const { inicio, fim } = janelaRbt12(mes);
  const periodo = `${mesCurto(inicio)} a ${mesCurto(fim)}`;
  const reforma = mes >= '2027-01';
  const idTitulo = idTituloEmpresa(mes);
  const mudar = (campo: 'rbt12' | 'folha12') => (v: string) => aoMudar(mes, (d) => ({ ...d, [campo]: v }));
  return (
    <section className="mes-empresa" aria-label={`Dados da empresa de ${mesLongo(mes)}`}>
      <div className="mes-empresa-cabeca">
        <h3 id={idTitulo} tabIndex={-1}>
          {capital(mesLongo(mes))}
        </h3>
        <p className="dica">
          {plural(info.notas, 'nota', 'notas')} no cálculo · {brl(info.receita)}
        </p>
      </div>
      <CampoValor
        id={idRbt12(mes)}
        rotulo={`Faturamento de ${periodo} (RBT12)`}
        dica={reforma ? 'A partir de 2027 o RBT12 são os 12 meses antes do mês anterior. Está no extrato do PGDAS-D ou com o seu contador.' : 'Soma da receita bruta dos 12 meses antes deste mês. Está no extrato do PGDAS-D ou com o seu contador.'}
        valor={dados.rbt12}
        placeholder="0,00"
        mensagemInvalido="Digite um valor como 250.000,00"
        aoMudar={mudar('rbt12')}
      />
      {sugestao && sugestao.valor !== dados.rbt12 ? (
        <div className="rbt12-sugerido">
          <p>
            Pelas notas desta tela: <strong className="numero">{brl(sugestao.valor)}</strong> ({sugestao.origem}).
          </p>
          <Botao
            variante="secundario"
            tamanho="pequeno"
            aria-label={`Usar ${brl(sugestao.valor)} como RBT12 de ${mesLongo(mes)}`}
            onClick={() => {
              aoMudar(mes, (d) => ({ ...d, rbt12: sugestao.valor }));
              anunciar(`RBT12 de ${mesLongo(mes)}: ${brl(sugestao.valor)}.`);
              focar(idRbt12(mes));
            }}
          >
            Usar este valor
          </Botao>
        </div>
      ) : sugestao ? (
        <p className="dica rbt12-confere">Confere com a {sugestao.origem}.</p>
      ) : null}
      {info.precisaFolha ? (
        <div className="folha-fator-r">
          <CampoValor
            id={idFolha(mes)}
            rotulo={`Folha de salários de ${periodo}`}
            dica="Salários, pró-labore, INSS patronal e FGTS do período. Está no resumo da folha de pagamento ou com o seu contador."
            valor={dados.folha12 ?? ''}
            placeholder="0,00"
            mensagemInvalido="Digite um valor como 80.000,00"
            aoMudar={mudar('folha12')}
          />
          <LinhaFatorR dados={dados} />
        </div>
      ) : null}
      {acimaDoSublimite(dados.rbt12) ? (
        <fieldset className="sublimite">
          <legend className="campo-rotulo">A receita deste ano já passou de R$ 3,6 milhões?</legend>
          <p className="dica">
            Acima do <Termo id="sublimite" />, o ICMS, o ISS e o IBS saem do DAS e são pagos à parte.
          </p>
          <label className="opcao">
            <input type="radio" name={`sublimite-${mes}`} id={idSublimite(mes)} checked={dados.sublimiteExcedido === true} onChange={() => aoMudar(mes, (d) => ({ ...d, sublimiteExcedido: true }))} />
            <span>Sim: ICMS, ISS e IBS ficam fora do DAS</span>
          </label>
          <label className="opcao">
            <input type="radio" name={`sublimite-${mes}`} checked={dados.sublimiteExcedido === false} onChange={() => aoMudar(mes, (d) => ({ ...d, sublimiteExcedido: false }))} />
            <span>Não: continuam no DAS pela fórmula da 5ª faixa</span>
          </label>
        </fieldset>
      ) : null}
    </section>
  );
}

export function DadosEmpresa({ meses, empresa, aoMudar, focar }: DadosEmpresaProps) {
  return (
    <div className="dados-empresa">
      <p className="dados-empresa-intro">
        A alíquota do Simples depende do quanto a empresa faturou nos 12 meses anteriores, o <Termo id="rbt12" />. Esse número está no extrato do <Termo id="pgdas-d" /> do mês ou com o seu
        contador. Cada mês tem o seu.
      </p>
      <div className="meses-empresa">
        {meses.map((m) => (
          <MesEmpresa key={m.mes} info={m} dados={empresa[m.mes] ?? dadosMesVazio()} aoMudar={aoMudar} focar={focar} />
        ))}
      </div>
    </div>
  );
}
