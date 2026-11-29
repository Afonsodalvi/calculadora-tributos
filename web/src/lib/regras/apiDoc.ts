// The call of one route of /api/openapi.json, for the API page: method, path, example body and a
// curl line. Port of the old page's api-doc.js (EXEMPLOS + montarChamada), now also writing the
// required header parameters: the curl line carries only real examples (EXEMPLOS below, then the
// document's own); a value the document does not give
// stays a visible placeholder (<nome>, {nome}) and a body without a complete example goes in a
// file (--data-binary @corpo.json), never a schema skeleton with type names as values.
import type { OpenApiDoc, OpenApiOperacao, OpenApiParametro, OpenApiSchema } from '../tipos';

/** Operation of the page's main example (the same one as in the README). */
export const OPERACAO_EXEMPLO = '{"id":"1","versao":"1.0.0","dhFatoGerador":"2026-03-10T10:00:00-03:00","municipio":4314902,"uf":"RS","itens":[{"numero":1,"ncm":"10063021","cst":"000","cClassTrib":"000001","baseCalculo":100.00}]}';

export interface ExemploRota {
  /** JSON text of the body */
  corpo?: string;
  /** path/query values */
  parametros?: Record<string, string>;
  /** body sent from a file, with `dica` saying what goes in it */
  arquivo?: string;
  dica?: string;
  cabecalhos?: Record<string, string>;
}

/**
 * Examples for operations whose entry in docs/openapi.json has none that works (the official
 * contracts come from the Receita's springdoc export). They win over the document.
 * Key: "MÉTODO /caminho" as in the document.
 */
export const EXEMPLOS: Record<string, ExemploRota> = {
  'POST /calculadora/regime-geral': { corpo: OPERACAO_EXEMPLO },
  'POST /calculadora/observabilidade/regime-geral': { corpo: OPERACAO_EXEMPLO },
  'POST /calculadora/pedagio': { corpo: '{"dataHoraEmissao":"2026-10-20T10:00:00-03:00","codigoMunicipioOrigem":4314902,"ufMunicipioOrigem":"RS","cst":"000","cClassTrib":"000001","baseCalculo":200.00,"trechos":[{"numero":1,"municipio":4314902,"uf":"RS","extensao":10}]}' },
  // official vector SimplesNacionalControllerTest:40 (2027, NF-e, Anexo I)
  'POST /calculadora/observabilidade/simples-nacional': { corpo: '{"id":"507f1f77bcf86cd799439011","versao":"2.0.0","data":"2027-03-15","tpDoc":"55","CRT":"1","itens":[{"numero":1,"cAtivSN":"01","cClassTrib":"000001","baseCalculo":"950.00","valorImpostoSeletivo":"50.00","pIBSSN":"1.25","pCBSSN":"2.75"}]}' },
  'GET /calculadora/observabilidade/erros': { parametros: { codigo: 'REG-001' } },
  'GET /calculadora/observabilidade/simples-nacional/erros': { parametros: { codigo: 'VSN-018' } },
  // the Simples activity tables start in 2027: the upstream example date (2026-01-01) lists nothing
  'GET /calculadora/simples-nacional/atividades': { parametros: { data: '2027-01-01' } },
  'GET /calculadora/simples-nacional/atividades/{codigo}': { parametros: { data: '2027-01-01' } },
  'POST /calculadora/xml/generate': { arquivo: 'roc.json', dica: 'roc.json = a resposta de POST /calculadora/regime-geral.' },
  'POST /calculadora/xml/validate': { arquivo: 'grupo.xml', dica: 'grupo.xml = o XML a validar (subtipo=grupo: só o grupo IBSCBS; subtipo=nota: a nota inteira).' },
  'POST /notas': { arquivo: 'nota.xml', cabecalhos: { 'x-filename': 'nota.xml' }, dica: 'nota.xml = o XML da nota (ou o PDF do DANFSe). A resposta traz o campo "nota".' },
  'POST /regime-regular/preparar': { arquivo: 'notas.json', dica: 'notas.json = {"notas":[…]} com o campo "nota" de cada resposta de POST /notas (não a resposta inteira).' },
  // the command lines already save the PDF (-o / -OutFile): the hint also serves the "Executar aqui" form
  'POST /danfse': { arquivo: 'nfse.xml', dica: 'nfse.xml = o XML da NFS-e (padrão nacional). A resposta é o PDF do DANFSe.' },
  'POST /dados/backup': { arquivo: 'backup.json', dica: 'backup.json = o arquivo baixado em GET /dados/backup.' },
};

