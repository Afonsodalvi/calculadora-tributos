// Tela "Componentes" (#/vitrine, not in the menu): every component of web/src/ui with invented
// data, for the screen builders and for visual checks (light/dark, narrow width, keyboard).
import { useMemo, useState } from 'react';
import { vencimentoDas } from '../../lib/datas';
import { brl, pctBR } from '../../lib/formato';
import { TRIBUTOS } from '../../lib/regras/simples';
import type { Tributo } from '../../lib/tipos';
import {
  Abas,
  Aviso,
  Botao,
  CabecalhoTela,
  CaixaFiscal,
  Campo,
  CampoValor,
  Carregando,
  Combobox,
  Desatualizado,
  Dialogo,
  EstadoVazio,
  Etapa,
  GradeFiscal,
  GuiaDoMes,
  Selecao,
  Tabela,
  Termo,
  ZonaDeArquivos,
} from '../../ui';
import './vitrine.css';

const POR_TRIBUTO: Partial<Record<Tributo, string>> = { IRPJ: '163.20', CSLL: '144.00', COFINS: '492.48', PIS: '106.56', CPP: '1584.00', ISS: '1209.76' };

interface LinhaExemplo {
  id: string;
  numero: string;
  mes: string;
  cliente: string;
  valor: string;
  excluida: boolean;
}

const CLIENTES = ['Escola Aurora', 'Clínica Bem Viver', 'Mercado do Bairro', 'Oficina Rápida', 'Studio Lume', 'Padaria Trigo Bom'];

