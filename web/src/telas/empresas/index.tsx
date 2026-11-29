// Tela "Empresas" (#/empresas): the companies registered on this computer (create, edit, switch,
// delete with a dialog that says what is lost) and the "Seus dados" panel (where the file is,
// backup export/import, erase everything, why saving is off on a server published without token).
import { useEffect, useId, useRef, useState } from 'react';
import { FormularioEmpresa } from '../../app/FormularioEmpresa';
import { anunciar } from '../../lib/anunciar';
import { formatarDocumento } from '../../lib/documento';
import { NOMES_REGIME, useEmpresas } from '../../lib/empresas';
import { dataLocalBR } from '../../lib/formato';
import { useInfo } from '../../lib/info';
import { hrefDe } from '../../lib/rota';
import type { Empresa } from '../../lib/tipos';
import { Aviso, Botao, BotaoLink, CabecalhoTela, Carregando, Dialogo, EstadoVazio, Tabela, type ColunaTabela } from '../../ui';
import { esquecerAviso, guardarAviso, lerAviso } from './avisoPendente';
import { dadosDesligados, exportarBackup } from './backup';
import { SeusDados } from './SeusDados';
import './empresas.css';

type Janela = { tipo: 'nova' } | { tipo: 'editar'; empresa: Empresa } | { tipo: 'apagar'; empresa: Empresa } | null;

