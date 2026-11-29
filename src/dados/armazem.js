// Local data store: companies (Empresa) and per-company screen states, in one SQLite file
// (dados.db, node:sqlite) in the user's data folder. WAL, foreign keys, secure_delete, schema
// versioned by PRAGMA user_version, prepared statements. The file is opened on first use and
// created only on the first write: reading with no file answers "no companies" and creates nothing.
// Two app instances may share the file (WAL + busy_timeout; version checks run inside
// BEGIN IMMEDIATE, so "another tab saved first" holds across processes too).
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, chmodSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ErroHttp } from '../http/roteador.js';
import { NOME_ARQUIVO } from './pasta.js';
import { FORMATO_BACKUP, VERSAO_BACKUP } from './validacao.js';

/** PRAGMA application_id of dados.db ("CTB1"): refuses to touch some other SQLite file. */
const ID_APLICACAO = 0x43544231;

/** Schema migrations; index + 1 = PRAGMA user_version after it. Append only, never edit. */
const MIGRACOES = [
  `CREATE TABLE empresas (
     id TEXT PRIMARY KEY,
     nome TEXT NOT NULL,
     cnpj TEXT,
     regime TEXT NOT NULL CHECK (regime IN ('simples', 'regular')),
     criada_em TEXT NOT NULL,
     atualizada_em TEXT NOT NULL
   ) STRICT;
   CREATE TABLE estados (
     empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
     chave TEXT NOT NULL,
     versao INTEGER NOT NULL,
     dados TEXT NOT NULL,
     atualizado_em TEXT NOT NULL,
     PRIMARY KEY (empresa_id, chave)
   ) STRICT, WITHOUT ROWID;`,
];
export const VERSAO_ESQUEMA = MIGRACOES.length;

const ordemNome = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

const empresaDe = (l) => ({ id: l.id, nome: l.nome, cnpj: l.cnpj ?? null, regime: l.regime, criadaEm: l.criada_em, atualizadaEm: l.atualizada_em });

/** SQLite failures → an ErroHttp the screen can show (where the file is and what to do). */
function traduzir(e, arquivo) {
  if (e instanceof ErroHttp) return e;
  const codigo = (e?.errcode ?? -1) & 0xff;
  if (e?.code === 'EACCES' || e?.code === 'EPERM' || codigo === 3 || codigo === 8 || codigo === 14) {
    return new ErroHttp(500, `Sem permissão para gravar os dados em ${arquivo}. Confira a pasta ou defina outra com DATA_DIR.`);
  }
  if (e?.code === 'ENOTDIR' || e?.code === 'EEXIST') {
    return new ErroHttp(500, `A pasta de dados ${arquivo.slice(0, -NOME_ARQUIVO.length - 1)} não pode ser criada: já existe um arquivo com esse nome. Defina outra pasta com DATA_DIR.`);
  }
  if (e?.code === 'ENOSPC' || codigo === 13) return new ErroHttp(507, 'O disco está cheio: libere espaço para salvar os dados.');
  if (codigo === 5 || codigo === 6) return new ErroHttp(503, 'O arquivo de dados está ocupado por outra janela da calculadora. Tente de novo em instantes.');
  if (codigo === 11 || codigo === 26) {
    return new ErroHttp(500, `O arquivo de dados ${arquivo} está danificado ou não é da calculadora. Feche a calculadora, renomeie esse arquivo e importe o último backup.`);
  }
  return e;
}