export default function TelaVitrine() {
  const [aba, setAba] = useState('guias');
  const [valor, setValor] = useState('250000.00');
  const [aliq, setAliq] = useState('8.8');
  const [doc, setDoc] = useState('55');
  const [municipio, setMunicipio] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState(false);
  const [lidas, setLidas] = useState(0);

  const linhas = useMemo<LinhaExemplo[]>(
    () =>
      Array.from({ length: 1200 }, (_, i) => ({
        id: `n${i}`,
        numero: String(1000 + i),
        mes: `2027-0${(i % 3) + 1}`,
        cliente: CLIENTES[i % CLIENTES.length] ?? '',
        valor: `${(((i * 7919) % 90000) / 10 + 150).toFixed(2)}`,
        excluida: i % 17 === 0,
      })),
    [],
  );
  const municipios = useMemo(
    () => ['Londrina/PR', 'Porto Alegre/RS', 'São Paulo/SP', 'São José dos Campos/SP', 'Belo Horizonte/MG', 'Recife/PE', 'Manaus/AM', 'Goiânia/GO', 'Cuiabá/MT', 'Florianópolis/SC'].map((n, i) => ({ valor: String(4100000 + i), rotulo: n })),
    [],
  );
  const total = '3700.00';

  return (
    <div className="tela vitrine">
      <CabecalhoTela titulo="Componentes">Todos os componentes da interface com dados inventados, para conferir o visual e o teclado.</CabecalhoTela>

      <Abas
        rotulo="Grupos de componentes"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          {
            id: 'guias',
            rotulo: 'Guia do mês',
            conteudo: (
              <div className="pilha-larga">
                <GuiaDoMes
                  titulo="DAS do Simples Nacional"
                  competencia="2027-02"
                  vencimento={vencimentoDas('2027-02')}
                  valor={total}
                  revelar
                  caixas={[
                    { rotulo: 'Receita do mês', valor: brl('32000.00'), numerico: true },
                    { rotulo: <>Alíquota efetiva média</>, valor: pctBR('11.56', 2), numerico: true },
                    { rotulo: <Termo id="rbt12" />, valor: brl('384000.00'), numerico: true },
                  ]}
                  divisao={Object.entries(POR_TRIBUTO).map(([t, v]) => ({ chave: t, rotulo: TRIBUTOS[t as Tributo], valor: v }))}
                  acoes={
                    <>
                      <Botao variante="secundario" tamanho="pequeno">
                        Imprimir
                      </Botao>
                      <Botao variante="secundario" tamanho="pequeno">
                        Baixar planilha (CSV)
                      </Botao>
                    </>
                  }
                />
                <GuiaDoMes
                  titulo="CBS, IBS e Imposto Seletivo"
                  rotuloValor="Tributos destacados nas notas"
                  competencia="2026-09"
                  valor="186.40"
                  selo="Ano de teste (2026)"
                  desatualizado={<Desatualizado aoRecalcular={() => {}} />}
                  aviso={
                    <Aviso tipo="alerta" compacto>
                      Total incompleto: 1 nota não calculada. Veja nota por nota.
                    </Aviso>
                  }
                  caixas={[{ rotulo: 'Base de cálculo somada', valor: brl('18640.00'), numerico: true }]}
                  divisao={[
                    { chave: 'CBS', rotulo: 'CBS (federal)', valor: '167.76' },
                    { chave: 'IBSUF', rotulo: 'IBS estadual', valor: '18.64' },
                  ]}
                  observacao="Em 2026 a CBS e o IBS são de teste: vão destacados na nota e são compensados com PIS/Cofins."
                />
              </div>
            ),
          },
          {
            id: 'campos',
            rotulo: 'Campos',
            conteudo: (
              <div className="vitrine-grade">
                <Campo rotulo="Nome da empresa" defaultValue="Padaria Trigo Bom" obrigatorio />
                <CampoValor
                  rotulo={
                    <>
                      Faturamento dos 12 meses anteriores (<Termo id="rbt12" />)
                    </>
                  }
                  dica="Está no extrato do PGDAS-D."
                  valor={valor}
                  aoMudar={setValor}
                />
                <CampoValor rotulo="CBS" tipo="percentual" casas={4} max="100" valor={aliq} aoMudar={setAliq} />
                <Selecao
                  rotulo="Documento"
                  valor={doc}
                  aoMudar={setDoc}
                  opcoes={[
                    { valor: '55', rotulo: 'NF-e (mercadorias)' },
                    { valor: '65', rotulo: 'NFC-e (venda ao consumidor)' },
                    { valor: '91', rotulo: 'NFS-e (serviços)' },
                  ]}
                />
                <Combobox rotulo="Município onde o IBS é devido" opcoes={municipios} valor={municipio} aoMudar={(v) => setMunicipio(v)} placeholder="Digite o nome da cidade" />
                <Campo rotulo="CNPJ" obrigatorio={false} erro="Confira o CNPJ: os dígitos verificadores não conferem." defaultValue="12.345.678/0001-00" />
                <p className="vitrine-saida numero">
                  Valor guardado: {valor || '(vazio)'}; alíquota: {aliq || '(vazia)'}; município: {municipio ?? '(nenhum)'}
                </p>
              </div>
            ),
          },
          {
            id: 'tabela',
            rotulo: 'Tabela',
            contagem: linhas.length,
            conteudo: (
              <Tabela
                legenda="Notas de exemplo (1.200 linhas, só as visíveis são desenhadas)"
                legendaVisivel
                linhas={linhas}
                chave={(l) => l.id}
                classeLinha={(l) => (l.excluida ? 'linha-excluida' : undefined)}
                ordenacaoInicial={{ coluna: 'numero', direcao: 'asc' }}
                colunas={[
                  { id: 'numero', titulo: 'Nota', principal: true, celula: (l) => `NFS-e nº ${l.numero}`, ordenar: (l) => Number(l.numero) },
                  { id: 'mes', titulo: 'Mês', celula: (l) => l.mes, ordenar: (l) => l.mes },
                  { id: 'cliente', titulo: 'Cliente', celula: (l) => (l.excluida ? <>{l.cliente} <span className="vitrine-carimbo">fora do cálculo</span></> : l.cliente), ordenar: (l) => l.cliente },
                  { id: 'valor', titulo: 'Valor', alinhar: 'fim', celula: (l) => brl(l.valor), ordenar: (l) => Number(l.valor) },
                ]}
              />
            ),
          },
          {
            id: 'mensagens',
            rotulo: 'Mensagens',
            conteudo: (
              <div className="pilha">
                <Aviso tipo="info" titulo="Nota de homologação">
                  Esta nota foi emitida em ambiente de teste e não tem valor fiscal.
                </Aviso>
                <Aviso tipo="alerta" titulo="2 coisas para resolver antes de calcular">
                  <ul>
                    <li>Informe o RBT12 de fevereiro de 2027.</li>
                    <li>Escolha o tipo de atividade da nota 1042.</li>
                  </ul>
                </Aviso>
                <Aviso tipo="erro" titulo="A nota não foi lida" acoes={<Botao variante="secundario" tamanho="pequeno">Tentar de novo</Botao>}>
                  Este PDF está danificado ou não é um DANFSe. Envie o XML da nota.
                </Aviso>
                <Aviso tipo="sucesso">12 notas lidas.</Aviso>
                <Carregando>Carregando as tabelas oficiais…</Carregando>
                <EstadoVazio titulo="Nenhuma nota ainda" acao={<Botao>Escolher arquivos</Botao>}>
                  Arraste os PDFs ou XMLs das notas do mês, ou digite os valores.
                </EstadoVazio>
                <div className="linha-acoes">
                  <Botao onClick={() => setDialogo(true)}>Abrir um diálogo</Botao>
                  <Botao variante="secundario">Secundário</Botao>
                  <Botao variante="discreto">Discreto</Botao>
                  <Botao variante="perigo">Apagar todos os dados</Botao>
                  <Botao ocupado textoOcupado="Calculando…">
                    Calcular o imposto
                  </Botao>
                </div>
                <Dialogo
                  aberto={dialogo}
                  aoFechar={() => setDialogo(false)}
                  titulo="Apagar todos os dados deste computador?"
                  descricao="As empresas, as notas e os cálculos guardados aqui serão apagados. Não dá para desfazer."
                  alerta
                  acoes={
                    <>
                      <Botao variante="secundario" onClick={() => setDialogo(false)}>
                        Cancelar
                      </Botao>
                      <Botao variante="perigo" onClick={() => setDialogo(false)}>
                        Apagar tudo
                      </Botao>
                    </>
                  }
                />
              </div>
            ),
          },
          {
            id: 'etapas',
            rotulo: 'Etapas e arquivos',
            conteudo: (
              <div className="pilha-larga">
                <Etapa numero={1} total={3} titulo="Suas notas fiscais" estado="feita" resumo={`${lidas} notas lidas nesta vitrine`}>
                  <ZonaDeArquivos aoLer={(notas) => setLidas((n) => n + notas.length)} />
                </Etapa>
                <Etapa numero={2} total={3} titulo="Dados da empresa" estado="atual" resumo="Falta o RBT12 de fevereiro">
                  <GradeFiscal colunas={3}>
                    <CaixaFiscal rotulo="Competência" valor="02/2027" />
                    <CaixaFiscal rotulo="Receita do mês" valor={brl('32000')} numerico />
                    <CaixaFiscal rotulo={<Termo id="fator-r" />} valor={pctBR('31.25')} numerico dica="Anexo III" />
                  </GradeFiscal>
                </Etapa>
                <Etapa numero={3} total={3} titulo="Resultado" estado="pendente" resumo="Aparece depois de calcular" />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
