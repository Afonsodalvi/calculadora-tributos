# Calculadora de tributos pelas notas fiscais

Você arrasta as notas fiscais que a empresa emitiu e a calculadora mostra quanto de imposto sai delas, mês a mês.
Ela roda no seu computador, como um programa: nada é enviado para a internet.

- **Simples Nacional**: o DAS do mês, com a divisão entre os tributos, a conta passo a passo e a data de vencimento.
  Com a Reforma Tributária, também a CBS e o IBS de cada nota.
- **Lucro Presumido ou Lucro Real (regime regular)**: a CBS, o IBS e o Imposto Seletivo de cada nota e o total do mês.
- **Gerar DANFSe**: transforma o XML de uma NFS-e no PDF do DANFSe, para imprimir ou mandar ao cliente.

As contas não foram inventadas aqui. A calculadora traz, traduzidos para JavaScript e conferidos resposta a resposta,
os três projetos que a Receita Federal publicou:

| Para quê | Projeto da Receita Federal | Versão |
|---|---|---|
| CBS, IBS e Imposto Seletivo no regime regular | [calculadora-rtc-regime-regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) | 1.7.3, base de dados V0074 |
| CBS e IBS das notas de quem é do Simples | [calculadora-rtc-simples-nacional](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional) | 1.0.2 |
| PDF do DANFSe a partir do XML da NFS-e | [calculadora-rtc-gerador-danfse](https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse) | 1.0.0 |

O DAS em si (alíquota pela faixa, divisão entre os tributos, Fator "r", sublimite) a Receita não publicou como
calculadora. Ele é calculado aqui pelas tabelas da Lei Complementar 123/2006 e pelas novas tabelas da LC 214/2025.

> **Os valores são estimativas para conferência.** A apuração oficial é feita no PGDAS-D e nos sistemas da Receita.
> Este projeto não é um produto oficial da Receita Federal nem do SERPRO, nem é endossado por eles.