/** Shell single quotes. */
export const aspas = (s: unknown): string => `'${String(s).replace(/'/g, `'\\''`)}'`;
const ARQUIVO_POR_TIPO: Record<string, string> = { 'application/json': 'corpo.json', 'application/xml': 'arquivo.xml', 'text/xml': 'arquivo.xml' };

export interface Chamada {
  curl: string;
  /** example body text, or null */
  corpo: string | null;
  /** field skeleton (only to show the shape; never sent) */
  esquema: unknown;
  /** no placeholder and no file to fill: runs as it is */
  executavel: boolean;
  dica: string | null;
  /** the command has a visible placeholder (< > or { }) to replace */
  marcadores: boolean;
  /** file the command sends with @ (curl) or -InFile (PowerShell), or null */
  arquivo: string | null;
}

const SEM = Symbol('sem exemplo');
type Talvez = unknown | typeof SEM;

/**
 * The call of one operation: { curl, corpo (example text or null), esquema (field skeleton, only
 * to show the shape), executavel (no placeholder and no file to fill), dica }.
 */
export function montarChamada(doc: OpenApiDoc, base: string, path: string, metodo: string, op: OpenApiOperacao, { auth = '' }: { auth?: string } = {}): Chamada {
  const resolver = (ref: OpenApiSchema | undefined): OpenApiSchema | undefined => (ref?.$ref ? doc.components?.schemas?.[ref.$ref.split('/').pop() ?? ''] : ref);
  const extra: ExemploRota = EXEMPLOS[`${metodo} ${path}`] ?? {};

  /** Complete example built only from the document's examples (every field has one), else SEM. */
  function exemploCompleto(schema: OpenApiSchema | undefined, prof = 0): Talvez {
    const s = resolver(schema);
    if (!s || prof > 10) return SEM;
    if (s.example !== undefined) return s.example;
    if (Array.isArray(s.examples) && s.examples.length) return s.examples[0];
    if (s.properties) {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(s.properties)) {
        const x = exemploCompleto(v, prof + 1);
        if (x === SEM) return SEM;
        o[k] = x;
      }
      return o;
    }
    if (s.type === 'array' || s.items) {
      const x = exemploCompleto(s.items, prof + 1);
      return x === SEM ? SEM : [x];
    }
    return SEM;
  }
  /** Field names with their types: shown as the body's shape, never sent. */
  function esqueleto(schema: OpenApiSchema | undefined, prof = 0): unknown {
    const s = resolver(schema);
    if (!s || prof > 4) return null;
    if (s.example !== undefined) return s.example;
    if (s.type === 'object' || s.properties) return Object.fromEntries(Object.entries(s.properties ?? {}).slice(0, 12).map(([k, v]) => [k, esqueleto(v, prof + 1)]));
    if (s.type === 'array') return [esqueleto(s.items, prof + 1)];
    return s.type ?? null;
  }
  const valor = (p: Partial<OpenApiParametro> & { name: string }): unknown => {
    if (extra.parametros?.[p.name] !== undefined) return extra.parametros[p.name];
    if (p.example !== undefined) return p.example;
    if (p.schema?.example !== undefined) return p.schema.example;
    const nomeado = p.examples && Object.values(p.examples)[0];
    if (nomeado?.value !== undefined) return nomeado.value;
    return p.schema?.enum?.[0];
  };

  let executavel = true;
  let marcadores = false;
  let arquivoUsado: string | null = null;
  const parametros = op.parameters ?? [];
  const caminho = path.replace(/\{([^}]+)\}/g, (_, nome: string) => {
    const v = valor(parametros.find((p) => p.in === 'path' && p.name === nome) ?? { name: nome });
    if (v === undefined) {
      executavel = false;
      marcadores = true;
      return `{${nome}}`;
    }
    return encodeURIComponent(String(v));
  });
  const qs = parametros
    .filter((p) => p.in === 'query' && p.required)
    .map((p) => {
      const v = valor(p);
      if (v === undefined) {
        executavel = false;
        marcadores = true;
        return `${p.name}=<${p.name}>`;
      }
      return `${p.name}=${encodeURIComponent(String(v))}`;
    })
    .join('&');

  let partes = '';
  let corpo: string | null = null;
  let esquema: unknown = null;
  const conteudo = op.requestBody?.content ?? {};
  const json = conteudo['application/json'];
  for (const [k, v] of Object.entries(extra.cabecalhos ?? {})) partes += ` -H ${aspas(`${k}: ${v}`)}`;
  // required header parameters (DELETE /dados needs x-confirmar): the example value, or a visible
  // placeholder that makes the line not runnable
  const jaTem = new Set(Object.keys(extra.cabecalhos ?? {}).map((k) => k.toLowerCase()));
  for (const p of parametros.filter((x) => x.in === 'header' && x.required && !jaTem.has(x.name.toLowerCase()))) {
    const v = valor(p);
    if (v === undefined) {
      executavel = false;
      marcadores = true;
    }
    partes += ` -H ${aspas(`${p.name}: ${v === undefined ? `<${p.name}>` : String(v)}`)}`;
  }
  if (extra.corpo !== undefined) {
    corpo = extra.corpo;
  } else if (json && !extra.arquivo) {
    const nomeado = json.examples && Object.values(json.examples)[0];
    const ex = json.example ?? nomeado?.value ?? exemploCompleto(json.schema);
    if (ex !== SEM && ex !== undefined) corpo = typeof ex === 'string' ? ex : JSON.stringify(ex);
    else esquema = esqueleto(json.schema);
  }
  if (corpo != null) {
    partes += ` -H 'Content-Type: application/json' -d ${aspas(corpo)}`;
  } else if (op.requestBody) {
    const tipo = Object.keys(conteudo)[0] ?? 'application/octet-stream';
    const arquivo = extra.arquivo ?? ARQUIVO_POR_TIPO[tipo] ?? 'arquivo';
    partes += ` -H ${aspas(`Content-Type: ${tipo}`)} --data-binary ${aspas(`@${arquivo}`)}`;
    executavel = false;
    arquivoUsado = arquivo;
  }
  const curl = `curl -s -X ${metodo} ${aspas(`${base}${caminho}${qs ? `?${qs}` : ''}`)}${auth}${partes}`;
  return { curl, corpo, esquema, executavel, dica: extra.dica ?? null, marcadores, arquivo: arquivoUsado };
}

/** What to do before running a command that does not run as it is ("Troque … e crie o arquivo … antes de rodar."), or null. */
export function dicaAntesDeRodar(c: Pick<Chamada, 'executavel' | 'marcadores' | 'arquivo'>): string | null {
  if (c.executavel) return null;
  const partes = [c.marcadores ? 'troque o que está entre < > ou { } por um valor' : null, c.arquivo ? `crie o arquivo ${c.arquivo} (vai com @ no curl e em -InFile no PowerShell)` : null].filter(Boolean);
  if (!partes.length) return null;
  const t = partes.join(' e ');
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} antes de rodar.`;
}

/** Every operation of the document, grouped order kept: { path, metodo, op, tag }. */
export function listarRotas(doc: OpenApiDoc): { path: string; metodo: string; op: OpenApiOperacao; tag: string }[] {
  const rotas: { path: string; metodo: string; op: OpenApiOperacao; tag: string }[] = [];
  for (const [path, metodos] of Object.entries(doc.paths)) {
    for (const [metodo, op] of Object.entries(metodos)) rotas.push({ path, metodo: metodo.toUpperCase(), op, tag: op.tags?.[0] ?? 'Outras' });
  }
  return rotas;
}
