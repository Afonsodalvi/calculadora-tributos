// Backups of the calculator (GET/POST /api/dados/backup) and "erase everything" (DELETE /api/dados).
// Reading the chosen file here gives a preview of what importing it will do (which companies come
// in, which ones replace a company with the same id) before anything is sent. The server validates
// the whole file again (src/dados/validacao.js) and answers each problem in plain Portuguese.
import { apiArquivo } from '../../lib/api';
import { baixarArquivo } from '../../lib/csv';
import { hoje } from '../../lib/datas';
import type { Empresa, Info, Regime } from '../../lib/tipos';

/** Saving is off: /api/info says so, or the data routes answered 403 naming API_TOKEN (src/app.js). */
export const dadosDesligados = (info: Pick<Info, 'dadosSalvos'> | null, erroLista: string | null): boolean =>
  info?.dadosSalvos === false || (!!erroLista && /API_TOKEN/.test(erroLista));

export const FORMATO_BACKUP = 'calculadora-tributos-backup';
export const VERSAO_BACKUP = 1;
/** Body limit of the data routes (src/dados/modulo.js LIMITE_DADOS). */
export const LIMITE_BACKUP = 16 * 1024 * 1024;
/** What the person types to erase everything; sent as the header x-confirmar: apagar-tudo. */
export const FRASE_APAGAR = 'apagar tudo';
export const CABECALHO_APAGAR = 'apagar-tudo';

export const MSG_NAO_E_BACKUP = 'Este arquivo não é um backup da calculadora de tributos. Escolha o arquivo .json baixado em "Exportar backup".';
export const MSG_GRANDE = 'Este arquivo passa de 16 MB, o tamanho máximo de um backup que a calculadora aceita de uma vez.';
export const MSG_VERSAO_NOVA = 'Este backup foi feito por uma versão mais nova da calculadora: atualize a calculadora para importá-lo.';
export const MSG_SEM_EMPRESAS = 'Este backup não tem nenhuma empresa: não há nada para importar.';

/** Saved parts of a company, by state key, as the person knows them. */
const PARTES: Record<string, string> = { simples: 'Simples Nacional', regular: 'regime regular', meses: 'meses', preferencias: 'preferências' };

export interface EmpresaDoBackup {
  id: string;
  nome: string;
  cnpj: string | null;
  regime: Regime | null;
  /** what was saved for it ("Simples Nacional", "regime regular") */
  partes: string[];
  /** company already on this computer with the same id: it will be replaced */
  substitui: Empresa | null;
}

export type Previa =
  | { ok: true; exportadoEm: string | null; empresas: EmpresaDoBackup[]; substituidas: number; dados: unknown }
  | { ok: false; erro: string };

const ehObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Reads a backup file's text and says what importing it will do. */
export function lerPrevia(texto: string, atuais: Empresa[]): Previa {
  let dados: unknown;
  try {
    dados = JSON.parse(texto.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, erro: MSG_NAO_E_BACKUP };
  }
  if (!ehObjeto(dados) || dados.formato !== FORMATO_BACKUP) return { ok: false, erro: MSG_NAO_E_BACKUP };
  if (typeof dados.versao === 'number' && dados.versao > VERSAO_BACKUP) return { ok: false, erro: MSG_VERSAO_NOVA };
  if (!Array.isArray(dados.empresas)) return { ok: false, erro: 'O backup está incompleto: falta a lista de empresas.' };
  if (!dados.empresas.length) return { ok: false, erro: MSG_SEM_EMPRESAS };
  const porId = new Map(atuais.map((e) => [e.id.toLowerCase(), e]));
  const empresas = dados.empresas.map<EmpresaDoBackup>((e, i) => {
    const x = ehObjeto(e) ? e : {};
    const id = typeof x.id === 'string' ? x.id.toLowerCase() : '';
    const nome = typeof x.nome === 'string' && x.nome.trim() ? x.nome.trim().replace(/\s+/g, ' ') : `Empresa ${i + 1} (sem nome)`;
    return {
      id,
      nome,
      cnpj: typeof x.cnpj === 'string' && x.cnpj ? x.cnpj : null,
      regime: x.regime === 'simples' || x.regime === 'regular' ? x.regime : null,
      partes: ehObjeto(x.estados) ? Object.keys(x.estados).map((k) => PARTES[k] ?? k) : [],
      substitui: (id && porId.get(id)) || null,
    };
  });
  return {
    ok: true,
    exportadoEm: typeof dados.exportadoEm === 'string' ? dados.exportadoEm : null,
    empresas,
    substituidas: empresas.filter((e) => e.substitui).length,
    dados,
  };
}

/** Reads a chosen file (size first, so a huge file is never loaded). */
export async function lerArquivoBackup(arquivo: File, atuais: Empresa[]): Promise<Previa> {
  if (arquivo.size > LIMITE_BACKUP) return { ok: false, erro: MSG_GRANDE };
  let texto: string;
  try {
    texto = await arquivo.text();
  } catch {
    return { ok: false, erro: 'Não foi possível abrir este arquivo. Confira se ele ainda existe e tente de novo.' };
  }
  return lerPrevia(texto, atuais);
}

/** "A", "A e B", "A, B e C". */
export function listaNomes(nomes: string[]): string {
  if (nomes.length <= 1) return nomes[0] ?? '';
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/** Message after a successful import. */
export function mensagemImportado(empresas: EmpresaDoBackup[], importadas: number): string {
  const nomes = listaNomes(empresas.map((e) => e.nome));
  const base = `Backup importado: ${importadas === 1 ? '1 empresa' : `${importadas} empresas`} (${nomes}).`;
  const s = empresas.filter((e) => e.substitui).length;
  if (!s) return base;
  return `${base} ${s === 1 ? (importadas === 1 ? 'Ela substituiu' : 'Uma delas substituiu') : `${s} delas substituíram`} o cadastro que já existia aqui.`;
}

/** The person typed the confirmation phrase (case, spaces and a hyphen do not matter). */
export const confirmacaoApagarValida = (t: string): boolean => t.trim().toLowerCase().replace(/[\s-]+/g, ' ') === FRASE_APAGAR;

/** Downloads the backup of every company; returns the file name. */
export async function exportarBackup(): Promise<string> {
  const { blob, nome } = await apiArquivo('/api/dados/backup');
  const arquivo = nome ?? `calculadora-tributos-backup-${hoje()}.json`;
  baixarArquivo(arquivo, blob);
  return arquivo;
}

/** Last part of a path ("/a/b/dados.db" → "dados.db", Windows paths too). */
export const nomeDoArquivo = (caminho: string): string => caminho.split(/[\\/]/).filter(Boolean).pop() ?? caminho;