**Para usar:** [como rodar](#como-rodar-no-seu-computador) · [como usar](#como-usar) ·
[como as contas são feitas](#como-as-contas-são-feitas) · [limites conhecidos](#limites-conhecidos) ·
[como atualizar](#como-atualizar)

**Para quem programa ou publica num servidor:** [API e modo servidor](#api-e-modo-servidor) ·
[validação](#validação) · [como está organizado](#como-está-organizado) · [desenvolvimento](#desenvolvimento)

---

## Como rodar no seu computador

Você só precisa instalar um programa (o Node.js) e baixar a calculadora. Leva uns 10 minutos na primeira vez.

### 1. Instale o Node.js

Baixe a versão **LTS** em [nodejs.org/pt-br/download](https://nodejs.org/pt-br/download). No Windows e no macOS,
instale como qualquer programa. Recomendamos o **Node.js 24.15 ou mais novo** (ou o 26). A calculadora abre com o
**Node.js 22.13 ou mais novo** (na linha 23, do 23.4 em diante): versões mais antigas não têm o banco de dados
embutido de que ela precisa, e ela avisa isso ao abrir. Com versões anteriores à recomendada, uma instalação feita
pelo terminal (`npm install`) mostra mensagens `npm warn EBADENGINE`: elas são das ferramentas de teste, não são erro
e não impedem a calculadora de abrir (os arquivos "Iniciar" do passo 3 nem as mostram). **No Linux**, use o método
que o nodejs.org indica (nvm ou fnm): o `apt install nodejs` de muitas distribuições traz uma versão antiga demais.

Para conferir, abra o terminal (no Windows, o "Prompt de Comando") e digite `node --version`.

### 2. Baixe a calculadora

O jeito mais simples: no GitHub, clique no botão verde **Code** e depois em **Download ZIP**. Descompacte o arquivo
numa pasta que **não** seja sincronizada com iCloud, OneDrive, Google Drive ou Dropbox. Por exemplo: no Windows,
`C:\Calculadora`; no macOS e no Linux, uma pasta dentro da sua pasta pessoal (`~/calculadora-tributos`).
Evite Documentos e Mesa (Área de Trabalho): no Windows 11 o OneDrive costuma sincronizar essas pastas, e no macOS
o iCloud também, quando "Mesa e Documentos" está ligado. Na primeira vez a calculadora cria milhares de arquivos
na pasta, e a sincronização pode deixar a instalação lenta, travar ou dar erro.

Se você usa git, pode clonar:

```bash
git clone https://github.com/Afonsodalvi/calculadora-tributos.git
```

### 3. Abra a calculadora

Dentro da pasta da calculadora há um arquivo para cada sistema. Dê dois cliques nele:

| Sistema | Arquivo | Observação |
|---|---|---|
| Windows | `Iniciar (Windows).bat` | Se o Windows perguntar se quer mesmo executar, confirme ("Mais informações" e "Executar assim mesmo"). |
| macOS | `Iniciar (macOS).command` | Na primeira vez, o macOS pode bloquear o arquivo com um aviso de que não conseguiu verificá-lo. Clique em **Concluído**, abra **Ajustes do Sistema > Privacidade e Segurança**, role até a parte **Segurança** e clique em **Abrir Mesmo Assim** ao lado do aviso sobre "Iniciar (macOS).command". Confirme de novo e, se pedir, digite a senha do Mac. Só é preciso na primeira vez. (No macOS 14 ou anterior, basta clicar com o **botão direito** no arquivo e escolher **Abrir**.) |
| Linux | `iniciar.sh` | No terminal, na pasta da calculadora: `./iniciar.sh`. |

Na primeira vez, o arquivo instala o que a calculadora precisa (alguns minutos, com internet) e prepara a interface.
Depois o navegador abre sozinho na calculadora. Das próximas vezes ela abre em poucos segundos e não precisa de
internet.

Se a instalação falhar com um erro `EPERM` ou `EBUSY`, ou se a calculadora travar ao abrir, mova a pasta para fora do
OneDrive ou do iCloud e abra de novo.

Se fechar a aba do navegador, a calculadora continua ligada: abra de novo o endereço que aparece na janela do terminal
(normalmente **http://localhost:5180**). Se fechou também a janela do terminal, dê dois cliques no arquivo "Iniciar"
outra vez.

A janela do terminal fica aberta enquanto a calculadora está ligada. **Para fechar**, feche essa janela ou aperte
`Ctrl+C` nela. No Windows, depois do `Ctrl+C` a janela pergunta "Deseja finalizar o arquivo em lotes (S/N)?": responda
S, ou simplesmente feche a janela.

### Pelo terminal

Quem prefere o terminal faz o mesmo assim, na pasta da calculadora:

```bash
npm install
npm start
```

Na primeira vez, o `npm start` prepara a interface (leva alguns segundos). Depois aparece o endereço, normalmente
**http://localhost:5180**: abra-o no navegador. Para que o navegador abra sozinho, use `ABRIR_NAVEGADOR=1 npm start`.

- **Porta ocupada.** Se outro programa já usa a porta 5180, a calculadora abre na próxima livre (5181, 5182…) e
  mostra o endereço certo. Para escolher a porta, use `PORT=5300 npm start`; nesse caso, se a porta estiver
  ocupada, ela avisa e não abre.
- **Para fechar**, aperte `Ctrl+C` no terminal. Se ela demorar, um segundo `Ctrl+C` fecha na hora.

Os exemplos com `NOME=valor npm start` são para o terminal do macOS e do Linux. No Windows, no Prompt de Comando,
defina o valor numa linha e abra a calculadora na outra: `set "PORT=5300"` e depois `npm start`. Use as aspas: sem
elas, o valor fica com um espaço no fim e o `ABRIR_NAVEGADOR=1` não funciona. No PowerShell: `$env:PORT="5300"; npm start`.
Se aparecer o erro de que "a execução de scripts foi desabilitada neste sistema", escreva `npm.cmd` no lugar de `npm`
(`npm.cmd install`, `npm.cmd start`).

### Onde ficam os seus dados

As empresas cadastradas e o trabalho de cada tela (notas lidas, faturamento, resultados) são salvos sozinhos num
arquivo, `dados.db`, numa pasta do seu usuário. Ao abrir, a calculadora mostra no terminal onde ele está
("Seus dados ficam em: …").

| Sistema | Pasta |
|---|---|
| Windows | `%APPDATA%\Calculadora de Tributos` |
| macOS | `~/Library/Application Support/Calculadora de Tributos` |
| Linux | `~/.local/share/calculadora-tributos` (ou `$XDG_DATA_HOME/calculadora-tributos`) |

Para usar outra pasta (por exemplo, um pendrive), defina `DATA_DIR`: `DATA_DIR=/caminho/da/pasta npm start`. No
Windows, no Prompt de Comando: `set "DATA_DIR=D:\Minha pasta"` e depois `npm start`. Não use uma pasta sincronizada
(iCloud, OneDrive, Dropbox, Google Drive) nem abra a mesma pasta em dois computadores ao mesmo tempo: enquanto a
calculadora está aberta, parte do que foi salvo fica no arquivo `dados.db-wal`, e a sincronização pode apagar dados ou
estragar o arquivo. No pendrive, feche a calculadora antes de retirá-lo. Para levar os dados a outro computador, use a
cópia de segurança da tela **Empresas**.
Os dados não ficam na pasta da calculadora: baixar uma versão nova não apaga nada. Mesmo assim, faça de vez em
quando uma cópia de segurança: na tela **Empresas** (link no rodapé), clique em **Exportar backup**.

---

## Como usar

O menu tem as telas Simples Nacional, Regime regular, Meses, Consultas, Gerar DANFSe e Ajuda. A tela **Empresas**
(cadastro e cópia de segurança) fica no rodapé da página, ou clicando no nome da empresa, no cabeçalho, e depois em
**Gerenciar empresas**. O trabalho é salvo sozinho (o cabeçalho mostra "Salvo às…"): pode fechar o navegador e
voltar depois (veja [como abrir de novo](#3-abra-a-calculadora)).

### Primeiro uso: a empresa

Na primeira vez a calculadora pede o **nome**, o **CNPJ** ou CPF (opcional) e o **regime** da empresa: Simples
Nacional ou Lucro Presumido/Lucro Real. Se não souber o regime, abra "Não sei qual é" no próprio formulário. Com mais
de uma empresa (um escritório de contabilidade, por exemplo), cadastre as outras clicando no nome da empresa, no
cabeçalho, em **Nova empresa** (ou na tela **Empresas**, no rodapé) e troque de empresa ali mesmo.

### Simples Nacional

1. **Suas notas fiscais.** Arraste as notas para a tela ou clique para escolher: PDF do DANFSe, XML de NFS-e, NF-e ou
   NFC-e, um arquivo ZIP ou uma pasta inteira. Para digitar em vez de enviar arquivos, abra **Prefiro digitar os
   valores**, informe o mês, o valor total do mês e o que foi vendido ou prestado, e clique em **Adicionar valor**. A
   calculadora sugere a atividade de cada nota pelo código do serviço ou pelo CFOP; confira e troque se precisar.

   Algumas notas ficam fora da conta, com o motivo escrito ao lado: notas canceladas, substituídas, enviadas duas
   vezes, de entrada ou devolução, emitidas como MEI (o MEI paga valor fixo, não o DAS) ou emitidas por outro CNPJ
   (filiais da mesma empresa contam juntas). Se uma nota de outro CNPJ ou CPF for mesmo receita da empresa, use
   **Incluir mesmo assim** na linha dela (e **Tirar do cálculo** para voltar atrás). As notas canceladas,
   substituídas, enviadas duas vezes, de entrada ou de devolução não têm esse botão: ficam fora pelo que o próprio
   arquivo diz. Para tirar da conta, por decisão sua, uma nota que entrou, use **Tirar do cálculo** na linha dela (e
   **Incluir de novo** para desfazer). O cancelamento aparece no PDF (marca CANCELADA), no XML da
   NF-e ou NFC-e exportado já cancelado, ou quando você envia junto o XML do evento de cancelamento. O XML da NFS-e
   nacional não diz que a nota foi cancelada: para ela, envie também o XML do evento.
2. **Dados da empresa.** Informe o **RBT12** de cada mês, isto é, o faturamento dos 12 meses anteriores. Ele está no
   extrato do PGDAS-D ou com o seu contador. Se a atividade depende do **Fator "r"**, informe também a folha de
   salários dos mesmos 12 meses (salários, pró-labore, INSS patronal e FGTS). Acima de R$ 3,6 milhões, a tela
   pergunta se a receita do ano já passou do sublimite.
3. **Resultado.** Clique em **Calcular DAS**. Para cada mês: o DAS estimado, a data de vencimento (o dia 20 do mês seguinte, ou o próximo dia
   útil), a divisão entre IRPJ, CSLL, Cofins, PIS, CPP, ICMS e ISS e a conta passo a passo. A partir de 2027 aparecem
   a CBS e o IBS dentro do DAS e em cada nota; para meses anteriores, dá para ver como o mesmo mês ficaria com as
   regras de 2027. Se alguma nota do mês não entrou na conta (sem atividade, ou do Fator "r" sem a folha), o mês
   avisa "Total incompleto". Baixe a planilha (CSV) ou imprima o resultado para o contador.

### Regime regular (Lucro Presumido ou Lucro Real)

1. **Suas notas fiscais.** As mesmas formas de envio do Simples (para digitar, abra **Prefiro digitar uma
   operação**). Do XML da NF-e e da NFC-e a calculadora lê, item a item, NCM,
   quantidade, valores (produto, frete, seguro, descontos, ICMS, PIS, Cofins…), a classificação tributária
   (cClassTrib) e o Imposto Seletivo. Da NFS-e, lê NBS, classificação, local de incidência e valores. As mesmas
   regras tiram da conta as notas repetidas, substituídas, canceladas ou de outro CNPJ.
2. **Confira antes de calcular.** Antes de calcular, cada nota mostra a data do fato gerador, o município onde o IBS é devido (e de
   onde ele foi tirado) e a classificação de cada item. Tudo pode ser editado. Se a nota não traz classificação, a
   calculadora usa 000001 (tributação integral) e avisa. Para notas de 2027 em diante, informe as alíquotas de CBS,
   IBS estadual e IBS municipal (a tabela oficial ainda não as tem) e, nos itens com Imposto Seletivo, a alíquota do
   IS (já vem preenchida quando a nota a destaca).
3. **Resultado.** Clique em **Calcular CBS, IBS e Imposto Seletivo**. Aparece o total de CBS, IBS e IS por mês e nota por nota, com a conferência contra os valores já
   destacados na nota, o detalhe de cada item e a memória de cálculo oficial. Para NF-e e NFC-e, a calculadora gera o
   XML do grupo IBS/CBS pronto para o documento fiscal. Se alguma nota não pôde ser calculada, o mês avisa "Total
   incompleto" e diz quantas ficaram de fora; um mês em que nenhuma nota foi calculada fica pendente, sem valor. Também aqui há planilha (CSV) e impressão.

### Meses

O ano da empresa num quadro só: para cada mês, a situação (calculado, pendente, desatualizado ou só com notas fora
do cálculo), a receita, o
imposto, o vencimento e a diferença em relação ao mês anterior, com os totais do ano. Cada linha abre o mês na tela
de cálculo. Também tem planilha (CSV) e impressão.

### Empresas e backup

Fica no rodapé da página (link **Empresas**) ou no cabeçalho, em **Gerenciar empresas**. Cadastre, renomeie ou apague
empresas, veja em que pasta os dados estão e faça a **cópia de segurança**: um arquivo JSON com todas as empresas e o
trabalho delas. Para levar tudo para outro computador, clique aqui em **Exportar backup** e, no outro computador, use
**Importar backup** nesta mesma tela (no primeiro uso, o link **Importe um backup** leva até ela). Daqui também se apagam todos os dados de uma vez (pede confirmação e não tem volta).

### Consultas

As tabelas oficiais da Receita, direto da base que vem com a calculadora: as classificações tributárias (cClassTrib)
vigentes numa data, as alíquotas de referência da União, do estado e do município, e a descrição de NCM e NBS.

### Gerar DANFSe

Envie os XML de NFS-e (padrão nacional), um por um, em ZIP ou numa pasta, e a calculadora gera o PDF do DANFSe de
cada nota para baixar. Em **Modelo**, escolha **Corrigido (recomendado)**, que já vem marcado e conserta 9 detalhes em
que o gerador oficial foge das regras do leiaute, ou **Igual ao gerador oficial (byte a byte)**, que gera o mesmo PDF
do gerador da Receita (na API, `modo=fiel`, que é o padrão de lá). Marque ou desmarque **Com canhoto de recebimento** e,
em cada nota, escolha a situação **Normal**, **Substituída** ou **Cancelada** (marca-d'água). Veja
[Gerador de DANFSe](#gerador-de-danfse). Os XML e os PDFs não são salvos.

### Ajuda

Os termos que aparecem nas notas e nas contas (RBT12, Fator "r", Anexo, sublimite, cClassTrib, NBS…) explicados em
palavras simples, e onde achar cada informação. Nas outras telas, o pequeno "?" ao lado desses termos abre a mesma
explicação.

---

## Como as contas são feitas

Os números desta seção são inventados, mas cada um foi calculado pelo próprio código da calculadora. As contas
usam decimais exatos (sem os erros de arredondamento do computador) e só arredondam onde a regra manda.

### Simples Nacional: o DAS do mês, passo a passo

**O exemplo.** Uma empresa de serviços do Anexo III emitiu em outubro de 2026 as NFS-e nº 101 (R$ 12.000,00),
nº 102 (R$ 8.500,00), nº 103 (R$ 4.500,00) e nº 104 (R$ 3.000,00). A nº 104 foi cancelada, e você enviou o XML do
evento de cancelamento. O faturamento dos 12 meses anteriores (RBT12) foi de R$ 300.000,00.

**1. Receita do mês.** A calculadora soma as notas válidas do mês: 12.000,00 + 8.500,00 + 4.500,00 =
**R$ 25.000,00**. A nº 104 fica de fora, com o motivo "cancelada". Na NFS-e conta o valor do serviço menos o
desconto incondicionado; na NF-e e na NFC-e, produto + frete + seguro + outras despesas − desconto, sem IPI e sem
ICMS-ST.

**2. Faixa.** O RBT12 decide a faixa da tabela do anexo:

| Faixa | 1ª | 2ª | 3ª | 4ª | 5ª | 6ª |
|---|---|---|---|---|---|---|
| RBT12 até | R$ 180 mil | R$ 360 mil | R$ 720 mil | R$ 1,8 milhão | R$ 3,6 milhões | R$ 4,8 milhões |

R$ 300.000,00 está na **2ª faixa**. No Anexo III, ela tem alíquota nominal de 11,20% e parcela a deduzir de
R$ 9.360,00.

**3. Alíquota efetiva.** É o percentual que a empresa paga de verdade:

> alíquota efetiva = (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12
>
> (300.000,00 × 11,20% − 9.360,00) ÷ 300.000,00 = (33.600,00 − 9.360,00) ÷ 300.000,00 = **8,08%**

**4. Valor do DAS.** R$ 25.000,00 × 8,08% = **R$ 2.020,00**.

**5. Divisão entre os tributos.** O DAS é um pagamento só, mas a lei diz quanto dele vai para cada tributo. A parte
de cada um é a alíquota efetiva vezes a participação dele na faixa:

| Tributo | Participação na 2ª faixa | % da receita | Valor |
|---|---|---|---|
| IRPJ | 4,00% | 0,3232% | R$ 80,80 |
| CSLL | 3,50% | 0,2828% | R$ 70,70 |
| Cofins | 14,05% | 1,13524% | R$ 283,81 |
| PIS/Pasep | 3,05% | 0,24644% | R$ 61,61 |
| CPP (INSS da empresa) | 43,40% | 3,50672% | R$ 876,68 |
| ISS | 32,00% | 2,5856% | R$ 646,40 |
| **DAS** | 100% | **8,08%** | **R$ 2.020,00** |

Cada tributo é arredondado para centavos (meio centavo para cima) e o DAS é a soma deles. Por isso o total pode
diferir um centavo da conta direta. Se a soma dos percentuais não fechar por causa de centésimos, a diferença vai
para o tributo de maior participação.

**6. Vencimento.** O DAS vence no dia 20 do mês seguinte. Se não houver expediente bancário nesse dia, vence no dia
útil seguinte (Resolução CGSN 140/2018, art. 40). No exemplo, 20/11/2026 é feriado nacional (Dia de Zumbi e da
Consciência Negra) e cai numa sexta; depois vem o fim de semana. O DAS de outubro de 2026 vence em **23/11/2026**.
A calculadora considera fins de semana, feriados nacionais, Carnaval, Sexta-feira da Paixão e Corpus Christi.

**E se…**

- **…o cliente da nota nº 102 tivesse retido o ISS?** Só a parte do ISS dessa nota sai do DAS (8.500,00 × 2,5856% =
  R$ 219,78). O DAS cai para **R$ 1.800,22**. A calculadora separa as receitas por situação, como o PGDAS-D.
- **…a atividade dependesse do Fator "r"?** O Fator "r" é a folha de salários dos 12 meses dividida pelo RBT12. Com
  folha de R$ 90.000,00, r = 30% (28% ou mais): continua no Anexo III e o DAS é o mesmo, R$ 2.020,00. Com folha de
  R$ 60.000,00, r = 20% e a empresa vai para o Anexo V: 2ª faixa com 18% e parcela de R$ 4.500,00, efetiva de
  16,50% e DAS de **R$ 4.125,00**. Sem folha, r = 1%; sem faturamento e com folha, r = 28%.

**Outras regras que a calculadora aplica**

- **Teto do ISS.** Na 5ª faixa dos Anexos III e IV, o ISS não passa de 5% da receita (de 2029 a 2032, 4,5%, 4%,
  3,5% e 3%). O que passar vai para os outros tributos pelos percentuais da nota do anexo. Quando o ISS não é pago
  no DAS (retido, isento, sem incidência), não há teto a redistribuir.
- **Sublimite de R$ 3,6 milhões.** Acima dele, os tributos federais seguem a 6ª faixa. ICMS, ISS e IBS continuam no
  DAS pela conta da 5ª faixa enquanto a receita do ano não passar do sublimite; se passar, saem do DAS e são pagos à
  parte. Nesse caso o ISS também tem o teto de 5%: o que passar vai para os tributos federais (e, de 2027 em diante,
  para o IBS) pela tabela do anexo ou, no Anexo V a partir de 2027, que não tem tabela, na proporção deles na 5ª
  faixa (LC 123, art. 18, § 1º-B, I). Acima de R$ 4,8 milhões, a empresa fica sujeita à exclusão do Simples.
- **O que sai do DAS.** Só a parte do tributo afetado: ISS retido pelo tomador; ICMS pago por substituição
  tributária (CFOP x404 ou x405); exportação (saem PIS, Cofins, ICMS, IPI e ISS, e CBS e IBS a partir de 2027);
  atividades sem ISS ou ICMS no Simples.

### Simples Nacional: CBS e IBS (2026 e 2027 em diante)

**Em 2026** o DAS é o de sempre, sem CBS e IBS. A tela pode mostrar como o mesmo mês ficaria com as regras de 2027.

**De 2027 em diante** a conta do DAS é a mesma, com as tabelas novas da LC 214/2025 (na redação da LC 227/2026). A
CBS ocupa o lugar do PIS e da Cofins, e o IBS cresce aos poucos enquanto o ICMS e o ISS diminuem, até 2033. Duas
mudanças práticas:

- o RBT12 passa a ser o faturamento dos 12 meses **antes do mês anterior** (para outubro de 2027, de setembro de
  2026 a agosto de 2027);
- o DAS do exemplo, em outubro de 2027, continua **R$ 2.020,00**. Só muda a divisão: no lugar de PIS e Cofins
  (17,10% do DAS) entram a CBS, com 16,91% (R$ 341,58), e o IBS, com 0,19% (R$ 3,84).

**Em cada nota**, a CBS e o IBS que vão destacados vêm da calculadora oficial do Simples. A calculadora monta a
linha de alíquotas da empresa (alíquota efetiva × participação da CBS ou do IBS, para cada anexo) e a calculadora
oficial aplica a alíquota à nota. Na NFS-e a alíquota tem 2 casas decimais, regra da base oficial. No exemplo,
8,08% × 16,91% = 1,366328% vira **1,37%**: a nota nº 101, de R$ 12.000,00, destaca **R$ 164,40** de CBS e
**R$ 2,40** de IBS (0,02%). Somadas as três notas, CBS de R$ 342,50 e IBS de R$ 5,00, um pouco diferente da parte do
DAS por causa das 2 casas. Na NF-e e na NFC-e vale a alíquota com todas as casas.

O vencimento de outubro de 2027 é **22/11/2027**: o dia 20 cai num sábado.

### Regime regular: CBS, IBS e Imposto Seletivo

Cada nota passa pela calculadora oficial do regime regular, item a item. O caminho é o mesmo da tela:

1. **Ler a nota.** Data do fato gerador (emissão na NF-e, competência na NFS-e), itens e valores.
2. **Preparar.** Para cada item, a classificação tributária e a base. A calculadora escolhe também o **município do
   IBS** (o lugar da operação): na NF-e e na NFC-e, o município do fato gerador do IBS/CBS (cMunFGIBS), quando a nota
   traz; se não houver, o local de entrega, o município do destinatário e, por último, o município do fato gerador do
   ICMS (cMunFG). Na NFS-e, o local de incidência do IBS/CBS informado pelo sistema da NFS-e; se não houver, o
   município do tomador, o local da prestação, o município do prestador e, por último, o local de incidência do ISS.
3. **Calcular.** A base de cálculo é o valor da operação. Na NF-e e na NFC-e: produto + frete + seguro + outras
   despesas − desconto − ICMS (até 2032) − PIS e Cofins (só em 2026). Na NFS-e: valor do serviço − desconto
   incondicionado − ISS (até 2032) − PIS e Cofins (só em 2026). O valor de cada tributo é base × alíquota,
   arredondado para centavos como nas calculadoras da Receita.
4. **Somar o mês.** O total oficial de cada nota (CBS + IBS estadual + IBS municipal + IS), por mês.

*Exemplo (2026).* Um item de NF-e com produto de R$ 1.000,00, frete de R$ 50,00, desconto de R$ 30,00, ICMS de
R$ 180,00, PIS de R$ 16,50 e Cofins de R$ 76,00 tem base de **R$ 747,50**. Em 2026, o ano de teste, a CBS é de 0,9%
(**R$ 6,73**), o IBS estadual de 0,1% (**R$ 0,75**) e o IBS municipal de 0%. Esses valores vão destacados na nota e são
compensados com o PIS e a Cofins.

- **Reduções pela classificação.** Algumas classificações têm redução de alíquota na tabela oficial. Serviços de
  educação (cClassTrib 200028, do ensino infantil ao superior, incluindo o ensino fundamental) têm 60%: em 2026, a CBS
  cai de 0,9% para 0,36% e o IBS de 0,1% para 0,04%; em R$ 1.000,00, isso dá R$ 3,60 e R$ 0,40.
- **De 2027 em diante** a tabela oficial ainda não traz as alíquotas: você informa CBS, IBS estadual e IBS municipal
  (as mesmas para todas as notas do cálculo) e o resultado vem marcado como **simulado**, como na calculadora da
  Receita. Com 8,8%, 0,05% e 0,05%, R$ 1.000,00 dão R$ 88,00 de CBS e R$ 0,50 de cada IBS.
- **Imposto Seletivo.** O IS é calculado primeiro e entra na base da CBS e do IBS. A alíquota do IS vem da nota e
  pode ser editada.

Quer ver com uma nota de verdade? A NFS-e de exemplo da Receita que acompanha os testes
(`test/fixtures/notas/oficiais/nfse_valido_com_IBSCBS.xml`, competência abril de 2026) dá base de R$ 950,00,
CBS de R$ 8,55, IBS de R$ 0,95 e total de R$ 9,50.

### Gerador de DANFSe

O DANFSe é a versão em PDF da NFS-e nacional. A calculadora traz o gerador oficial da Receita
(calculadora-rtc-gerador-danfse 1.0.0, escrito em Go) traduzido para JavaScript, sem nenhuma dependência.

- **Modo fiel (na tela: "Igual ao gerador oficial"; o padrão da API):** o PDF sai **idêntico, byte a byte**, ao do gerador oficial. Foram comparados 216 casos
  com o programa oficial: 197 PDFs idênticos e 19 mensagens de erro iguais.
- **Modo corrigido (na tela: "Corrigido (recomendado)", que já vem marcado):** o mesmo leiaute, as mesmas fontes e o mesmo QR Code, com 9 correções em relação à NT-008
  v1.02 e ao leiaute da NFS-e. Por exemplo: municípios com apóstrofo no nome (Santa Bárbara d'Oeste) que saíam em
  branco, o texto do benefício municipal que saía com marcadores no lugar dos valores, quebras de linha da descrição
  do serviço que não quebravam e o nome do município que passava da borda. A lista completa, com a fonte de cada
  correção, está em [src/danfse/CORRECOES.md](src/danfse/CORRECOES.md).

Gerar o DANFSe pela API (na pasta onde está o `nfse.xml`; `stc` = 0 válida, 1 substituída, 2 cancelada; `canhoto` =
true ou false; `modo` = fiel ou corrigido):

```bash
curl -s -X POST 'http://localhost:5180/api/danfse?stc=0&canhoto=true&modo=fiel' -H 'Content-Type: application/xml' --data-binary @nfse.xml -o danfse.pdf
```

Os erros têm o mesmo formato e as mesmas mensagens do gerador oficial (`{"sucesso":false,"mensagem":"..."}`), e um
XML acima de 5 MiB recebe 413.

---

## API e modo servidor

> Daqui até “Validação” o assunto é para quem programa ou quer publicar a calculadora num servidor. Para usar no seu
> computador, o que está acima basta.

Os exemplos com `curl` desta página são para o terminal do macOS e do Linux. No Windows, rode-os no Git Bash ou no
WSL: no PowerShell `curl` é outro comando (use `curl.exe`), e no Prompt de Comando as aspas simples e as quebras de
linha com `\` não funcionam.

Tudo o que a tela faz está disponível por HTTP. A documentação navegável, com uma linha `curl` pronta para cada rota,
fica em **http://localhost:5180/#/api** (o endereço antigo `/api.html` leva para lá). O documento OpenAPI 3.1 fica em
`http://localhost:5180/api/openapi.json` (importe no Postman, no Insomnia ou no Swagger Editor).

| Grupo | Rotas | Para que serve |
|---|---|---|
| Contrato oficial | `/api/calculadora/...` (52 operações do regime regular e 5 do Simples), `/api/versao` e `/api/versao/status` | As mesmas requisições e respostas das APIs Java da Receita. Quem já integra com a calculadora oficial só troca a URL base. |
| Aplicação | `/api/notas`, `/api/simples/*`, `/api/regime-regular/*`, `/api/info`, `/api/saude`, `/api/openapi.json` (também em `/api/api-docs`) | Leitura de notas fiscais e o fluxo da tela (notas → cálculo). |
| DANFSe | `/api/danfse` | XML da NFS-e → PDF, com o mesmo contrato do gerador oficial (veja acima). |
| Dados salvos | `/api/dados`, `/api/dados/empresas/...`, `/api/dados/backup` | Empresas, o trabalho de cada tela e a cópia de segurança. |

Exemplo, cálculo de uma operação no regime regular:

```bash
curl -s -X POST http://localhost:5180/api/calculadora/observabilidade/regime-geral \
  -H 'Content-Type: application/json' \
  -d '{"id":"1","versao":"1.0.0","dhFatoGerador":"2026-03-10T10:00:00-03:00","municipio":4314902,"uf":"RS",
       "itens":[{"numero":1,"ncm":"10063021","cst":"000","cClassTrib":"000001","baseCalculo":100.00}]}'
```

Ler uma nota e calcular pelo fluxo da aplicação (regime regular: nota → operações → cálculo oficial). Rode na pasta
onde está o `nota.xml` (XML de NF-e, NFC-e ou NFS-e, ou o PDF do DANFSe):

```bash
curl -s -X POST http://localhost:5180/api/notas -H 'x-filename: nota.xml' --data-binary @nota.xml > nota.json
node -e "process.stdout.write(JSON.stringify({ notas: [require('./nota.json').nota] }))" \
  | curl -s -X POST http://localhost:5180/api/regime-regular/preparar -H 'Content-Type: application/json' --data-binary @- > operacoes.json
curl -s -X POST http://localhost:5180/api/regime-regular/calcular -H 'Content-Type: application/json' --data-binary @operacoes.json
```

`/api/regime-regular/preparar` recebe o campo `nota` de cada resposta de `/api/notas` (não a resposta inteira) e
devolve as operações com data, município do IBS e itens; dá para conferir e editar `operacoes.json` antes de calcular.
Para operações de 2027 em diante acrescente ao `operacoes.json` as alíquotas nominais, em %:
`"aliquotas": {"cbs": "8.8", "ibsEstadual": "0.05", "ibsMunicipal": "0.05"}` (itens com Imposto Seletivo usam
`item.aliquotasIS`, que vem da nota, ou `aliquotas.impostoSeletivo`). Uma nota com data anterior a 2026 volta como não
calculada (`notasNaoCalculadas`): a calculadora oficial só aceita fatos geradores a partir de 2026.

Pela API, quem decide o que entra no cálculo é você: a tela tira notas repetidas, substituídas, canceladas e de outro
CNPJ antes de calcular; `/api/regime-regular/*` calcula todas as notas e operações que receber. Cada requisição
aceita até 500 notas ou operações, 5.000 itens (990 por nota) e 2 MB; para mais, envie em lotes e some os resumos
(a tela faz isso sozinha).

A mesma nota no Simples Nacional (DAS do mês; informe o RBT12 do mês e, se houver Fator "r", a folha de 12 meses):

```bash
node -e "const n = require('./nota.json').nota; process.stdout.write(JSON.stringify({ notas: [n], empresa: { [n.competencia]: { rbt12: '240000.00', folha12: '' } } }))" \
  | curl -s -X POST http://localhost:5180/api/simples/calcular -H 'Content-Type: application/json' --data-binary @-
```

Cada mês da resposta traz o `vencimento` do DAS (`{data, ajustado, motivo}`).

**Dados salvos (`/api/dados/**`).** No uso local, a tela grava ali as empresas e o trabalho de cada tela, no arquivo
`dados.db` da pasta de dados. Com o servidor publicado com token, elas exigem o token como as demais. Quando a
calculadora é publicada **sem** token (`PUBLIC_API=1`, ou `ALLOWED_HOSTS` ou `TRUST_PROXY` sem `API_TOKEN`), essas
rotas respondem 403: os cálculos continuam abertos, os dados da empresa não. Chamadas de outros sites pelo navegador
só passam quando o site está listado pelo nome em `CORS_ORIGINS`: o `CORS_ORIGINS=*` não abre `/api/dados`. Apagar
tudo (`DELETE /api/dados`) exige o cabeçalho `x-confirmar: apagar-tudo`. `GET /api/info` diz se os dados estão
ligados (`dadosSalvos`) e em que pasta estão (`pastaDados`), mas a pasta só aparece no uso local sem token, sem
`ALLOWED_HOSTS`, `TRUST_PROXY` nem `CORS_ORIGINS=*`, e só para a própria página (a pasta tem o nome do usuário do
sistema). Uma tela que ainda não salvou nada recebe de `GET /api/dados/empresas/{id}/estado/{chave}` a resposta
`{"versao": 0, "dados": null, "atualizadoEm": null}`; o 404 fica só para empresa que não existe.

Atrás de um proxy, `API_TOKEN` e `ALLOWED_HOSTS` são obrigatórios. No modo local sem token, a calculadora bloqueia os
dados (403) quando o pedido traz cabeçalhos de proxy (`X-Forwarded-For`, `Forwarded`, `Via`, `X-Real-IP`…) e avisa no
terminal, mas um proxy que não manda nenhum (nginx só com `proxy_pass`) ou um repasse de porta deixa os dados abertos
para quem passar por ele.

Com o servidor publicado com token, acrescente `-H "Authorization: Bearer $(cat ~/calculadora-api-token.txt)"` a
cada `curl` (o arquivo do token é criado no passo a passo abaixo).

### Publicar a API para outras pessoas

Por padrão o servidor escuta só em `127.0.0.1` (só esta máquina). Para colocar num servidor, configure por variáveis
de ambiente:

| Variável | Padrão | Uso |
|---|---|---|
| `HOST` | `127.0.0.1` | Endereço em que o servidor escuta. Atrás de um proxy reverso na mesma máquina, deixe `127.0.0.1` e defina também `API_TOKEN` e `ALLOWED_HOSTS` (sem eles, os dados salvos só ficam fechados se o proxy mandar cabeçalhos como `X-Forwarded-For`); `0.0.0.0` aceita conexões de qualquer interface da rede. |
| `PORT` | `5180` | Porta. Sem `PORT`, se a 5180 estiver ocupada, o servidor tenta as 20 seguintes e diz qual usou; com `PORT`, uma porta ocupada é erro. |
| `DATA_DIR` | pasta de dados do usuário | Pasta do arquivo `dados.db` (empresas e trabalho salvo). No contêiner, `/data`. |
| `ABRIR_NAVEGADOR` | — | `1` abre o navegador quando o servidor fica pronto (só no uso local; os arquivos "Iniciar" usam isso). |
| `API_TOKEN` | — | Token aleatório (16+ caracteres) exigido em todas as rotas `/api/*`, exceto `/api/saude`, `/api/info`, `/api/openapi.json` e `/api/api-docs`. Envie `Authorization: Bearer <token>` ou `X-API-Key: <token>`. A tela pede o token quando precisa. O servidor não abre com um token de menos de 16 caracteres, com menos de 5 caracteres diferentes ou com um texto de exemplo como `troque-por-um-token-longo`: gere o token como no passo a passo abaixo. |
| `PUBLIC_API` | — | `1` para publicar **sem** token (de propósito). Sem `API_TOKEN` nem `PUBLIC_API=1`, o servidor se recusa a abrir na rede. Sem token, as rotas de dados salvos ficam desligadas (403). |
| `ALLOWED_HOSTS` | — | Nomes públicos do servidor (ex.: `calc.suaempresa.com.br`). Outros cabeçalhos Host são recusados. |
| `CORS_ORIGINS` | — | Sites que podem chamar a API pelo navegador (ex.: `https://app.suaempresa.com.br`; `*` libera todos, menos `/api/dados`, que só aceita sites listados pelo nome). |
| `RATE_LIMIT` | `120` com `HOST` de rede, `0` (desligado) com `HOST=127.0.0.1` | Requisições por minuto por IP. IPv6 conta por bloco /64 e também por /48 (8 vezes o limite), já que um cliente costuma ter um bloco inteiro. Atrás de proxy, com `HOST=127.0.0.1`, defina `RATE_LIMIT=120`. A tabela guarda até 50.000 endereços por minuto; numa inundação acima disso, os novos passam a ser contados por faixa (IPv4 /16, IPv6 /32, 16 vezes o limite) e depois todos juntos (64 vezes o limite): ninguém fica sem limite e um ataque não bloqueia todos os clientes novos. |
| `TRUST_PROXY` | — | `1` só quando **toda** requisição chega pelo seu proxy reverso: o IP do cliente (usado no limite por IP) passa a ser a última entrada do `X-Forwarded-For`, a que o proxy acrescenta (só se for um IP válido; senão vale o IP da conexão). Confia num proxy só: com proxies em cadeia ou CDN, o último deve gravar o IP real do cliente. Sem proxy, deixe desligado. |
| `TRUSTED_PROXIES` | rede local e privada | Com `TRUST_PROXY=1`: IPs ou faixas CIDR do proxy (ex.: `10.0.0.5,::1`). O `X-Forwarded-For` só é lido de conexões vindas daí; o padrão aceita `127.0.0.0/8`, `::1`, link-local (`169.254/16`, `fe80::/10`) e as faixas privadas (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`), o que inclui a ponte do Docker. Com `HOST=0.0.0.0` numa rede local, informe o IP exato do proxy. Sem `TRUST_PROXY=1` ou com uma entrada inválida, o servidor não abre. |
| `RTC_API_URL` | — | Opcional: faz as rotas `/api/regime-regular/*` usarem outra instância da API oficial (por exemplo, a Java da Receita) em vez do porte embutido. |

O servidor fala HTTP simples: para a internet, ponha na frente um proxy reverso com HTTPS (Caddy, Nginx) e deixe a
calculadora escutando só em `127.0.0.1`, para que ninguém chegue nela sem passar pelo proxy (o token iria sem
criptografia e o `X-Forwarded-For` poderia ser forjado). Passo a passo num servidor Linux com Node e o proxy na mesma
máquina:

```bash
git clone https://github.com/Afonsodalvi/calculadora-tributos.git calculadora-tributos && cd calculadora-tributos
npm ci
```

Gere o token uma vez, guarde-o num arquivo que só o seu usuário lê e entregue o valor mostrado a quem vai usar a API:

```bash
(umask 077 && openssl rand -hex 24 > ~/calculadora-api-token.txt)
echo "Token da API: $(cat ~/calculadora-api-token.txt)"
```

Inicie (a cada vez, com o mesmo token; na primeira vez a interface é preparada antes):

```bash
HOST=127.0.0.1 PORT=5180 API_TOKEN="$(cat ~/calculadora-api-token.txt)" ALLOWED_HOSTS=calc.suaempresa.com.br TRUST_PROXY=1 RATE_LIMIT=120 npm start
```

Proxy com Caddy (`Caddyfile`), que emite o certificado sozinho e repassa o nome do site e o IP do cliente:

```
calc.suaempresa.com.br {
  reverse_proxy 127.0.0.1:5180
}
```

Com Nginx, repasse o nome do site (sem isso a tela recebe 403 de origem) e o IP do cliente:

```
location / {
  proxy_pass http://127.0.0.1:5180;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Se o proxy fica em outra máquina, use `HOST=0.0.0.0`, libere a porta 5180 no firewall só para o IP do proxy e informe
esse IP em `TRUSTED_PROXIES`. Sem proxy nenhum (só numa rede interna confiável), use `HOST=0.0.0.0` sem `TRUST_PROXY`:
o token trafega sem criptografia.

Com Docker (proxy no mesmo host; `127.0.0.1:` no `-p` publica a porta só para esta máquina, já que o Docker abre
portas publicadas passando por cima do firewall do host). A imagem já vem com a interface gerada:

```bash
docker build -t calculadora-tributos .
```

```bash
docker run -d --name calculadora -p 127.0.0.1:5180:5180 -v calculadora-dados:/data -e API_TOKEN="$(cat ~/calculadora-api-token.txt)" -e ALLOWED_HOSTS=calc.suaempresa.com.br -e TRUST_PROXY=1 calculadora-tributos
```

Dentro do contêiner o servidor escuta em `0.0.0.0` (o limite de 120 req/min por IP já vem ligado) e os dados salvos
ficam em `/data`. O volume com nome (`-v calculadora-dados:/data`) mantém os dados quando o contêiner é recriado;
faça backups com `GET /api/dados/backup`. O contêiner tem verificação de saúde (`GET /api/saude`, na porta de `PORT`)
e roda como usuário sem privilégios.

Proteções que já vêm ligadas:

- o token é comparado em tempo constante;
- o corpo das requisições tem limite: 16 MB em `/api/calculadora/regime-geral`,
  `/api/calculadora/observabilidade/regime-geral` e `/api/calculadora/xml/*`; 16 MB também em `/api/dados/**`;
  5 MiB em `/api/danfse` (o limite do gerador oficial); 2 MB nas demais rotas, inclusive `/api/notas`, com um
  arquivo por requisição e o XML de uma nota limitado a 1 MB;
- o trabalho por requisição tem limite: 10.000 itens por operação nas rotas de cálculo oficiais; 500 notas ou
  operações, 5.000 itens e 990 por nota em `/api/regime-regular/*`; 2.000 notas e 10.000 itens em
  `/api/simples/calcular`;
- PDFs são lidos um por vez numa thread separada (worker), com até 32 MB descompactados, 10 s e 128 MB de heap por
  arquivo; cabem 8 PDFs ao mesmo tempo (contando o que está sendo lido), no máximo 2 de cada cliente. Acima disso a
  resposta é 429 com `Retry-After`, que a tela respeita sozinha;
- caminhos malformados respondem 400/404 sem registrar a requisição no log; erros internos viram uma linha de log
  curta, sem pilha;
- a página tem Content-Security-Policy sem scripts de terceiros; a base oficial é aberta só para leitura;
- o arquivo de dados (`dados.db`) é criado só para o seu usuário (pasta 0700, arquivo 0600) e recusa arquivos de
  outros programas; as notas enviadas para leitura e cálculo não são gravadas em disco: fica salvo só o que a tela
  guarda em `/api/dados`.

---

## Validação

`npm test` roda os testes do servidor (`npm run test:node`) e os da interface (`npm run test:web`). Os do servidor
são 3.288. Num clone novo, no macOS ou no Linux com Node 22.18 ou mais novo (ou 23.6+), `curl`, `openssl`, `bash` e
IPv6, 3.273 passam, 0 falham e 15 são pulados; na máquina do autor, com os DANFSe reais, são 14 pulados. Os pulados
são 10 casos que a própria Receita deixou desativados nos testes dela, 4 comparações ao vivo com o Java, que só rodam
quando você pede (veja abaixo), e 1 teste com DANFSe reais, que ficam fora do repositório. Em outros computadores
alguns testes se pulam sozinhos, e o motivo aparece ao lado do nome (por exemplo `# sem curl`): os que conferem os
exemplos deste README quando falta `curl`, `openssl` ou `npm` (o da página da API também num Node anterior ao
22.18/23.6), os de início no Windows ou sem IPv6 e os dos lançadores quando não há `bash`. Teste pulado não é teste
com falha: o que importa é terminar com 0 falham. Os testes da interface (Vitest) cobrem as regras da tela, os
componentes e cada tela, e também precisam terminar sem falhas. Para rodá-los (`npm run test:web` / `npm test`), use
o Node 22.22.2+, 24.15+ ou 26+ (exigência do Vitest e do jsdom); a calculadora em si funciona a partir do 22.13.

Eles incluem:

- **Vetores oficiais**: 2.261 casos extraídos dos testes das duas calculadoras da Receita (1.689 do regime regular e
  572 do Simples; entradas e saídas esperadas), executados pelo servidor HTTP real.
- **Comparação com o Java oficial** (feita durante o desenvolvimento; para repetir, veja abaixo): as APIs Java da
  Receita foram compiladas e executadas localmente (JDK 25, perfil offline, sem acesso à rede). A suíte oficial passou
  (regime regular: 1.314 testes, 0 falhas, 10 ignorados pela própria suíte; Simples: 376 testes, 0 falhas) e as
  mesmas requisições foram enviadas ao Java e a esta calculadora. Na versão final, 86.905 casos comparados byte a
  byte (status, corpo e cabeçalhos relevantes), com **0 divergências**: 77.420 no regime regular (cálculo, bases de
  cálculo, dados abertos, XML e erros, com respostas 200, 4xx e 500 idênticas) e 9.485 no Simples. Rodadas anteriores,
  com outras sementes, também terminaram em 0. A comparação só ignora o que muda a cada execução do próprio Java:
  data/hora, o host nas URLs, a ordem de listas que o Java não ordena (`HashSet`) e a mensagem de
  `NullPointerException` que a JVM omite depois de aquecida. Os scripts ficam em `test/regime-regular/diferencial/`
  e `test/simples/diferencial/`.
- **Gerador de DANFSe**: 296 testes em `test/danfse/`. Entre eles, 216 casos comparados com o gerador oficial (o
  programa em Go da Receita, compilado): 197 PDFs idênticos byte a byte e 19 mensagens de erro iguais, com os XMLs
  de exemplo da Receita, os dos testes do próprio gerador e XMLs sintéticos. O modo corrigido tem um teste para cada
  correção.
- **Revisão adversarial**: uma revisão independente procurou erros de cálculo, de leitura de notas e de segurança. Os
  40 problemas confirmados foram corrigidos, cada um com um teste que falha sem a correção (`test/**/revisao-*.test.js`
  e `test/regime-regular/aplicacao-revisao.test.js`; as regras que eram da tela antiga foram para os testes da
  interface); mais duas revisões, das próprias correções, acharam outros 10, também corrigidos e testados.
- **DAS do Simples**: a tabela 2018–2026 confere célula a célula com uma transcrição independente da LC 123 (244
  células, `test/simples/das.test.js`); em todos os períodos, inclusive os da LC 214, a partilha soma 100% e a soma
  dos percentuais bate com a alíquota efetiva; há casos conferidos à mão (teto do ISS, diferença centesimal,
  Fator "r", exclusões). O vencimento confere com as Agendas Tributárias da Receita (`test/simples/vencimento.test.js`).
  O ISS calculado também foi conferido com o ISS impresso em NFS-e reais, num teste que só roda na máquina do autor
  (as notas e os valores ficam fora do repositório).
- **Leitura de notas**: XMLs oficiais de exemplo (NF-e, NFC-e, NFS-e com e sem IBS/CBS), em `test/notas/` e
  `test/simples/notas-e-calculo.test.js`. O teste com DANFSe (PDF) reais só roda na máquina do autor:
  `test/fixtures/private` fica fora do git e, sem essa pasta, o teste é pulado.
- **Dados salvos**: versões que impedem uma aba de apagar o que outra salvou, backup e importação, permissões do
  arquivo e mensagens de erro (`test/dados/`).
- **Servidor**: token, CORS, limite por IP, cabeçalhos de segurança, limites de tamanho e de trabalho, porta
  automática, arquivos "Iniciar" e bloqueio de acesso a arquivos fora da pasta da interface (`test/http/`). As
  receitas deste README (os comandos `curl`, a do servidor com token e a do DANFSe) rodam como estão escritas, e cada
  linha `curl` pronta da página da API também.

Para repetir a comparação com o Java, compile as duas APIs oficiais (veja o README de cada repositório da Receita) e
suba-as como esta calculadora responde por padrão: perfil offline, sem consultar a versão na internet (a URL de
versão aponta para uma porta fechada) e com idioma e fuso do Brasil. Na pasta de cada repositório:

```bash
# regime regular, porta 8080
OTEL_SDK_DISABLED=true VERSAO_OFFLINE_URL=http://127.0.0.1:9/ java -Duser.language=pt -Duser.country=BR -Duser.timezone=America/Sao_Paulo -Dspring.profiles.active=offline -jar target/api-regime-geral.jar --server.address=127.0.0.1 --management.server.address=127.0.0.1
```

```bash
# Simples Nacional, porta 8082
OTEL_SDK_DISABLED=true VERSAO_URL=http://127.0.0.1:9/ java -Duser.language=pt -Duser.country=BR -Duser.timezone=America/Sao_Paulo -Dspring.profiles.active=offline -jar target/api-simples-nacional.jar --server.address=127.0.0.1 --management.server.address=127.0.0.1
```

Depois, na pasta deste projeto:

```bash
ORACULO_URL=http://127.0.0.1:8080 node --disable-warning=ExperimentalWarning test/regime-regular/diferencial/rodar.mjs
```

```bash
JAVA_URL=http://127.0.0.1:8082/api node --disable-warning=ExperimentalWarning test/simples/diferencial/comparar-com-java.mjs
```

O `npm test` também tem uma comparação ao vivo com o Java do regime regular, mas ela só roda quando você pede:
`ORACULO_URL=http://127.0.0.1:8080 npm test`. Sem `ORACULO_URL` esses testes aparecem como pulados, para que o
resultado não dependa do que estiver escutando na porta 8080.

---

## Limites conhecidos

**Simples Nacional**

- MEI não é calculado (paga valores fixos mensais).
- Uma atividade por nota (uma NF-e com CFOPs de tipos diferentes mostra aviso).
- Início de atividade: informe o RBT12 já proporcionalizado (média mensal × 12). O Fator "r" de 28% dos 2 primeiros
  meses de atividade (Res. CGSN 140, art. 26, § 6º, a partir de 2027) não é aplicado sozinho.
- PIS/Cofins monofásico (medicamentos, autopeças, bebidas, combustíveis) não é excluído automaticamente; o ICMS-ST é
  reconhecido só pelo CFOP (x404/x405).
- Exportadoras: o RBT12 informado vale para receita interna e de exportação (a lei manda considerá-las separadamente
  na alíquota).
- Atividade com IPI e ISS ao mesmo tempo (art. 18, § 4º, VI) não é modelada.
- De 2029 a 2032 o teto do ISS dos Anexos III e IV segue as notas da LC 214 (4,5%, 4%, 3,5% e 3%), que divergem do
  texto do art. 18, § 1º-B, I (5%).
- Empresa do Simples que optou por pagar CBS e IBS pelo regime regular (`regApIBSCBSSN` = 3): o DAS calculado ainda
  inclui CBS e IBS.
- Compra governamental e Imposto Seletivo nas notas do Simples só pela API oficial, não pela tela.
- O valor mínimo de R$ 0,01 para um tributo que o arredondamento zeraria (Res. CGSN 140, art. 45-A, § 2º) não é
  aplicado; só aparece com receitas de centavos.
- Vencimento do DAS: feriados estaduais e municipais e prorrogações extraordinárias decididas pelo Comitê Gestor não
  entram na data.

**Regime regular**

- Em 2026 valem as alíquotas de teste (CBS 0,9%, IBS 0,1%). De 2027 em diante a tabela oficial ainda não traz as
  alíquotas: você as informa, as mesmas para todas as notas do cálculo, e o resultado vem marcado como simulado, como
  na calculadora da Receita. Notas de municípios ou estados com alíquotas diferentes precisam de cálculos separados.
- A calculadora oficial só aceita fatos geradores a partir de 2026; notas anteriores aparecem como não calculadas.
- O município do IBS de uma NFS-e sem o grupo IBS/CBS é deduzido (município do tomador, local da prestação, município do prestador e, por último, local de incidência do ISS)
  e aparece para conferir; a classificação padrão, quando a nota não traz, é 000001 (tributação integral).

**Notas fiscais e DANFSe**

- Imagens de nota (JPG/PNG) não são lidas.
- PDF de DANFSe cifrado (mesmo só com senha de proprietário) ou com compactação LZW, RunLength ou Brotli é recusado:
  envie o XML.
- O XML da NFS-e nacional não informa cancelamento: envie o XML do evento junto (veja [Como usar](#como-usar)).
- O gerador de DANFSe aceita só o XML da NFS-e do padrão nacional (não o de sistemas municipais próprios nem o da
  NF-e).

**Diferenças em relação às APIs Java** (só em entradas fora do uso normal)

- As rotas de cálculo oficiais aceitam até 10.000 itens por operação (o Java aceita qualquer quantidade); acima disso
  respondem 413.
- Em `/api/calculadora/xml/validate`, um texto acima de 64 KB num campo com tamanho máximo é recusado por tamanho
  (`cvc-maxLength-valid`), e não pelo padrão (`cvc-pattern-valid`) como no Java. Até 64 KB a mensagem é a mesma.
- Um número com expoente gigantesco (escala acima de 100.000, como `1e300000000`) em
  `aliquotasNominais.impostoSeletivo.adRem` ou nos valores de `gComponentesBC` responde 500 com mensagem própria, sem
  travar o servidor. Nos demais campos (base de cálculo, alíquotas de CBS e IBS) a resposta é a mesma do Java.
- No Simples, uma data com ano de 5 dígitos (`+12027-05-10`) responde 422 (VSN-012); o Java responde 500.
- As duas APIs Java têm `/versao/status`; aqui o caminho é um só e responde o do regime regular.
- A interface do Swagger do Java (`/swagger-ui`) não existe aqui: o mesmo documento está em `/api/openapi.json` e
  `/api/api-docs`, e a página navegável em `/#/api`. As respostas não são compactadas (gzip).

**Servidor**

- Um processo só: o limite por IP vale por processo. Com várias instâncias, limite no proxy.
- As rotas de cálculo oficiais calculam uma operação inteira de uma vez: uma operação de 10.000 itens ocupa o servidor
  por cerca de 2,5 s. Para uso público, limite também no proxy o tamanho e a frequência das requisições.

---

## Como atualizar

**Antes, faça uma cópia de segurança**: na tela Empresas (link no rodapé), clique em **Exportar backup**. Seus dados não ficam na pasta da calculadora, então trocar
a pasta não os apaga, mas a cópia é a garantia.

- **Baixou o ZIP?** Baixe o ZIP novo, descompacte numa pasta nova e abra pelo arquivo "Iniciar" dessa pasta. Na
  primeira vez ele instala de novo o que a calculadora precisa. Depois, a pasta antiga pode ser apagada.
- **Usou git?** Na pasta da calculadora, `git pull` e abra de novo pelo arquivo "Iniciar" (ele reinstala sozinho
  quando as dependências mudam) ou rode `npm install` e `npm start`.

A interface é preparada de novo sozinha quando os arquivos dela mudam. A base de dados oficial da Receita vem junto
com cada versão, em `data/calculadora-pro.db` (hoje V0074). Quem mantém o projeto gera a base nova quando a Receita
publica migrações:

```bash
npm run build-db -- /caminho/para/calculadora-rtc-regime-regular/flyway/sql
```

e roda `npm test`. A base nova é montada em `data/calculadora-pro.db.novo` e só substitui a atual depois que todas as
migrações rodaram: se a pasta estiver errada ou uma migração falhar, a base atual fica como estava.

---

## Como está organizado

```
calculadora-tributos/
├── Iniciar (Windows).bat     duplo clique no Windows: confere o Node, instala na 1ª vez, abre o navegador
├── Iniciar (macOS).command   o mesmo no macOS (chama o iniciar.sh)
├── iniciar.sh                o mesmo no Linux
├── server.js                 entrada: lê a configuração, escolhe a porta e sobe o servidor HTTP
├── web/                      a interface (React 19 + TypeScript + Vite); npm start gera web/dist
│   └── src/                  app/ (casca), ui/ (componentes), lib/ (regras da tela), telas/ (uma pasta por tela)
├── src/
│   ├── app.js                monta os módulos, a segurança HTTP e serve a interface
│   ├── http/                 configuração, segurança (host, origem, token, CORS, limite), roteador, porta e navegador
│   ├── core/                 decimal exato (BigInt, como o BigDecimal do Java) e acesso à base oficial
│   ├── notas/                leitura de DANFSe (PDF), XML de NFS-e e de NF-e/NFC-e
│   ├── simples/              Simples Nacional: DAS (LC 123), vencimento e porte da calculadora oficial (rtc/)
│   ├── regime-regular/       Regime Regular: porte da calculadora oficial, por fatia
│   │   ├── calculo/          cálculo de CBS/IBS/IS (motor/ e orquestração), erros
│   │   ├── base-calculo/     bases de cálculo, NFS-e e pedágio
│   │   ├── dados-abertos/    tabelas oficiais (classificações, alíquotas, NCM, NBS…)
│   │   ├── xml/              geração e validação do XML dos grupos IBS/CBS (XSD oficiais)
│   │   ├── versao/           versão da base e da aplicação
│   │   ├── comum/            JSON, erros (ProblemDetail), arredondamento — iguais ao Java
│   │   └── aplicacao.js      rotas da tela: notas → operações → cálculo
│   ├── danfse/               porte do gerador oficial de DANFSe (PDF, fontes, QR Code, zlib) e CORRECOES.md
│   └── dados/                dados salvos: pasta por sistema, validação e o arquivo dados.db (SQLite)
├── data/                     base oficial (calculadora-pro.db), tabelas da LC 123 (anexos.json) e catálogos do DANFSe
├── docs/                     OpenAPI (deste servidor e os oficiais exportados das APIs Java) e licenças de terceiros
├── scripts/                  geração da base, do OpenAPI e preparo da interface
└── test/                     testes, vetores oficiais e comparação com o Java e com o gerador de DANFSe
```

Cada módulo registra as próprias rotas (`registrar(roteador)` em `src/*/modulo.js` e `rotas.js` de cada fatia).
Para acrescentar um regime ou ferramenta, crie a pasta em `src/`, exporte um módulo com `registrar` e inclua-o na
lista de `src/app.js`.

---

## Desenvolvimento

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor da calculadora (porta `PORT`, padrão 5180) + Vite com recarga automática (porta `VITE_PORT`, padrão 5173), que repassa `/api` ao servidor. Abra o endereço que o Vite mostra. Os dados salvos ficam numa pasta de desenvolvimento (`.dados-dev`, fora do git), nunca no `dados.db` de uso; `DATA_DIR=... npm run dev` escolhe outra. |
| `npm run build` | Gera a interface em `web/dist` (o `npm start` faz isso sozinho quando falta ou está desatualizada). |
| `npm run typecheck` | TypeScript estrito em `web/`. |
| `npm test` | Todos os testes: `npm run test:node` (servidor, `node --test`) e `npm run test:web` (interface, Vitest). As ferramentas de teste (jsdom e Vitest) declaram suporte ao Node 22.22.2+, 24.15+ ou 26+; em outras versões o `npm install` mostra avisos `EBADENGINE`. |
| `npm run build-db` | Gera a base oficial a partir das migrações da Receita (veja [Como atualizar](#como-atualizar)). |
| `node scripts/gerar-openapi.mjs` | Gera `docs/openapi.json`. Lê os exemplos da página da API em TypeScript: use um Node que remove tipos sozinho (22.18+ ou 23.6+). |

O guia da interface (como fazer uma tela, regras da página, componentes) está em [web/README.md](web/README.md);
`#/vitrine` mostra todos os componentes com dados inventados. Para os testes, use só as notas de exemplo públicas
(`test/fixtures/notas`, `test/fixtures/danfse`) ou dados inventados.

---

## Licença

[MIT](LICENSE). O arquivo [NOTICE](NOTICE) lista as obras de terceiros de que partes do projeto derivam, com as
licenças delas: os três repositórios da Receita Federal (MIT), a biblioteca folio usada pelo gerador de DANFSe
(Apache 2.0), trechos da biblioteca padrão do Go (BSD), as bibliotecas e a fonte embutidas na interface gerada
(React, ReactDOM e fflate, MIT; a fonte Atkinson Hyperlegible Next, SIL Open Font License 1.1) e outros. A imagem
Docker leva o `LICENSE` e o `NOTICE` junto.