const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export default function TelaEmpresas() {
  const { carregando, erro, empresas, atual, pasta, arquivo, escolher, criar, atualizar, excluir, recarregar } = useEmpresas();
  const info = useInfo();
  const id = useId();
  const tituloLista = useRef<HTMLHeadingElement>(null);
  const [aviso, setAviso] = useState<string | null>(() => lerAviso('lista'));
  const [janela, setJanela] = useState<Janela>(null);
  const [apagando, setApagando] = useState(false);
  const [erroApagar, setErroApagar] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [exportado, setExportado] = useState<string | null>(null);
  const [focarLista, setFocarLista] = useState(0);

  // the message was shown by this mount; forget it so it does not come back later
  useEffect(() => {
    esquecerAviso();
    return esquecerAviso;
  }, []);
  useEffect(() => {
    if (focarLista) tituloLista.current?.focus();
  }, [focarLista]);

  const desligado = dadosDesligados(info, erro);

  function avisar(texto: string) {
    setAviso(texto);
    anunciar(texto);
  }

  function usar(e: Empresa) {
    const texto = `Agora você está trabalhando com ${e.nome}.`;
    guardarAviso(texto, 'lista'); // kept for a remount (the shell mounts this screen once; tests may remount it per company)
    escolher(e.id);
    avisar(texto);
    setFocarLista((n) => n + 1);
  }

  function abrirApagar(e: Empresa) {
    setErroApagar(null);
    setExportado(null);
    setJanela({ tipo: 'apagar', empresa: e });
  }

  async function apagar(e: Empresa) {
    setApagando(true);
    setErroApagar(null);
    const texto = `${e.nome} foi apagada deste computador.`;
    guardarAviso(texto, 'lista');
    try {
      await excluir(e.id);
      setJanela(null);
      avisar(texto);
      setFocarLista((n) => n + 1);
    } catch (err) {
      esquecerAviso();
      setErroApagar(erroDe(err));
    } finally {
      setApagando(false);
    }
  }

  async function exportarAntes() {
    setExportando(true);
    try {
      const nome = await exportarBackup();
      setExportado(`Backup salvo como ${nome}, na pasta de downloads do navegador.`);
      anunciar(`Backup salvo como ${nome}.`);
    } catch (err) {
      setExportado(`Não foi possível exportar o backup: ${erroDe(err)}`);
    } finally {
      setExportando(false);
    }
  }

  const colunas: ColunaTabela<Empresa>[] = [
    {
      id: 'nome',
      titulo: 'Empresa',
      principal: true,
      celula: (e) => (
        <span className="empresa-nome">
          <span>{e.nome}</span>
          {e.id === atual?.id ? <span className="selo-em-uso">Em uso</span> : null}
        </span>
      ),
      ordenar: (e) => e.nome,
    },
    {
      id: 'documento',
      titulo: 'CNPJ ou CPF',
      celula: (e) => (e.cnpj ? <span className="numero">{formatarDocumento(e.cnpj)}</span> : <span className="dica">não informado</span>),
      ordenar: (e) => e.cnpj ?? '',
    },
    { id: 'regime', titulo: 'Regime', celula: (e) => NOMES_REGIME[e.regime], ordenar: (e) => NOMES_REGIME[e.regime] },
    { id: 'criada', titulo: 'Cadastrada em', celula: (e) => <span className="numero">{dataLocalBR(e.criadaEm)}</span>, ordenar: (e) => e.criadaEm },
    {
      id: 'acoes',
      titulo: 'Ações',
      tituloOculto: true,
      celula: (e) => (
        <div className="empresa-acoes nao-imprimir">
          {e.id === atual?.id ? (
            <BotaoLink tamanho="pequeno" href={hrefDe(e.regime)}>
              {'Ir para o cálculo '}
              <span className="sr-only">{`de ${e.nome}`}</span>
            </BotaoLink>
          ) : (
            <Botao variante="secundario" tamanho="pequeno" onClick={() => usar(e)}>
              {'Usar esta empresa '}
              <span className="sr-only">{e.nome}</span>
            </Botao>
          )}
          <Botao variante="discreto" tamanho="pequeno" onClick={() => setJanela({ tipo: 'editar', empresa: e })}>
            {'Editar '}
            <span className="sr-only">{e.nome}</span>
          </Botao>
          <Botao variante="discreto" tamanho="pequeno" className="empresa-apagar" onClick={() => abrirApagar(e)}>
            {'Apagar '}
            <span className="sr-only">{e.nome}</span>
          </Botao>
        </div>
      ),
    },
  ];

  let lista;
  if (carregando) lista = <Carregando>Abrindo as empresas…</Carregando>;
  else if (desligado) lista = <p className="dica">Sem salvamento ligado, não há empresas guardadas. Veja o motivo em Seus dados, logo abaixo.</p>;
  else if (erro && !empresas.length) {
    lista = (
      <Aviso
        tipo="erro"
        titulo="Não foi possível abrir a lista de empresas."
        acoes={
          <Botao variante="secundario" onClick={() => void recarregar()}>
            Tentar de novo
          </Botao>
        }
      >
        {erro}
      </Aviso>
    );
  } else if (!empresas.length) {
    lista = (
      <EstadoVazio
        titulo="Nenhuma empresa cadastrada"
        acao={
          <Botao onClick={() => setJanela({ tipo: 'nova' })}>Cadastrar uma empresa</Botao>
        }
      >
        Cadastre a empresa para começar a calcular, ou traga as empresas de outro computador com Importar backup, em Seus dados.
      </EstadoVazio>
    );
  } else {
    lista = (
      <Tabela
        className="empresas-tabela"
        legenda="Empresas cadastradas neste computador"
        linhas={empresas}
        chave={(e) => e.id}
        classeLinha={(e) => (e.id === atual?.id ? 'empresa-em-uso' : undefined)}
        colunas={colunas}
      />
    );
  }

  const alvo = janela?.tipo === 'apagar' ? janela.empresa : null;
  const outra = alvo && alvo.id === atual?.id ? empresas.find((e) => e.id !== alvo.id) : null;

  return (
    <div className="tela empresas">
      <CabecalhoTela
        titulo="Empresas"
        acoes={
          !desligado && !carregando ? (
            <Botao onClick={() => setJanela({ tipo: 'nova' })}>Nova empresa</Botao>
          ) : undefined
        }
      >
        As empresas cadastradas neste computador, onde os dados ficam guardados e as cópias de segurança.
      </CabecalhoTela>

      <section className="pilha" aria-labelledby={`${id}-lista`}>
        <h2 id={`${id}-lista`} ref={tituloLista} tabIndex={-1}>
          Empresas cadastradas
        </h2>
        {aviso ? <Aviso tipo="sucesso">{aviso}</Aviso> : null}
        {lista}
      </section>

      <SeusDados empresas={empresas} pasta={pasta} arquivo={arquivo} info={info} desligado={desligado} recarregar={recarregar} aoApagarTudo={() => setAviso(null)} />

      <Dialogo aberto={janela?.tipo === 'nova'} aoFechar={() => setJanela(null)} titulo="Nova empresa" descricao="Os dados de cada empresa ficam separados. A nova empresa passa a ser a empresa em uso.">
        <FormularioEmpresa
          textoEnviar="Cadastrar empresa"
          aoEnviar={async (d) => {
            const texto = `${d.nome} foi cadastrada e é a empresa em uso agora.`;
            guardarAviso(texto, 'lista'); // creating also switches to the new company (remount)
            try {
              await criar(d);
            } catch (err) {
              esquecerAviso();
              throw err;
            }
            setJanela(null);
            avisar(texto);
            setFocarLista((n) => n + 1);
          }}
          acoes={
            <Botao variante="secundario" onClick={() => setJanela(null)}>
              Cancelar
            </Botao>
          }
        />
      </Dialogo>

      <Dialogo
        aberto={janela?.tipo === 'editar'}
        aoFechar={() => setJanela(null)}
        titulo={janela?.tipo === 'editar' ? `Editar ${janela.empresa.nome}` : 'Editar empresa'}
        descricao="Mudar o regime não apaga nada: o que foi salvo no outro regime continua guardado."
      >
        {janela?.tipo === 'editar' ? (
          <FormularioEmpresa
            inicial={janela.empresa}
            textoEnviar="Salvar alterações"
            aoEnviar={async (d) => {
              await atualizar(janela.empresa.id, d);
              setJanela(null);
              avisar(`Cadastro de ${d.nome} salvo.`);
            }}
            acoes={
              <Botao variante="secundario" onClick={() => setJanela(null)}>
                Cancelar
              </Botao>
            }
          />
        ) : null}
      </Dialogo>

      <Dialogo
        aberto={alvo !== null}
        aoFechar={() => {
          if (!apagando) setJanela(null);
        }}
        alerta
        titulo={alvo ? `Apagar ${alvo.nome}?` : 'Apagar empresa?'}
        descricao="Isto apaga deste computador o cadastro da empresa e tudo o que foi salvo dela: as notas lidas, as escolhas e os cálculos do Simples Nacional e do regime regular, e o resumo dos meses. Não dá para desfazer."
        acoes={
          <>
            <Botao variante="secundario" onClick={() => setJanela(null)} disabled={apagando}>
              Cancelar
            </Botao>
            <Botao variante="perigo" ocupado={apagando} textoOcupado="Apagando…" onClick={() => alvo && void apagar(alvo)}>
              Apagar a empresa
            </Botao>
          </>
        }
      >
        {alvo ? (
          <div className="pilha">
            {alvo.id === atual?.id ? (
              <p>
                Ela é a empresa em uso agora.{' '}
                {outra ? `Depois de apagar, a calculadora passa para ${outra.nome}.` : 'Depois de apagar, a calculadora pede o cadastro de uma empresa.'}
              </p>
            ) : null}
            <p>As outras empresas não mudam. Para guardar uma cópia antes, exporte um backup.</p>
            <div className="linha-acoes">
              <Botao variante="secundario" tamanho="pequeno" ocupado={exportando} textoOcupado="Preparando o backup…" onClick={() => void exportarAntes()}>
                Exportar backup antes
              </Botao>
            </div>
            {exportado ? <p className="dica">{exportado}</p> : null}
            {erroApagar ? (
              <Aviso tipo="erro" anunciar>
                {erroApagar}
              </Aviso>
            ) : null}
          </div>
        ) : null}
      </Dialogo>
    </div>
  );
}
