# Gerador de DANFSe: modo `corrigido`

O gerador tem dois modos.

- **`fiel`** (padrão): reproduz **byte a byte** o PDF do gerador oficial
  [ReceitaFederal/calculadora-rtc-gerador-danfse](https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse)
  1.0.0 (commit `8d79e6b`, Go 1.27, biblioteca folio v0.10.1), inclusive os erros listados abaixo
  e o arredondamento de `%.2f` do Go (empate exato vai para o par: 0,125 → "0,12").
- **`corrigido`**: mantém o mesmo leiaute, as mesmas fontes, o mesmo QR Code e o mesmo
  arredondamento, mas corrige os desvios em relação à NT-008 v1.02 (CGNFS-e, 14/07/2026) e ao
  leiaute XSD da NFS-e, com leitura de campos da NT 009 v1.01. Cada desvio está descrito abaixo, com a fonte.

Nenhuma correção altera o PDF do modo `fiel`. Os testes estão em `test/danfse/corrigido.test.js`.

| # | Campo | Gerador oficial (`fiel`) | `corrigido` | Fonte |
|---|---|---|---|---|
| 1 | Cabeçalho: "Ambiente Gerador" (`infNFSe/ambGer`) | 1 → "Ambiente de Produção", 2 → "Ambiente de Homologação" | 1 → "Prefeitura", 2 → "Sistema Nacional da NFS-e" | XSD `TSAmbGeradorNFSe` (tiposSimples_v1.01.xsd): "1 - Prefeitura; 2 - Sistema Nacional da NFS-e". O tipo de ambiente (produção/homologação) é outro campo (`tpAmb`) e continua na linha "Tipo de Ambiente". |
| 2 | Município do emitente, do tomador, do destinatário, do intermediário, de incidência e da prestação (códigos IBGE) | O catálogo do gerador não tem os 47 municípios com apóstrofo no nome (ex.: 3545803 Santa Bárbara d'Oeste, 2910057 Dias d'Ávila, 4317103 Sant'Ana do Livramento). O nome sai em branco e a UF também ("Município:  - "). | Catálogo do gerador mais os 47 municípios ativos da tabela oficial `MUNICIPIO` (`data/calculadora-pro.db`), em `data/danfse/municipios-complemento.json`. | NT-008 §2.4.5 ("Utilizar a descrição destes códigos", Tabela do IBGE). A tabela `MUNICIPIO` vem das migrações oficiais da calculadora-rtc-regime-regular; os 5.525 nomes em comum são idênticos aos do gerador. |
| 3 | "Benefício Municipal" (`infNFSe/valores/tpBM`) | Imprime os textos do XSD com os marcadores literais: `Redução da BC em 'ppBM' %'`, `Redução da BC em R$ 'vInfoBM'`, `Alíquota Diferenciada de 'aliqDifBM' %`. | Os marcadores são trocados pelos valores do XML: 2 → `Redução da BC em 12,50 %` (`DPS/.../tribMun/BM/pRedBCBM`); 3 → `Redução da BC em R$ 250,50` (`BM/vRedBCBM`); 4 → `Alíquota Diferenciada de 2,50 %` (`infNFSe/valores/pAliqAplic`). Sem o valor: "Redução da BC em percentual", "Redução da BC em valor", "Alíquota Diferenciada". | XSD, elemento `tpBM` (tiposComplexos_v1.01.xsd), e elementos `pRedBCBM`/`vRedBCBM` do grupo `BM`; NT-008 §2.4.5, campo BENEFÍCIO MUNICIPAL ("Utilizar a descrição destas opções"). |
| 4 | Endereço no exterior do tomador, do destinatário e do intermediário (`end/endExt`) | Ignorado: "Município / Sigla UF" e "Código IBGE / CEP" saem "-". | "Município / Sigla UF" = `xCidade / xEstProvReg`; "Código IBGE / CEP" = `cEndPost`. | NT-008 §2.4.5, campos MUNICÍPIO / SIGLA UF ("cMun ou xCidade") e CÓDIGO IBGE / CEP ("cMun + CEP ou cEndPost"). O emitente (`infNFSe/emit`) só tem endereço nacional no XSD (`TCEmitente/enderNac`). |
| 5 | Quebras de linha na descrição do serviço (`xDescServ`) e nas informações complementares (`xInfComp`) | O `\n` não quebra a linha: vira o byte 0x0A dentro do `Tj` e as palavras ficam coladas ("…do servicoLinha dois…"). | O `\n` força uma nova linha, tanto na medição (alocação de linhas) quanto no desenho. Linhas em branco seguidas são reduzidas a uma quebra. | NT-008 §2.4.4 (conteúdo dos campos) e o próprio XSD, que aceita texto multilinha em `xDescServ`/`xInfComp`. |
| 6 | Cabeçalho: "Município: {nome} - {UF}" | O texto não é cortado: "Município: Vila Bela da Santíssima Trindade - MT" mede 173,6 pt para cerca de 142 pt disponíveis e passa da moldura e da borda da página. | O nome é cortado com "..." para caber até 20,62 cm (mantendo " - UF"). "Ambiente Gerador" e "Tipo de Ambiente" recebem o mesmo limite. | NT-008 §2.4.5: quadro MUNICÍPIO/AMBIENTE com 5,09 cm de largura a partir de 15,62 cm. |
| 7 | "Total Deduções/Reduções" (Tributação Municipal) | Só `DPS/.../vDedRed/vDR`. | `vDR`; se zero, `infNFSe/valores/vCalcDR + infNFSe/IBSCBS/valores/vCalcReeRepRes`. A linha opcional (Benefício Municipal, Cálculo do BM, Deduções, Desconto Incondicionado) também aparece quando esse total ou `BM/vRedBCBM` é positivo; no oficial ela fica com "-" se só esses campos existirem. | NT-008 §2.4.5, campo TOTAL DEDUÇÕES/REDUÇÕES: "vDR ou vCalcDR + vCalcReeRepRes". |
| 8 | "Exclusões e Reduções da Base de Cálculo" (IBS/CBS) | `vDescIncond + vISSQN + vCalcDR + vCalcReeRepRes + vPis + vCofins` (inclui `vCalcDR`). | `vDescIncond + vCalcReeRepRes + vISSQN + vPIS + vCOFINS`. | NT-008 §2.4.5, campo EXCLUSÕES E REDUÇÕES DA BASE DE CÁLCULO ("Somatório de todos estes campos", sem `vCalcDR`). |
| 9 | "Regime de Apuração Tributária pelo SN" (`regApTribSN`) | O valor 3 não tem descrição e sai "-". | 3 → "3 - Regime de apuração dos tributos federais e municipal por fora do SN conforme respectivas legislações federal e municipal de cada tributo" (cortado com "..." pela largura da célula, como os demais). | XSD `TSRegimeApuracaoSimpNac` (tiposSimples_v1.01.xsd), opção 3. |

## Campos do leiaute da NT 009

O modo `corrigido` também lê os caminhos abaixo. Se o campo novo estiver ausente, aplica a leitura anterior.
Os valores da base de cálculo continuam vindo do XML da nota.

| Campo no DANFSe | Leitura no leiaute da NT 009 v1.01 |
|---|---|
| Finalidade | `infDPS/finNFSe`: 0 regular, 1 crédito, 2 débito. O campo antigo dentro de `infDPS/IBSCBS` mantém os rótulos antigos. |
| CST / cClassTrib | Campos diretamente em `infDPS/IBSCBS/valores/trib`. A classificação e o indicador de operação vêm da DPS mesmo se o grupo de tributos da NFS-e estiver ausente. |
| Total Deduções/Reduções do ISSQN | `infDPS/valores/vAjusteBC/vAjusteBCISSQN` mais `infNFSe/valores/vCalcAjusteBCISSQN`. |
| Exclusões e Reduções da Base de Cálculo do IBS/CBS | O ajuste novo `vCalcAjusteBCIBSCBS` ou `vCalcAjusteBCLocImoveis`, em `infNFSe/IBSCBS/valores`, substitui `vCalcReeRepRes` na composição das exclusões. |

[Nota Técnica 009 v1.01, seções 2.2, 2.3 e 2.16](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/nota-tecnica-009-se-cgnfs-e-v-1-01.pdf/@@download/file) ·
[Reprodução do erro com XML fictício](https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse/issues/11).

## O que **não** muda no modo `corrigido`

- Arredondamento: continua o `%.2f` do Go (valor exato do `double`, empate para o par). O XML
  traz no máximo duas casas nos valores monetários, então o empate só aparece em percentuais com
  três ou mais casas.
- Formato "Município: X - UF" do cabeçalho (a NT sugere "X / UF" e omitir quando o item do código
  de tributação é 99): mantido igual ao oficial para não divergir sem necessidade.
- Posição e tamanho do QR Code (17,39/1,58 cm, 1,90 cm; a NT sugere 17,48/1,67 cm com mínimo de
  1,52 cm), fontes Helvetica (métricas iguais às da Arial) e marca d'água em Helvetica 60 pt,
  RGB 0,35 com opacidade 0,35: dentro do que a NT permite.
- Linhas opcionais (notas 1 e 5 da NT) continuam impressas com "-".
- Mensagens de erro do HTTP e do XML: seguem o formato do gerador oficial. O modo `corrigido` também interpreta os campos novos listados acima.
