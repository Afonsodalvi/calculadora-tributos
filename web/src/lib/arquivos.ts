// Files chosen or dropped by the person → the invoice files to send: PDFs and XMLs as they are,
// the XML/PDF entries of a .zip (city-hall and SEFAZ portals export like that), and every file of
// a dropped folder. Unzipping runs here, synchronously (fflate's async mode needs blob: workers,
// which the page CSP blocks), with limits against zip bombs.

export const EXTENSOES_NOTA = ['.xml', '.pdf'] as const;
export const ACEITAR = '.pdf,.xml,.zip,application/pdf,text/xml,application/xml,application/zip';
/** The server accepts 2 MB per file (XML ≤ 1 MB). */
export const LIMITE_ARQUIVO = 2 * 1024 * 1024;
export const MSG_ARQUIVO_GRANDE = 'Arquivo maior que 2 MB: grande demais para uma nota.';
export const MSG_ZIP_INDISPONIVEL = 'Não foi possível abrir arquivos ZIP agora: a calculadora pode ter sido fechada ou atualizada. Recarregue a página e tente de novo.';
export const LIMITE_ZIP_TOTAL = 300 * 1024 * 1024;
export const LIMITE_ZIP_ENTRADAS = 20000;

export interface ArquivoIgnorado {
  nome: string;
  motivo: string;
}

const extensao = (nome: string): string => /\.[^./\\]+$/.exec(nome.toLowerCase())?.[0] ?? '';
export const ehNota = (nome: string): boolean => (EXTENSOES_NOTA as readonly string[]).includes(extensao(nome));
export const ehZip = (nome: string): boolean => extensao(nome) === '.zip';
const tipoPorExtensao = (nome: string): string => (extensao(nome) === '.pdf' ? 'application/pdf' : 'application/xml');
/** Last part of a path inside a zip ("2026/nov/nota 1.xml" → "nota 1.xml"). */
const nomeBase = (caminho: string): string => caminho.split(/[\\/]/).pop() ?? caminho;

/** Files taken out of a zip → "notas-novembro.zip: 2026/nov/nota 1.xml", for messages. */
const origens = new WeakMap<File, string>();
/** Name of a file for messages: with the zip and the path inside it when it came from a zip. */
export const nomeDeOrigem = (f: File): string => origens.get(f) ?? f.name;

/** Reads the XML and PDF entries of a zip. Folders inside it are fine; other files are listed as ignored. */
export async function abrirZip(zip: File): Promise<{ arquivos: File[]; ignorados: ArquivoIgnorado[] }> {
  const ignorados: ArquivoIgnorado[] = [];
  let dados: Uint8Array;
  try {
    dados = new Uint8Array(await zip.arrayBuffer());
  } catch {
    return { arquivos: [], ignorados: [{ nome: zip.name, motivo: 'Não foi possível abrir o arquivo ZIP.' }] };
  }
  let total = 0;
  let entradas = 0;
  let conteudo: Record<string, Uint8Array>;
  let unzipSync: typeof import('fflate').unzipSync;
  try {
    // loaded only when a zip arrives (keeps it out of the first page load); the piece may fail to
    // load (calculator closed, or updated with this page open): say so instead of stopping in silence
    ({ unzipSync } = await import('fflate'));
  } catch {
    return { arquivos: [], ignorados: [{ nome: zip.name, motivo: MSG_ZIP_INDISPONIVEL }] };
  }
  try {
    conteudo = unzipSync(dados, {
      filter(f) {
        entradas++;
        if (f.name.endsWith('/') || nomeBase(f.name).startsWith('.') || f.name.startsWith('__MACOSX/')) return false;
        if (entradas > LIMITE_ZIP_ENTRADAS) return false;
        if (!ehNota(f.name)) {
          ignorados.push({ nome: `${zip.name}: ${f.name}`, motivo: 'Não é XML nem PDF de nota.' });
          return false;
        }
        if (f.originalSize > LIMITE_ARQUIVO) {
          ignorados.push({ nome: `${zip.name}: ${f.name}`, motivo: MSG_ARQUIVO_GRANDE });
          return false;
        }
        total += f.originalSize;
        if (total > LIMITE_ZIP_TOTAL) {
          ignorados.push({ nome: `${zip.name}: ${f.name}`, motivo: 'O ZIP passou de 300 MB descompactado: envie em partes.' });
          return false;
        }
        return true;
      },
    });
  } catch {
    return { arquivos: [], ignorados: [{ nome: zip.name, motivo: 'O arquivo ZIP está danificado ou usa um formato que não conseguimos abrir.' }] };
  }
  if (entradas > LIMITE_ZIP_ENTRADAS) ignorados.push({ nome: zip.name, motivo: `O ZIP tem mais de ${LIMITE_ZIP_ENTRADAS} arquivos; só os primeiros foram lidos.` });
  const arquivos = Object.entries(conteudo)
    .filter(([, bytes]) => bytes.length <= LIMITE_ARQUIVO)
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    .map(([nome, bytes]) => {
      const f = new File([bytes as BlobPart], nomeBase(nome), { type: tipoPorExtensao(nome) });
      origens.set(f, `${zip.name}: ${nome}`);
      return f;
    });
  return { arquivos, ignorados };
}

