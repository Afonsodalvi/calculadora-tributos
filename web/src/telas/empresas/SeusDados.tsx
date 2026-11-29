// "Seus dados" panel of the Empresas screen: where the data file is, backup export and import (with a
// preview of what changes), "erase everything" after a typed confirmation, and, when the server was
// published without a token, why nothing is being saved.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { anunciar } from '../../lib/anunciar';
import { api, mensagemDoErro } from '../../lib/api';
import { formatarDocumento } from '../../lib/documento';
import { NOMES_REGIME } from '../../lib/empresas';
import { dataHoraBR, plural } from '../../lib/formato';
import type { Empresa, ImportarBackupResposta, Info } from '../../lib/tipos';
import { Aviso, Botao, CaixaFiscal, Campo, Dialogo, GradeFiscal } from '../../ui';
import { esquecerAviso, guardarAviso, lerAviso } from './avisoPendente';
import {
  CABECALHO_APAGAR,
  confirmacaoApagarValida,
  exportarBackup,
  FRASE_APAGAR,
  lerArquivoBackup,
  mensagemImportado,
  MSG_GRANDE,
  nomeDoArquivo,
  type Previa,
} from './backup';

export interface SeusDadosProps {
  empresas: Empresa[];
  pasta: string | null;
  arquivo: string | null;
  info: Info | null;
  /** saving is off (published without token) */
  desligado: boolean;
  recarregar: () => Promise<void>;
  /** everything was erased (the list screen drops its old messages) */
  aoApagarTudo?: () => void;
}

type Resultado = { tipo: 'sucesso' | 'erro'; texto: string } | null;
type PreviaOk = Extract<Previa, { ok: true }>;

const erroDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function SeusDados({ empresas, pasta, arquivo, info, desligado, recarregar, aoApagarTudo }: SeusDadosProps) {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const idFrase = `${id}-frase`;
  const [resultado, setResultado] = useState<Resultado>(() => {
    const t = lerAviso('dados');
    return t ? { tipo: 'sucesso', texto: t } : null;
  });
  const [exportando, setExportando] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [previa, setPrevia] = useState<PreviaOk | null>(null);
  const [importando, setImportando] = useState(false);
  const [erroImportar, setErroImportar] = useState<string | null>(null);
  const [apagarAberto, setApagarAberto] = useState(false);
  const [frase, setFrase] = useState('');
  const [erroFrase, setErroFrase] = useState<string | null>(null);
  const [apagando, setApagando] = useState(false);
  const [erroApagar, setErroApagar] = useState<string | null>(null);
  const [exportadoNoDialogo, setExportadoNoDialogo] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [focarTitulo, setFocarTitulo] = useState(0);

  // after "erase everything" the button that opened the dialog is disabled: focus the section title
  useEffect(() => {
    if (focarTitulo) titulo.current?.focus();
  }, [focarTitulo]);

  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 4000);
    return () => clearTimeout(t);
  }, [copiado]);

  const servidor = info?.modo === 'servidor';
  const pastaMostrada = pasta ?? info?.pastaDados ?? null;
  const podeCopiar = Boolean(pastaMostrada) && typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function';

  function mostrar(r: Resultado) {
    setResultado(r);
    if (r) anunciar(r.texto);
  }

  async function exportar(noDialogo = false): Promise<void> {
    setExportando(true);
    try {
      const nome = await exportarBackup();
      const texto = `Backup salvo como ${nome}, na pasta de downloads do navegador.`;
      if (noDialogo) {
        setExportadoNoDialogo(texto);
        anunciar(texto);
      } else mostrar({ tipo: 'sucesso', texto });
    } catch (e) {
      const texto = `Não foi possível exportar o backup: ${erroDe(e)}`;
      if (noDialogo) {
        setExportadoNoDialogo(texto);
        anunciar(texto);
      } else mostrar({ tipo: 'erro', texto });
    } finally {
      setExportando(false);
    }
  }

  async function aoEscolher(lista: FileList | null) {
    const arquivoEscolhido = lista?.[0];
    if (entrada.current) entrada.current.value = ''; // the same file can be chosen again
    if (!arquivoEscolhido) return;
    setLendo(true);
    setResultado(null);
    try {
      const p = await lerArquivoBackup(arquivoEscolhido, empresas);
      if (!p.ok) {
        mostrar({ tipo: 'erro', texto: p.erro });
        return;
      }
      setErroImportar(null);
      setPrevia(p);
    } finally {
      setLendo(false);
    }
  }

  async function importar() {
    if (!previa) return;
    setImportando(true);
    setErroImportar(null);
    try {
      const r = await api<ImportarBackupResposta>('/api/dados/backup', { method: 'POST', body: previa.dados });
      if (!r.ok) {
        setErroImportar(r.status === 413 ? MSG_GRANDE : mensagemDoErro(r));
        return;
      }
      const texto = mensagemImportado(previa.empresas, r.body?.importadas ?? previa.empresas.length);
      guardarAviso(texto, 'dados');
      await recarregar();
      setPrevia(null);
      mostrar({ tipo: 'sucesso', texto });
    } catch (e) {
      setErroImportar(erroDe(e));
    } finally {
      setImportando(false);
    }
  }

  function abrirApagar() {
    setFrase('');
    setErroFrase(null);
    setErroApagar(null);
    setExportadoNoDialogo(null);
    setApagarAberto(true);
  }

  async function apagarTudo(e: FormEvent) {
    e.preventDefault();
    if (!confirmacaoApagarValida(frase)) {
      setErroFrase(`Digite ${FRASE_APAGAR} para confirmar.`);
      document.getElementById(idFrase)?.focus();
      return;
    }
    setApagando(true);
    setErroApagar(null);
    const texto = 'Todos os dados deste computador foram apagados.';
    guardarAviso(texto, 'dados');
    try {
      const r = await api('/api/dados', { method: 'DELETE', headers: { 'x-confirmar': CABECALHO_APAGAR } });
      if (!r.ok) {
        esquecerAviso();
        setErroApagar(mensagemDoErro(r));
        return;
      }
      setApagarAberto(false);
      aoApagarTudo?.();
      mostrar({ tipo: 'sucesso', texto });
      setFocarTitulo((n) => n + 1);
      await recarregar();
    } catch (err) {
      esquecerAviso();
      setErroApagar(erroDe(err));
    } finally {
      setApagando(false);
    }
  }

  async function copiarPasta() {
    if (!pastaMostrada) return;
    try {
      await navigator.clipboard.writeText(pastaMostrada);
      setCopiado(true);
      anunciar('Caminho da pasta copiado.');
    } catch {
      mostrar({ tipo: 'erro', texto: 'O navegador não deixou copiar. Selecione o caminho e copie com o teclado.' });
    }
  }

  return (
    <section className="seus-dados" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1}>
        Seus dados
      </h2>

      {desligado ? (
        <Aviso tipo="alerta" titulo="Esta calculadora não está guardando dados">
          <p>
            Ela foi publicada na rede sem um token de acesso. Para que ninguém de fora veja as empresas e as notas, o salvamento fica desligado: as contas
            funcionam, mas o que você faz se perde ao fechar ou recarregar a página.
          </p>
          <p>
            Quem cuida do servidor pode ligar o salvamento definindo um token de acesso (a variável <code>API_TOKEN</code>) e reiniciando a calculadora. Se
            você usa a calculadora no seu próprio computador, abra pelo endereço <code>http://localhost</code> que o terminal mostra.
          </p>
        </Aviso>
      ) : (
        <>
          <p className="seus-dados-intro">
            {servidor
              ? 'As empresas, as notas lidas e os cálculos ficam guardados num arquivo no servidor onde a calculadora foi publicada, protegidos pelo token de acesso.'
              : 'As empresas, as notas lidas e os cálculos ficam guardados num arquivo aqui no seu computador. Nada disso é enviado para a internet, e trocar de navegador não faz os dados sumirem.'}
          </p>
          {pastaMostrada ? (
            <div className="pilha seus-dados-local">
              <GradeFiscal colunas={4} rotulo="Onde os dados ficam">
                <CaixaFiscal rotulo={servidor ? 'Pasta no servidor' : 'Pasta'} valor={<code className="seus-dados-caminho">{pastaMostrada}</code>} ocupa={2} />
                <CaixaFiscal rotulo="Arquivo" valor={<code className="seus-dados-caminho">{arquivo ? nomeDoArquivo(arquivo) : 'dados.db'}</code>} />
                <CaixaFiscal rotulo="Empresas" valor={String(empresas.length)} numerico />
              </GradeFiscal>
              {podeCopiar ? (
                <div className="linha-acoes">
                  <Botao variante="discreto" tamanho="pequeno" onClick={() => void copiarPasta()}>
                    Copiar o caminho da pasta
                  </Botao>
                  {copiado ? <span className="dica">Copiado.</span> : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {resultado ? (
            <Aviso tipo={resultado.tipo} className="seus-dados-resultado">
              {resultado.texto}
            </Aviso>
          ) : null}

          <div className="seus-dados-acoes">
            <div className="seus-dados-cartao">
              <h3>Cópia de segurança</h3>
              <p>Baixa um arquivo com todas as empresas e tudo o que foi salvo delas. Guarde-o num lugar seguro ou use-o para levar os dados a outro computador.</p>
              <div className="linha-acoes">
                <Botao variante="secundario" ocupado={exportando} textoOcupado="Preparando o backup…" onClick={() => void exportar()} disabled={!empresas.length}>
                  Exportar backup
                </Botao>
              </div>
              {!empresas.length ? <p className="dica">Cadastre uma empresa para ter o que exportar.</p> : null}
            </div>
            <div className="seus-dados-cartao">
              <h3>Trazer dados de um backup</h3>
              <p>Abra um arquivo exportado por esta calculadora. Antes de importar, você vê quais empresas entram e quais substituem as que já estão aqui.</p>
              <div className="linha-acoes">
                <Botao variante="secundario" ocupado={lendo} textoOcupado="Lendo o arquivo…" onClick={() => entrada.current?.click()}>
                  Importar backup
                </Botao>
              </div>
              <input
                ref={entrada}
                type="file"
                accept=".json,application/json"
                hidden
                tabIndex={-1}
                aria-hidden="true"
                data-testid="arquivo-backup"
                onChange={(e) => void aoEscolher(e.currentTarget.files)}
              />
            </div>
            <div className="seus-dados-cartao seus-dados-perigo">
              <h3>Apagar todos os dados deste computador</h3>
              <p>Apaga todas as empresas, as notas lidas e os cálculos guardados. Não dá para desfazer.</p>
              <div className="linha-acoes">
                <Botao variante="perigo" onClick={abrirApagar} disabled={!empresas.length}>
                  Apagar todos os dados
                </Botao>
              </div>
              {!empresas.length ? <p className="dica">Não há dados guardados.</p> : null}
            </div>
          </div>
        </>
      )}

      <Dialogo
        aberto={previa !== null}
        aoFechar={() => {
          if (!importando) setPrevia(null);
        }}
        titulo="Importar este backup?"
        descricao={
          previa
            ? `${previa.exportadoEm ? `Backup feito em ${dataHoraBR(previa.exportadoEm)}, com ` : 'Backup com '}${plural(previa.empresas.length, 'empresa', 'empresas')}.`
            : undefined
        }
        largura="larga"
        acoes={
          <>
            <Botao variante="secundario" onClick={() => setPrevia(null)} disabled={importando}>
              Cancelar
            </Botao>
            <Botao ocupado={importando} textoOcupado="Importando…" onClick={() => void importar()}>
              {previa?.empresas.length === 1 ? 'Importar 1 empresa' : `Importar ${previa?.empresas.length ?? 0} empresas`}
            </Botao>
          </>
        }
      >
        {previa ? (
          <div className="pilha">
            <ul className="seus-dados-previa">
              {previa.empresas.map((e, i) => (
                <li key={e.id || i}>
                  <span className="seus-dados-previa-nome">{e.nome}</span>
                  <span className="dica">
                    {[e.regime ? NOMES_REGIME[e.regime] : null, e.cnpj ? formatarDocumento(e.cnpj) : null].filter(Boolean).join(', ')}
                  </span>
                  <span className={e.substitui ? 'seus-dados-substitui' : 'dica'}>
                    {e.substitui ? `Substitui a empresa ${e.substitui.nome} deste computador.` : 'Nova neste computador.'}{' '}
                    {e.partes.length ? `Traz: ${e.partes.join(', ')}.` : 'Sem cálculos salvos.'}
                  </span>
                </li>
              ))}
            </ul>
            {previa.substituidas ? (
              <Aviso tipo="alerta" compacto>
                {previa.substituidas === 1 ? 'Uma empresa já existe' : `${previa.substituidas} empresas já existem`} aqui com o mesmo cadastro. Ao importar,{' '}
                {previa.substituidas === 1 ? 'ela é substituída' : 'elas são substituídas'} pela versão do backup, com as notas e os cálculos dele, e o que foi feito
                depois do backup se perde.
              </Aviso>
            ) : null}
            <p>As outras empresas deste computador continuam como estão.</p>
            {erroImportar ? (
              <Aviso tipo="erro" anunciar>
                {erroImportar}
              </Aviso>
            ) : null}
          </div>
        ) : null}
      </Dialogo>

      <Dialogo
        aberto={apagarAberto}
        aoFechar={() => {
          if (!apagando) setApagarAberto(false);
        }}
        alerta
        titulo="Apagar todos os dados deste computador?"
        descricao={`${plural(empresas.length, 'empresa', 'empresas')}, com as notas lidas e os cálculos guardados, ${empresas.length === 1 ? 'será apagada' : 'serão apagadas'}${arquivo ? ` do arquivo ${nomeDoArquivo(arquivo)}` : ''}. Não dá para desfazer.`}
        acoes={
          <>
            <Botao variante="secundario" onClick={() => setApagarAberto(false)} disabled={apagando}>
              Cancelar
            </Botao>
            <Botao variante="perigo" type="submit" form={`${id}-apagar`} ocupado={apagando} textoOcupado="Apagando…">
              Apagar tudo
            </Botao>
          </>
        }
      >
        <form id={`${id}-apagar`} className="pilha" onSubmit={(e) => void apagarTudo(e)} noValidate>
          <div className="pilha seus-dados-antes">
            <p>Se quiser guardar uma cópia, exporte um backup antes de apagar.</p>
            <div className="linha-acoes">
              <Botao variante="secundario" tamanho="pequeno" ocupado={exportando} textoOcupado="Preparando o backup…" onClick={() => void exportar(true)}>
                Exportar backup antes
              </Botao>
            </div>
            {exportadoNoDialogo ? <p className="dica">{exportadoNoDialogo}</p> : null}
          </div>
          <Campo
            id={idFrase}
            rotulo={
              <>
                Para confirmar, digite <strong>{FRASE_APAGAR}</strong>
              </>
            }
            value={frase}
            onChange={(e) => {
              setFrase(e.target.value);
              if (erroFrase) setErroFrase(null);
            }}
            erro={erroFrase}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
          />
          {erroApagar ? (
            <Aviso tipo="erro" anunciar>
              {erroApagar}
            </Aviso>
          ) : null}
        </form>
      </Dialogo>
    </section>
  );
}