export function criarArmazem(pasta, { agora = () => new Date() } = {}) {
  const arquivo = join(pasta, NOME_ARQUIVO);
  let db = null;
  let st = null;

  function abrir(criar) {
    if (db) return true;
    if (!existsSync(arquivo)) {
      if (!criar) return false;
      mkdirSync(pasta, { recursive: true, mode: 0o700 });
    }
    const novo = !existsSync(arquivo);
    const conexao = new DatabaseSync(arquivo);
    try {
      // only the owner reads the business data (SQLite gives -wal/-shm the same mode)
      if (novo && process.platform !== 'win32') chmodSync(arquivo, 0o600);
      conexao.exec('PRAGMA busy_timeout = 5000');
      const appId = conexao.prepare('PRAGMA application_id').get().application_id;
      const versao = conexao.prepare('PRAGMA user_version').get().user_version;
      const vazio = conexao.prepare("SELECT count(*) n FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").get().n === 0;
      if (appId !== ID_APLICACAO && !(appId === 0 && versao === 0 && vazio)) {
        throw new ErroHttp(500, `O arquivo ${arquivo} não é um arquivo de dados da calculadora. Mova-o para outro lugar ou defina outra pasta com DATA_DIR.`);
      }
      if (versao > MIGRACOES.length) {
        throw new ErroHttp(500, 'Os dados salvos foram gravados por uma versão mais nova da calculadora: atualize a calculadora para abri-los.');
      }
      conexao.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
      for (let v = versao; v < MIGRACOES.length; v++) {
        conexao.exec('BEGIN IMMEDIATE');
        try {
          conexao.exec(MIGRACOES[v]);
          conexao.exec(`PRAGMA application_id = ${ID_APLICACAO}; PRAGMA user_version = ${v + 1};`);
          conexao.exec('COMMIT');
        } catch (e) { conexao.exec('ROLLBACK'); throw e; }
      }
    } catch (e) { conexao.close(); throw e; }
    db = conexao;
    const p = (sql) => db.prepare(sql);
    st = {
      listar: p('SELECT * FROM empresas'),
      obter: p('SELECT * FROM empresas WHERE id = ?'),
      inserir: p('INSERT INTO empresas (id, nome, cnpj, regime, criada_em, atualizada_em) VALUES (?, ?, ?, ?, ?, ?)'),
      substituir: p(`INSERT INTO empresas (id, nome, cnpj, regime, criada_em, atualizada_em) VALUES (?, ?, ?, ?, ?, ?)
                     ON CONFLICT (id) DO UPDATE SET nome = excluded.nome, cnpj = excluded.cnpj, regime = excluded.regime,
                       criada_em = excluded.criada_em, atualizada_em = excluded.atualizada_em`),
      alterar: p('UPDATE empresas SET nome = ?, cnpj = ?, regime = ?, atualizada_em = ? WHERE id = ?'),
      apagar: p('DELETE FROM empresas WHERE id = ?'),
      estado: p('SELECT versao, dados, atualizado_em FROM estados WHERE empresa_id = ? AND chave = ?'),
      estadosDe: p('SELECT chave, versao, dados FROM estados WHERE empresa_id = ? ORDER BY chave'),
      gravarEstado: p(`INSERT INTO estados (empresa_id, chave, versao, dados, atualizado_em) VALUES (?, ?, ?, ?, ?)
                       ON CONFLICT (empresa_id, chave) DO UPDATE SET versao = excluded.versao, dados = excluded.dados,
                         atualizado_em = excluded.atualizado_em`),
      apagarEstadosDe: p('DELETE FROM estados WHERE empresa_id = ?'),
    };
    return true;
  }

  /** Runs fn inside BEGIN IMMEDIATE (the write lock is taken before any read: no lost updates). */
  function transacao(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      if (db.isTransaction ?? true) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } }
      throw e;
    }
  }

  /** Wraps a public operation: opens the file when needed and turns SQLite errors into messages. */
  const operacao = (criar, fn, vazio) => (...a) => {
    try {
      if (!abrir(criar)) return vazio?.(...a);
      return fn(...a);
    } catch (e) { throw traduzir(e, arquivo); }
  };

  const ordenar = (lista) => lista.sort((a, b) => ordemNome.compare(a.nome, b.nome) || (a.id < b.id ? -1 : 1));

  return {
    pasta,
    arquivo,

    listarEmpresas: operacao(false, () => ordenar(st.listar.all().map(empresaDe)), () => []),

    obterEmpresa: operacao(false, (id) => { const l = st.obter.get(id); return l ? empresaDe(l) : null; }, () => null),

    criarEmpresa: operacao(true, ({ nome, cnpj, regime }) => {
      const quando = agora().toISOString();
      const e = { id: randomUUID(), nome, cnpj: cnpj ?? null, regime, criadaEm: quando, atualizadaEm: quando };
      st.inserir.run(e.id, e.nome, e.cnpj, e.regime, e.criadaEm, e.atualizadaEm);
      return e;
    }),

    /** Applies the given fields; null when the company does not exist. */
    alterarEmpresa: operacao(false, (id, mudancas) => transacao(() => {
      const l = st.obter.get(id);
      if (!l) return null;
      const e = { ...empresaDe(l), ...mudancas, atualizadaEm: agora().toISOString() };
      st.alterar.run(e.nome, e.cnpj, e.regime, e.atualizadaEm, id);
      return e;
    }), () => null),

    /** true when it existed (its states go with it). */
    apagarEmpresa: operacao(false, (id) => transacao(() => {
      st.apagarEstadosDe.run(id);
      return Number(st.apagar.run(id).changes) > 0;
    }), () => false),

    /** { versao, dados, atualizadoEm } or null (no company or no state under that key). */
    lerEstado: operacao(false, (id, chave) => {
      const l = st.estado.get(id, chave);
      return l ? { versao: Number(l.versao), dados: JSON.parse(l.dados), atualizadoEm: l.atualizado_em } : null;
    }, () => null),

    /**
     * Saves a state. versaoLida (when not null) must equal the stored version (0 = never saved):
     * otherwise { conflito: { versao, atualizadoEm } }. Returns { versao, atualizadoEm }, or null
     * when the company does not exist.
     */
    gravarEstado: operacao(false, (id, chave, dados, versaoLida) => transacao(() => {
      if (!st.obter.get(id)) return null;
      const atual = st.estado.get(id, chave);
      const versao = atual ? Number(atual.versao) : 0;
      if (versaoLida != null && versaoLida !== versao) return { conflito: { versao, atualizadoEm: atual?.atualizado_em ?? null } };
      const atualizadoEm = agora().toISOString();
      st.gravarEstado.run(id, chave, versao + 1, JSON.stringify(dados), atualizadoEm);
      return { versao: versao + 1, atualizadoEm };
    }), () => null),

    exportar: operacao(false, () => ({
      formato: FORMATO_BACKUP,
      versao: VERSAO_BACKUP,
      exportadoEm: agora().toISOString(),
      empresas: ordenar(st.listar.all().map(empresaDe)).map((e) => {
        const estados = {};
        for (const l of st.estadosDe.all(e.id)) estados[l.chave] = JSON.parse(l.dados);
        return { ...e, estados };
      }),
    }), () => ({ formato: FORMATO_BACKUP, versao: VERSAO_BACKUP, exportadoEm: agora().toISOString(), empresas: [] })),

    /**
     * Imports validated companies (validarBackup), replacing each one by id with its states.
     * State versions continue from the stored ones, so a tab still holding the old data gets 409.
     */
    importar: operacao(true, (empresas) => transacao(() => {
      const quando = agora().toISOString();
      for (const e of empresas) {
        const anteriores = new Map(st.estadosDe.all(e.id).map((l) => [l.chave, Number(l.versao)]));
        st.substituir.run(e.id, e.nome, e.cnpj, e.regime, e.criadaEm, e.atualizadaEm);
        st.apagarEstadosDe.run(e.id);
        for (const [chave, dados] of Object.entries(e.estados)) {
          st.gravarEstado.run(e.id, chave, (anteriores.get(chave) ?? 0) + 1, JSON.stringify(dados), quando);
        }
      }
      return empresas.length;
    })),

    /** Erases every company and state, and rewrites the file so the old content is gone from disk. */
    apagarTudo: operacao(false, () => {
      transacao(() => { db.exec('DELETE FROM estados; DELETE FROM empresas;'); });
      db.exec('VACUUM');
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    }, () => undefined),

    fechar() {
      if (!db) return;
      try { db.exec('PRAGMA optimize'); } catch { /* best effort */ }
      db.close();
      db = null;
      st = null;
    },
  };
}