/** Expands the files chosen or dropped: zips opened, non-invoice files listed as ignored. */
export async function expandirArquivos(lista: File[]): Promise<{ arquivos: File[]; ignorados: ArquivoIgnorado[] }> {
  const arquivos: File[] = [];
  const ignorados: ArquivoIgnorado[] = [];
  for (const f of lista) {
    if (ehZip(f.name)) {
      const z = await abrirZip(f);
      arquivos.push(...z.arquivos);
      ignorados.push(...z.ignorados);
    } else if (ehNota(f.name)) {
      // the same limit as inside a zip (the server would answer 413 with "send fewer notes")
      if (f.size > LIMITE_ARQUIVO) ignorados.push({ nome: f.name, motivo: MSG_ARQUIVO_GRANDE });
      else arquivos.push(f);
    } else if (!nomeBase(f.name).startsWith('.')) {
      ignorados.push({ nome: f.name, motivo: 'Não é XML, PDF nem ZIP de notas.' });
    }
  }
  return { arquivos, ignorados };
}

// ── Dropped folders (DataTransferItem.webkitGetAsEntry) ─────────────────────

interface EntradaArquivo {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, erro?: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (e: EntradaArquivo[]) => void, erro?: (e: unknown) => void) => void };
}

async function lerEntrada(entrada: EntradaArquivo, saida: File[], profundidade = 0): Promise<void> {
  if (profundidade > 20) return;
  if (entrada.isFile && entrada.file) {
    const f = await new Promise<File | null>((ok) => entrada.file?.(ok, () => ok(null)));
    if (f) saida.push(f);
    return;
  }
  if (entrada.isDirectory && entrada.createReader) {
    const leitor = entrada.createReader();
    // readEntries answers in pages (100 in Chrome) until an empty page
    for (;;) {
      const pagina = await new Promise<EntradaArquivo[]>((ok) => leitor.readEntries(ok, () => ok([])));
      if (!pagina.length) break;
      for (const e of pagina) await lerEntrada(e, saida, profundidade + 1);
    }
  }
}

/** Files of a drop, including the files inside dropped folders. */
export async function arquivosDoArraste(dt: DataTransfer): Promise<File[]> {
  const itens = [...(dt.items ?? [])].filter((i) => i.kind === 'file');
  const entradas = itens.map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => EntradaArquivo | null }).webkitGetAsEntry?.() ?? null);
  if (!entradas.length || entradas.some((e) => e == null)) return [...(dt.files ?? [])];
  const saida: File[] = [];
  for (const e of entradas) if (e) await lerEntrada(e, saida);
  return saida;
}
