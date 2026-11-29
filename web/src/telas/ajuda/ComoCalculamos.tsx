// "Como calculamos", in plain words. Every rule and number here was checked against the code:
// src/simples/das.js (alíquota efetiva, repartição, Fator "r", teto do ISS, sublimite, arredondamento),
// data/anexos.json (faixas and shares), src/simples/vencimento.js, src/regime-regular/** (base, rates,
// reductions, IS, rounding) and src/danfse/** (DANFSe generator). Examples are invented numbers.
import type { ReactNode } from 'react';
import { hrefDe } from '../../lib/rota';
import { Termo } from '../../ui';
import { idSecao, type SecaoAjuda } from '../../lib/ajuda';

function Titulo({ secao, children, nivel = 3 }: { secao: SecaoAjuda; children: string; nivel?: 2 | 3 }) {
  const H = `h${nivel}` as 'h3';
  return (
    <H id={`${idSecao(secao)}-titulo`} tabIndex={-1}>
      {children}
    </H>
  );
}

function Formula({ children }: { children: ReactNode }) {
  return <p className="ajuda-formula">{children}</p>;
}

export function ComoCalculamos() {
  return (
    <section id={idSecao('como-calculamos')} className="ajuda-secao pilha-larga" aria-labelledby={`${idSecao('como-calculamos')}-titulo`}>
      <div className="pilha">
        <Titulo secao="como-calculamos" nivel={2}>
          Como calculamos
        </Titulo>
        <p>
          As contas usam valores exatos, sem os arredondamentos escondidos de uma calculadora comum, e só arredondam onde a regra manda. Os números dos
          exemplos são inventados.
        </p>
      </div>

      <section id={idSecao('das-do-simples')} className="pilha" aria-labelledby={`${idSecao('das-do-simples')}-titulo`}>
        <Titulo secao="das-do-simples">Simples Nacional: o DAS do mês</Titulo>
        <h4>1. A receita do mês</h4>
        <p>
          Somamos as notas de cada mês de <Termo id="competencia">competência</Termo>. Na NFS-e conta o valor do serviço menos o desconto incondicionado; na
          NF-e e na NFC-e, item a item, o valor do produto mais frete, seguro e outras despesas, menos o desconto. O IPI e o ICMS-ST ficam de fora. Notas
          repetidas contam uma vez só; notas canceladas, substituídas ou emitidas por outro CNPJ ficam fora do cálculo.
        </p>
        <h4>2. O RBT12, o anexo e a faixa</h4>
        <p>
          O <Termo id="rbt12" /> é o faturamento dos 12 meses anteriores ao mês calculado. A partir de 2027 são os 12 meses antes do mês anterior (para
          março de 2027: de fevereiro de 2026 a janeiro de 2027). O tipo de atividade de cada nota decide o <Termo id="anexo">anexo</Termo> (I comércio, II
          indústria, III, IV e V serviços), e o RBT12 decide a <Termo id="faixa">faixa</Termo>:
        </p>
        <div className="ajuda-tabela-rolagem" tabIndex={0} role="region" aria-label="Faixas do Simples Nacional">
          <table className="ajuda-tabela">
            <caption className="sr-only">Faixas do Simples Nacional pelo RBT12</caption>
            <thead>
              <tr>
                <th scope="col">Faixa</th>
                <th scope="col">1ª</th>
                <th scope="col">2ª</th>
                <th scope="col">3ª</th>
                <th scope="col">4ª</th>
                <th scope="col">5ª</th>
                <th scope="col">6ª</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">RBT12 até</th>
                <td className="numero">R$ 180 mil</td>
                <td className="numero">R$ 360 mil</td>
                <td className="numero">R$ 720 mil</td>
                <td className="numero">R$ 1,8 milhão</td>
                <td className="numero">R$ 3,6 milhões</td>
                <td className="numero">R$ 4,8 milhões</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h4>3. A alíquota efetiva</h4>
        <p>Cada faixa tem uma alíquota nominal e uma parcela a deduzir. O que vale de verdade é a alíquota efetiva:</p>
        <Formula>alíquota efetiva = (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12</Formula>
        <p>
          <strong>Exemplo.</strong> Serviço do Anexo III, RBT12 de R$ 600.000,00 e receita do mês de R$ 50.000,00. É a 3ª faixa (alíquota nominal de 13,5%,
          parcela a deduzir de R$ 17.640,00): (600.000 × 13,5% − 17.640) ÷ 600.000 = <strong>10,56%</strong>. O DAS fica em 50.000 × 10,56% ={' '}
          <strong>R$ 5.280,00</strong>. No primeiro mês de atividade, com RBT12 zero, a conta usa R$ 1,00 no lugar do RBT12, o que dá a alíquota da 1ª
          faixa.
        </p>
        <h4>4. A repartição entre os tributos</h4>
        <p>
          O DAS é um pagamento só, mas a lei diz quanto dele cabe a cada tributo: o percentual de cada um é a alíquota efetiva vezes a participação dele na
          faixa. Se a soma não fechar por causa de centésimos, a diferença vai para o tributo de maior participação. No exemplo:
        </p>
        <div className="ajuda-tabela-rolagem" tabIndex={0} role="region" aria-label="Repartição do exemplo">
          <table className="ajuda-tabela">
            <caption className="sr-only">Repartição do DAS do exemplo entre os tributos</caption>
            <thead>
              <tr>
                <th scope="col">Tributo</th>
                <th scope="col" className="numero-col">
                  Participação
                </th>
                <th scope="col" className="numero-col">
                  Valor
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                ['IRPJ', '4,00%', 'R$ 211,20'],
                ['CSLL', '3,50%', 'R$ 184,80'],
                ['Cofins', '13,64%', 'R$ 720,19'],
                ['PIS', '2,96%', 'R$ 156,29'],
                ['CPP (INSS patronal)', '43,40%', 'R$ 2.291,52'],
                ['ISS', '32,50%', 'R$ 1.716,00'],
              ].map(([t, p, v]) => (
                <tr key={t}>
                  <th scope="row">{t}</th>
                  <td className="numero-col">{p}</td>
                  <td className="numero-col">{v}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">DAS</th>
                <td className="numero-col">100%</td>
                <td className="numero-col">R$ 5.280,00</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <section id={idSecao('fator-r')} className="pilha" aria-labelledby={`${idSecao('fator-r')}-titulo`}>
          <h4 id={`${idSecao('fator-r')}-titulo`} tabIndex={-1}>
            5. O Fator "r" (Anexo III ou V)
          </h4>
          <p>Em serviços como consultoria, engenharia, programação e medicina, o anexo depende da folha de pagamento:</p>
          <Formula>r = folha dos 12 meses (salários, pró-labore, INSS patronal e FGTS) ÷ RBT12</Formula>
          <p>
            Com r de 28% ou mais, a empresa paga pelo Anexo III; abaixo disso, pelo Anexo V, que é mais caro. Sem folha, r vale 1%. Sem faturamento e com
            folha, r vale 28%. <strong>Exemplo:</strong> no caso acima, uma folha de R$ 180.000,00 dá r = 30% e o DAS continua R$ 5.280,00. Com folha de R$
            120.000,00, r = 20%: Anexo V, 3ª faixa (19,5%, parcela a deduzir de R$ 9.900,00), alíquota efetiva de 17,85% e DAS de R$ 8.925,00.
          </p>
        </section>

        <section id={idSecao('teto-do-iss')} className="pilha" aria-labelledby={`${idSecao('teto-do-iss')}-titulo`}>
          <h4 id={`${idSecao('teto-do-iss')}-titulo`} tabIndex={-1}>
            6. O teto do ISS
          </h4>
          <p>
            Na 5ª faixa dos Anexos III e IV, a parte do ISS não passa de 5% da receita. O que passar vai para os tributos federais (e, a partir de 2027, também
            para o IBS), pelos percentuais da tabela do anexo. <strong>Exemplo:</strong> Anexo III com RBT12 de R$ 2.400.000,00 tem alíquota efetiva de
            15,765%. O ISS seria 15,765% × 33,5% = 5,28%, então fica em 5%, e os 10,765% restantes vão para CPP, Cofins, IRPJ, CSLL e PIS. De 2029 a 2032 o
            teto cai para 4,5%, 4%, 3,5% e 3%. Quando o ISS não é pago no DAS (retido, por exemplo), não há teto a aplicar.
          </p>
        </section>

        <section id={idSecao('sublimite')} className="pilha" aria-labelledby={`${idSecao('sublimite')}-titulo`}>
          <h4 id={`${idSecao('sublimite')}-titulo`} tabIndex={-1}>
            7. O sublimite de R$ 3,6 milhões
          </h4>
          <p>
            Com RBT12 acima de R$ 3,6 milhões, os tributos federais seguem a 6ª faixa. O ICMS, o ISS e, a partir de 2027, o IBS continuam no DAS pela conta
            da 5ª faixa enquanto o faturamento do ano não passar do <Termo id="sublimite">sublimite</Termo>; se passar, saem do DAS e são pagos à parte. A
            tela pergunta qual é o caso. Acima de R$ 4,8 milhões a empresa fica sujeita à exclusão do Simples.
          </p>
        </section>

        <h4>8. O que sai do DAS</h4>
        <ul className="ajuda-lista">
          <li>ISS retido pelo cliente: sai só a parte do ISS (no exemplo, R$ 5.280,00 − R$ 1.716,00 = R$ 3.564,00).</li>
          <li>ICMS já pago por substituição tributária (CFOP terminado em 404 ou 405): sai a parte do ICMS.</li>
          <li>Exportação: saem PIS, Cofins, ICMS, IPI e ISS (e, a partir de 2027, CBS e IBS).</li>
          <li>Atividades sem ISS ou sem ICMS no Simples, como locação de bens móveis.</li>
        </ul>
        <p className="dica">O PIS e a Cofins monofásicos (remédios, autopeças, bebidas, combustíveis) não são tirados automaticamente.</p>
        <h4>9. Arredondamento e vencimento</h4>
        <p>
          Cada tributo é arredondado para centavos (meio centavo para cima) e o DAS é a soma deles, por isso pode diferir um centavo da conta direta. O DAS
          vence no dia 20 do mês seguinte; se não houver expediente bancário nesse dia, vence no próximo dia útil (Resolução CGSN 140, art. 40). Feriados
          estaduais e municipais não entram nessa conta.
        </p>
      </section>

      <section id={idSecao('cbs-ibs')} className="pilha" aria-labelledby={`${idSecao('cbs-ibs')}-titulo`}>
        <Titulo secao="cbs-ibs">CBS e IBS em 2026 e a partir de 2027</Titulo>
        <p>
          A <Termo id="cbs" /> substitui o PIS e a Cofins, e o <Termo id="ibs" /> vai substituir o ICMS e o ISS.{' '}
          <strong>2026 é o ano de teste:</strong> CBS de 0,9% e IBS de 0,1% (estadual; o municipal é 0%). Os valores aparecem na nota e são compensados com
          o PIS e a Cofins, então não aumentam o que a empresa paga. No Simples, o DAS de 2026 não muda.
        </p>
        <h4>No Simples, a partir de 2027</h4>
        <p>
          A conta do DAS é a mesma, com as tabelas novas (LC 214/2025, na redação da LC 227/2026). A CBS ocupa o lugar do PIS e da Cofins, e o IBS cresce à
          medida que o ISS e o ICMS diminuem. No Anexo III, 3ª faixa:
        </p>
        <div className="ajuda-tabela-rolagem" tabIndex={0} role="region" aria-label="Transição no Anexo III">
          <table className="ajuda-tabela">
            <caption className="sr-only">Participação da CBS, do IBS e do ISS no Anexo III, 3ª faixa, por período</caption>
            <thead>
              <tr>
                <th scope="col">Período</th>
                <th scope="col" className="numero-col">
                  PIS + Cofins ou CBS
                </th>
                <th scope="col" className="numero-col">
                  IBS
                </th>
                <th scope="col" className="numero-col">
                  ISS
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Até 2026', '16,60%', '—', '32,50%'],
                ['2027 e 2028', '16,41%', '0,19%', '32,50%'],
                ['2029', '16,60%', '3,25%', '29,25%'],
                ['2030', '16,60%', '6,50%', '26,00%'],
                ['2031', '16,60%', '9,75%', '22,75%'],
                ['2032', '16,60%', '13,00%', '19,50%'],
                ['2033 em diante', '16,60%', '32,50%', '—'],
              ].map(([p, c, i, s]) => (
                <tr key={p}>
                  <th scope="row">{p}</th>
                  <td className="numero-col">{c}</td>
                  <td className="numero-col">{i}</td>
                  <td className="numero-col">{s}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          A CBS e o IBS de cada nota vêm da calculadora oficial do Simples. Para cada anexo, a alíquota da nota é a alíquota efetiva vezes a participação do
          tributo:
        </p>
        <Formula>alíquota da CBS na nota = alíquota efetiva × participação da CBS (o mesmo para o IBS)</Formula>
        <p>
          O valor é a base da nota vezes essa alíquota, arredondado para centavos. Na NFS-e a alíquota é arredondada para 2 casas decimais, como manda a base
          oficial. Para um mês de 2026, a tela do Simples pode simular o mesmo mês com as regras e as tabelas de 2027, para você ver o efeito antes.
        </p>
        <h4>No regime regular, a partir de 2027</h4>
        <p>
          A tabela oficial ainda não traz as alíquotas de 2027: elas serão fixadas por resolução do Senado e por lei de cada estado e município. Até lá, você
          informa a CBS, o IBS estadual e o IBS municipal, e o resultado vem marcado como simulado, como na calculadora da Receita.
        </p>
      </section>

      <section id={idSecao('regime-regular')} className="pilha" aria-labelledby={`${idSecao('regime-regular')}-titulo`}>
        <Titulo secao="regime-regular">Regime regular: CBS, IBS e Imposto Seletivo</Titulo>
        <p>Para Lucro Presumido e Lucro Real, cada item de cada nota passa pela calculadora oficial do regime regular.</p>
        <ul className="ajuda-lista">
          <li>
            <strong>
              <Termo id="base-de-calculo">Base de cálculo</Termo>.
            </strong>{' '}
            Na NF-e e na NFC-e: produto + frete + seguro + outras despesas − desconto; até 2032 saem o ICMS e o ISS, e em 2026 também o PIS e a Cofins. O IPI
            não entra. Na NFS-e: valor do serviço − desconto incondicionado − ISS (até 2032) − PIS e Cofins (só em 2026).
          </li>
          <li>
            <strong>Alíquotas.</strong> Em 2026, CBS de 0,9%, IBS estadual de 0,1% e IBS municipal de 0%. A partir de 2027, as que você informar.
          </li>
          <li>
            <strong>Reduções pela classificação.</strong> Algumas classificações (<Termo id="cclasstrib" />) têm redução: alíquota efetiva = alíquota × (1 −
            redução). Serviços de educação (200028, redução de 60%) pagam 0,36% de CBS e 0,04% de IBS em 2026. Sem classificação na nota, usamos 000001
            (tributação integral) e avisamos.
          </li>
          <li>
            <strong>
              <Termo id="is">Imposto Seletivo</Termo>.
            </strong>{' '}
            É calculado primeiro e entra na base da CBS e do IBS: base da CBS e do IBS = base informada − IS informado + IS calculado.
          </li>
          <li>
            <strong>Município do IBS.</strong> O IBS é devido no local da operação: na NF-e, o município do fato gerador (ou de entrega, ou do destinatário);
            na NFS-e, o local de incidência informado na nota (ou o município do tomador). O município escolhido aparece na tela para você conferir.
          </li>
          <li>
            <strong>Arredondamento.</strong> Valor = base × alíquota efetiva, arredondado para centavos com empate para o par (0,125 vira 0,12; 0,135 vira
            0,14), como nas calculadoras da Receita.
          </li>
          <li>
            <strong>Total do mês.</strong> O mês é o da data do <Termo id="fato-gerador">fato gerador</Termo> (emissão, na NF-e; competência, na NFS-e).
            Somamos CBS, IBS estadual, IBS municipal e IS de cada nota. Se alguma nota não pôde ser calculada, o mês mostra "Total incompleto". Notas
            anteriores a 2026 não são calculadas.
          </li>
        </ul>
        <p>
          <strong>Exemplo (2026).</strong> Produto R$ 1.000,00 + frete R$ 50,00 − desconto R$ 30,00 − ICMS R$ 180,00 − PIS R$ 16,50 − Cofins R$ 76,00 = base
          de R$ 747,50. CBS = 747,50 × 0,9% = R$ 6,73; IBS estadual = 747,50 × 0,1% = R$ 0,75; IBS municipal = R$ 0,00.
        </p>
      </section>

      <section id={idSecao('gerador-danfse')} className="pilha" aria-labelledby={`${idSecao('gerador-danfse')}-titulo`}>
        <Titulo secao="gerador-danfse">Gerador de DANFSe</Titulo>
        <p>
          Transforma o XML de uma NFS-e do padrão nacional no <Termo id="danfse" /> em PDF, o documento para imprimir definido pela Nota Técnica 008 da NFS-e.
          É um porte do gerador oficial da Receita Federal (calculadora-rtc-gerador-danfse). O XML é lido, o PDF é devolvido, e nada fica guardado.
        </p>
        <ul className="ajuda-lista">
          <li>
            <strong>Fiel:</strong> o PDF sai idêntico, byte a byte, ao do gerador oficial, inclusive com as falhas conhecidas dele.
          </li>
          <li>
            <strong>Corrigido:</strong> o mesmo leiaute, com as falhas corrigidas pela Nota Técnica: nomes de municípios com apóstrofo (Santa Bárbara
            d'Oeste), o "Ambiente Gerador", o benefício municipal, endereços no exterior e quebras de linha na descrição.
          </li>
          <li>
            <strong>Situação:</strong> normal, substituída ou cancelada. As duas últimas recebem a marca d'água "SUBSTITUÍDA" ou "CANCELADA". O canhoto pode
            sair ou não.
          </li>
        </ul>
        <p>
          <a href={hrefDe('danfse')}>Abrir o gerador de DANFSe</a>
        </p>
      </section>

      {/* the same list as "Limites conhecidos" in the README */}
      <section id={idSecao('limites')} className="pilha" aria-labelledby={`${idSecao('limites')}-titulo`}>
        <Titulo secao="limites">O que a calculadora não faz</Titulo>
        <ul className="ajuda-lista">
          <li>O MEI não é calculado: ele paga um valor fixo por mês.</li>
          <li>Cada nota tem uma atividade só. Uma NF-e com vendas de tipos diferentes recebe um aviso.</li>
          <li>
            Início de atividade: informe o RBT12 já proporcional (média do mês × 12). O Fator "r" de 28% dos 2 primeiros meses de atividade (a partir
            de 2027) não é aplicado sozinho.
          </li>
          <li>
            O PIS e a Cofins monofásicos (remédios, autopeças, bebidas, combustíveis) não saem do DAS sozinhos. O ICMS-ST só é reconhecido pelo CFOP (final
            404 ou 405).
          </li>
          <li>Empresas que exportam: o mesmo RBT12 vale para as vendas no Brasil e para o exterior.</li>
          <li>Empresa do Simples que escolheu pagar a CBS e o IBS por fora do DAS (regime regular): o DAS calculado ainda inclui a CBS e o IBS.</li>
          <li>Compras do governo e Imposto Seletivo nas notas do Simples só são calculados pela API, não pela tela.</li>
          <li>
            Regime regular de 2027 em diante: as alíquotas são as que você informa, as mesmas para todas as notas do cálculo, e o resultado é simulado.
            Notas de estados ou municípios com alíquotas diferentes precisam de cálculos separados.
          </li>
          <li>Vencimento do DAS: feriados estaduais e municipais e prorrogações decididas pelo Comitê Gestor não entram na data.</li>
        </ul>
        <p>Os valores daqui são estimativas para conferência. A apuração oficial é feita no PGDAS-D e nos sistemas da Receita Federal.</p>
      </section>
    </section>
  );
}
