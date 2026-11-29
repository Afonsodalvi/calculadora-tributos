// Builds docs/openapi.json: the two OFFICIAL contracts (exported by the Receita Federal Java
// APIs with springdoc, saved in docs/oficial-*.openapi.json) plus this app's own routes (invoice
// reading, the screens' flow, the DANFSe generator and the local data store).
//   node scripts/gerar-openapi.mjs
// Development only (the generated docs/openapi.json is committed; the server just reads it). The
// request examples come from the API page's module, web/src/lib/regras/apiDoc.ts, which is
// TypeScript: run it with a Node that strips types by default (22.18+ or 23.6+), or on 22.13-22.17
// with `node --experimental-strip-types scripts/gerar-openapi.mjs`.
import { readFileSync, writeFileSync } from 'node:fs';
import { EXEMPLOS } from '../web/src/lib/regras/apiDoc.ts';

const raiz = new URL('../', import.meta.url);
const ler = (p) => JSON.parse(readFileSync(new URL(p, raiz), 'utf8'));
const regular = ler('docs/oficial-regime-regular.openapi.json');
const simples = ler('docs/oficial-simples.openapi.json');
const pacote = ler('package.json');

// Schema names that exist in both contracts with different shapes get a "Simples" prefix.
const renomear = {};
for (const [nome, sch] of Object.entries(simples.components?.schemas ?? {})) {
  const outro = regular.components?.schemas?.[nome];
  if (outro && JSON.stringify(outro) !== JSON.stringify(sch)) renomear[nome] = `Simples${nome}`;
}
const trocarRefs = (obj) => JSON.parse(JSON.stringify(obj).replace(/"#\/components\/schemas\/([^"]+)"/g, (m, n) => (renomear[n] ? `"#/components/schemas/${renomear[n]}"` : m)));
const schemasSimples = Object.fromEntries(Object.entries(trocarRefs(simples.components?.schemas ?? {})).map(([n, s]) => [renomear[n] ?? n, s]));
const pathsSimples = trocarRefs(simples.paths);
delete pathsSimples['/versao/status']; // same path in both APIs: the regime-regular one is served

const json = (schema, exemplo) => ({ content: { 'application/json': { schema, ...(exemplo ? { example: exemplo } : {}) } } });
const obj = { type: 'object' };
const texto = (description, extra = {}) => ({ type: 'string', description, ...extra });
const erroApp = (exemplo) => json({ type: 'object', properties: { erro: texto('O que aconteceu e o que fazer, em português') } }, { erro: exemplo });
const TAG = 'Aplicação (rotas próprias desta calculadora)';
const TAG_DANFSE = 'Gerador de DANFSe (calculadora-rtc-gerador-danfse)';
const TAG_DADOS = 'Dados salvos (empresas, trabalho das telas e backup)';

// GET /info (public): what the screen needs to start (src/app.js).
const INFO = {
  type: 'object',
  properties: {
    versaoBase: { type: ['object', 'null'], description: 'Versão da base de dados oficial (tabela VERSAO_BASE_DADO): `v` = versão, `d` = data, `s` = o que mudou', properties: { v: { type: 'string' }, d: { type: ['string', 'null'] }, s: { type: ['string', 'null'] } } },
    modulos: { type: 'array', description: 'Módulos de cálculo ligados', items: { type: 'object', properties: { id: { type: 'string' }, nome: { type: 'string' } } } },
    autenticacao: { type: 'boolean', description: 'true quando o servidor exige token (API_TOKEN)' },
    versaoApp: texto('Versão desta calculadora (package.json)'),
    versaoNode: texto('Versão do Node.js que roda o servidor'),
    calculadorasOficiais: { type: 'object', description: 'Versões das calculadoras da Receita portadas', properties: { regimeRegular: { type: 'string' }, simplesNacional: { type: 'string' }, geradorDanfse: { type: 'string' } } },
    regimes: { type: 'array', description: 'Regimes que uma empresa pode ter (campo `regime` de /dados/empresas)', items: { type: 'object', properties: { id: { type: 'string', enum: ['simples', 'regular'] }, nome: { type: 'string' } } } },
    modo: { type: 'string', enum: ['local', 'servidor'], description: '`local` = só este computador (HOST de loopback); `servidor` = publicado na rede' },
    dadosSalvos: { type: 'boolean', description: 'true quando as rotas /dados/** funcionam; false quando a calculadora foi publicada sem token (elas respondem 403)' },
    pastaDados: { type: ['string', 'null'], description: 'Pasta do arquivo dados.db; só no modo local sem token (o caminho traz o nome do usuário), senão null' },
    interfaceGerada: { type: 'boolean', description: 'false enquanto a interface (web/dist) não foi gerada: a API funciona, a página / responde 503 explicando como gerar' },
  },
};

// Saved data (src/dados): companies and the screens' work, in DATA_DIR/dados.db.
const EMPRESA = {
  type: 'object',
  properties: {
    id: texto('Identificador (UUID), criado pelo servidor'),
    nome: texto('Nome da empresa (1 a 120 caracteres; espaços repetidos viram um)'),
    cnpj: { type: ['string', 'null'], description: 'CNPJ (14 caracteres, o alfanumérico incluído) ou CPF (11 dígitos), sem pontuação. Pontos, barras, hífens e espaços enviados são retirados; os dígitos verificadores não são conferidos aqui' },
    regime: { type: 'string', enum: ['simples', 'regular'], description: '`simples` = Simples Nacional; `regular` = Lucro Presumido ou Lucro Real' },
    criadaEm: texto('Data e hora ISO 8601 (só leitura)'),
    atualizadaEm: texto('Data e hora ISO 8601 (só leitura)'),
  },
};
const ID = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'id da empresa (resposta de POST /dados/empresas ou GET /dados)' };
const CHAVE = { name: 'chave', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-z0-9-]{1,40}$' }, example: 'simples', description: 'Nome do trabalho salvo. A interface usa `simples`, `regular`, `meses` e `preferencias`' };
const DADOS_403 = { description: 'Dados desligados: a calculadora foi publicada sem token (PUBLIC_API=1, ou ALLOWED_HOSTS ou TRUST_PROXY sem API_TOKEN); ou um site que não está em CORS_ORIGINS pelo nome (o `*` não vale aqui)', ...erroApp('Os dados salvos ficam desligados quando a calculadora é publicada sem token (PUBLIC_API=1, ALLOWED_HOSTS ou TRUST_PROXY sem API_TOKEN): defina API_TOKEN para usá-los.') };
const DADOS_ERROS = {
  403: DADOS_403,
  413: { description: 'Corpo acima de 16 MB', ...erroApp('Conteúdo grande demais.') },
  500: { description: 'Sem permissão na pasta de dados, pasta que é um arquivo, ou arquivo danificado (a mensagem diz qual arquivo e o que fazer)', ...erroApp('Sem permissão para gravar os dados em /caminho/dados.db. Confira a pasta ou defina outra com DATA_DIR.') },
  503: { description: 'Arquivo de dados ocupado por outra janela da calculadora: tente de novo', ...erroApp('O arquivo de dados está ocupado por outra janela da calculadora. Tente de novo em instantes.') },
  507: { description: 'Disco cheio', ...erroApp('O disco está cheio: libere espaço para salvar os dados.') },
};
const NAO_ENCONTRADA = { description: 'Empresa não encontrada', ...erroApp('Empresa não encontrada.') };
const BACKUP = {
  type: 'object',
  properties: {
    formato: { type: 'string', const: 'calculadora-tributos-backup' },
    versao: { type: 'integer', const: 1 },
    exportadoEm: texto('Data e hora ISO 8601'),
    empresas: { type: 'array', items: { allOf: [{ $ref: '#/components/schemas/EmpresaSalva' }, { type: 'object', properties: { estados: { type: 'object', description: 'Trabalho salvo de cada tela: { chave: dados }' } } }] } },
  },
};

const dados = {
  '/dados': {
    get: {
      tags: [TAG_DADOS], summary: 'Onde ficam os dados e a lista de empresas',
      description: 'Ler não cria nada: sem dados salvos, `empresas` vem vazia. As rotas /dados/** respondem 403 quando a calculadora é publicada sem token (veja `dadosSalvos` em GET /info).',
      responses: {
        200: { description: 'Pasta, arquivo e empresas (em ordem de nome)', ...json({ type: 'object', properties: { pasta: { type: 'string' }, arquivo: { type: 'string' }, empresas: { type: 'array', items: { $ref: '#/components/schemas/EmpresaSalva' } } } }, { pasta: '/caminho/da/pasta', arquivo: '/caminho/da/pasta/dados.db', empresas: [] }) },
        ...DADOS_ERROS,
      },
    },
    delete: {
      tags: [TAG_DADOS], summary: 'Apaga todas as empresas e todo o trabalho salvo (sem volta)',
      description: 'Exige o cabeçalho `x-confirmar: apagar-tudo`. O arquivo é reescrito (VACUUM) para o conteúdo antigo não ficar no disco. Faça um backup antes (GET /dados/backup).',
      parameters: [{ name: 'x-confirmar', in: 'header', required: true, schema: { type: 'string', enum: ['apagar-tudo'] }, example: 'apagar-tudo', description: 'Confirmação: `apagar-tudo`' }],
      responses: {
        204: { description: 'Tudo apagado' },
        400: { description: 'Sem a confirmação', ...erroApp('Para apagar todos os dados envie o cabeçalho x-confirmar: apagar-tudo.') },
        ...DADOS_ERROS,
      },
    },
  },
  '/dados/empresas': {
    post: {
      tags: [TAG_DADOS], summary: 'Cadastra uma empresa',
      description: 'Corpo `{nome, cnpj, regime}` (`cnpj` pode ser null). Campos desconhecidos dão 400; `id`, `criadaEm` e `atualizadaEm` enviados são ignorados.',
      requestBody: { required: true, ...json({ type: 'object', required: ['nome', 'regime'], properties: { nome: EMPRESA.properties.nome, cnpj: EMPRESA.properties.cnpj, regime: EMPRESA.properties.regime } }, { nome: 'Empresa Exemplo Ltda', cnpj: '11.222.333/0001-81', regime: 'simples' }) },
      responses: {
        201: { description: 'Empresa criada (CNPJ sem pontuação)', ...json({ $ref: '#/components/schemas/EmpresaSalva' }, { id: '6f1c2b0e-8a4d-4c1e-9b7a-2d3e4f5a6b7c', nome: 'Empresa Exemplo Ltda', cnpj: '11222333000181', regime: 'simples', criadaEm: '2026-11-28T13:00:00.000Z', atualizadaEm: '2026-11-28T13:00:00.000Z' }) },
        400: { description: 'Campo inválido ou desconhecido (a mensagem diz qual)', ...erroApp('Empresa: regime inválido: use "simples" (Simples Nacional) ou "regular" (Lucro Presumido ou Real).') },
        ...DADOS_ERROS,
      },
    },
  },
  '/dados/empresas/{id}': {
    put: {
      tags: [TAG_DADOS], summary: 'Altera nome, CNPJ ou regime de uma empresa',
      description: 'Corpo com os campos que mudam: `{nome?, cnpj?, regime?}`. Dá para reenviar o objeto recebido: `id`, `criadaEm` e `atualizadaEm` são ignorados.',
      parameters: [ID],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { nome: EMPRESA.properties.nome, cnpj: EMPRESA.properties.cnpj, regime: EMPRESA.properties.regime } } } } },
      responses: { 200: { description: 'Empresa alterada', ...json({ $ref: '#/components/schemas/EmpresaSalva' }) }, 400: { description: 'Campo inválido ou desconhecido', ...erroApp('Empresa: informe o nome da empresa.') }, 404: NAO_ENCONTRADA, ...DADOS_ERROS },
    },
    delete: {
      tags: [TAG_DADOS], summary: 'Apaga uma empresa e todo o trabalho salvo dela',
      parameters: [ID],
      responses: { 204: { description: 'Empresa apagada' }, 404: NAO_ENCONTRADA, ...DADOS_ERROS },
    },
  },
  '/dados/empresas/{id}/estado/{chave}': {
    get: {
      tags: [TAG_DADOS], summary: 'Lê o trabalho salvo de uma tela (notas, RBT12, resultados…)',
      parameters: [ID, CHAVE],
      responses: {
        200: {
          description: 'Trabalho salvo. Nada salvo ainda: `{"versao": 0, "dados": null, "atualizadoEm": null}` (envie `versao: 0` no primeiro PUT)',
          ...json({ type: 'object', properties: { versao: { type: 'integer', description: 'Versão atual (0 = nunca salvo): envie-a no próximo PUT' }, dados: { description: 'O que a tela salvou (qualquer JSON); null quando nada foi salvo' }, atualizadoEm: { type: ['string', 'null'], description: 'Data e hora ISO 8601; null quando nada foi salvo' } } }),
        },
        400: { description: 'Chave inválida', ...erroApp('Chave de estado inválida (use até 40 letras minúsculas, números e hífen).') },
        404: NAO_ENCONTRADA,
        ...DADOS_ERROS,
      },
    },
    put: {
      tags: [TAG_DADOS], summary: 'Salva o trabalho de uma tela, com controle de versão',
      description: [
        'Corpo `{dados, versao}`: `dados` é qualquer JSON (valores em dinheiro como texto, ex.: "1234.50", para não perder casas);',
        '`versao` é a versão lida (0 quando nunca foi salvo; omitida ou null grava sem conferir).',
        'Se outra aba ou janela salvou antes, a resposta é 409 com a versão e a data atuais: leia de novo antes de salvar.',
      ].join(' '),
      parameters: [ID, CHAVE],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['dados'], properties: { dados: { description: 'Qualquer JSON' }, versao: { type: ['integer', 'null'], minimum: 0 } } } } } },
      responses: {
        200: { description: 'Salvo', ...json({ type: 'object', properties: { versao: { type: 'integer' }, atualizadoEm: { type: 'string' } } }, { versao: 1, atualizadoEm: '2026-11-28T13:00:00.000Z' }) },
        400: { description: 'Corpo ou chave inválidos, ou dados com mais de 256 listas ou objetos um dentro do outro', ...erroApp('Envie {"dados": ..., "versao": n} em JSON.') },
        404: NAO_ENCONTRADA,
        409: { description: 'Versão desatualizada (outra aba salvou antes). `atualizadoEm` é null quando nunca foi salvo', ...json({ type: 'object', properties: { erro: { type: 'string' }, versao: { type: 'integer' }, atualizadoEm: { type: ['string', 'null'] } } }, { erro: 'Estes dados foram salvos em outra aba ou janela depois que você os abriu. Recarregue para ver a versão mais nova.', versao: 3, atualizadoEm: '2026-11-28T13:05:00.000Z' }) },
        ...DADOS_ERROS,
      },
    },
  },
  '/dados/backup': {
    get: {
      tags: [TAG_DADOS], summary: 'Baixa o backup: todas as empresas com o trabalho salvo (JSON)',
      responses: { 200: { description: 'Arquivo de backup (Content-Disposition: attachment; filename="calculadora-tributos-backup-AAAA-MM-DD.json", data local)', ...json({ $ref: '#/components/schemas/BackupDados' }) }, ...DADOS_ERROS },
    },
    post: {
      tags: [TAG_DADOS], summary: 'Importa um backup (substitui as empresas do arquivo pelo id)',
      description: [
        'Corpo = o JSON de GET /dados/backup. Tudo é conferido antes de gravar, e a gravação é uma transação: um arquivo com erro não muda nada.',
        'Cada empresa do arquivo substitui a de mesmo id (com o trabalho salvo dela; os que não vêm no arquivo são removidos); as outras empresas ficam.',
        'As versões continuam das atuais, então uma aba aberta com os dados antigos recebe 409 ao salvar.',
      ].join(' '),
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/BackupDados' } } } },
      responses: {
        200: { description: 'Quantas empresas foram importadas', ...json({ type: 'object', properties: { importadas: { type: 'integer' } } }, { importadas: 1 }) },
        400: { description: 'Arquivo que não é um backup, de uma versão mais nova, ou com um campo inválido (a mensagem diz a empresa e o campo)', ...erroApp('Este arquivo não é um backup da calculadora de tributos.') },
        ...DADOS_ERROS,
      },
    },
  },
};

// DANFSe generator (src/danfse): same HTTP contract as the official Go service (cmd/danfse).
const ERRO_GO = { type: 'object', properties: { sucesso: { type: 'boolean', const: false }, mensagem: { type: 'string' } } };
const danfse = {
  '/danfse': {
    post: {
      tags: [TAG_DANFSE], summary: 'Gera o PDF do DANFSe a partir do XML da NFS-e (padrão nacional)',
      description: [
        'Porte do gerador oficial calculadora-rtc-gerador-danfse 1.0.0, com o mesmo contrato HTTP. Corpo = o XML da NFS-e (elemento raiz NFSe), até 5 MiB. Nada é gravado.',
        'No modo `fiel` (padrão) o PDF é idêntico, byte a byte, ao do gerador oficial; `corrigido` mantém o leiaute e corrige 9 desvios em relação à NT-008 v1.02 e ao XSD da NFS-e',
        '(lista em src/danfse/CORRECOES.md). Os erros têm o formato e as mensagens do gerador oficial: `{"sucesso": false, "mensagem": "..."}`.',
      ].join(' '),
      parameters: [
        { name: 'stc', in: 'query', required: false, schema: { type: 'string', enum: ['0', '1', '2'], default: '0' }, example: '0', description: 'Situação: 0 = válida, 1 = substituída (marca d\'água SUBSTITUÍDA), 2 = cancelada (marca d\'água CANCELADA)' },
        { name: 'canhoto', in: 'query', required: false, schema: { type: 'string', enum: ['true', 'false'], default: 'true' }, example: 'true', description: 'Imprime o canhoto de recebimento' },
        { name: 'modo', in: 'query', required: false, schema: { type: 'string', enum: ['fiel', 'corrigido'], default: 'fiel' }, example: 'fiel', description: 'Extensão desta calculadora: `fiel` (igual ao oficial) ou `corrigido`' },
      ],
      requestBody: { required: true, content: { 'application/xml': { schema: { type: 'string', description: 'XML da NFS-e (padrão nacional)' } } } },
      responses: {
        200: { description: 'PDF do DANFSe (Content-Disposition: attachment; filename="danfse.pdf")', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
        400: { description: 'Parâmetro inválido, XML vazio ou que não é uma NFS-e válida (mesmas mensagens do gerador oficial)', content: { 'application/json': { schema: ERRO_GO, example: { sucesso: false, mensagem: 'Xml não informado.' } } } },
        413: { description: 'Content-Length acima de 5 MiB', content: { 'application/json': { schema: ERRO_GO, example: { sucesso: false, mensagem: 'Request Entity Too Large' } } } },
        500: { description: 'Falha interna do gerador oficial reproduzida (ex.: valor NaN ou infinito no XML)', content: { 'application/json': { schema: ERRO_GO, example: { sucesso: false, mensagem: 'Internal Server Error' } } } },
      },
    },
  },
};

const app = {
  '/saude': { get: { tags: [TAG], summary: 'Saúde do servidor (pública, sem token)', responses: { 200: { description: 'OK', ...json(obj, { status: 'ok' }) } } } },
  '/info': {
    get: {
      tags: [TAG], summary: 'Versões (app, Node, calculadoras oficiais, base), módulos, modo e se os dados salvos estão ligados (pública)',
      responses: {
        200: {
          description: 'OK',
          ...json(INFO, {
            versaoBase: { v: 'V0074', d: '2026-11-26 00:00:00', s: 'Ajusta as vigências das tabelas CLASSIF_NBS_INDOP_LC e INDICADOR_OPERACAO_IBS_CBS.' },
            modulos: [{ id: 'simples', nome: 'Simples Nacional' }, { id: 'regime-regular', nome: 'Regime Regular' }], autenticacao: false, versaoApp: pacote.version, versaoNode: '24.11.1',
            calculadorasOficiais: { regimeRegular: '1.7.3', simplesNacional: '1.0.2', geradorDanfse: '1.0.0' },
            regimes: [{ id: 'simples', nome: 'Simples Nacional' }, { id: 'regular', nome: 'Lucro Presumido ou Lucro Real (regime regular)' }],
            modo: 'local', dadosSalvos: true, pastaDados: '/caminho/da/pasta', interfaceGerada: true,
          }),
        },
      },
    },
  },
  '/openapi.json': { get: { tags: [TAG], summary: 'Este documento (público)', responses: { 200: { description: 'OpenAPI 3.1', ...json(obj) } } } },
  '/api-docs': { get: { tags: [TAG], summary: 'Este documento, no caminho do springdoc das APIs oficiais (público)', responses: { 200: { description: 'OpenAPI 3.1', ...json(obj) } } } },
  '/notas': {
    post: {
      tags: [TAG], summary: 'Lê uma nota fiscal (PDF do DANFSe, XML de NFS-e nacional ou XML de NF-e/NFC-e)',
      description: [
        'Corpo = bytes do arquivo (até 2 MB). Nada é gravado. Devolve `{nota}`: a nota normalizada usada pelas rotas /simples/calcular e /regime-regular/preparar',
        '(`nota.ignorar` diz por que ela fica fora do cálculo, p.ex. "nota cancelada"; `nota.avisos` vale para os dois regimes, `nota.avisosSimples` só para o Simples).',
        'Um XML de evento de cancelamento (NF-e/NFC-e 110111/110112 registrado, NFS-e e101101/e105102/e105104/e305101) devolve `{evento}`:',
        'tire do cálculo a nota com a mesma `chave`. PDF: lido um por vez numa thread separada (até 32 MB descompactado, 10 s; 8 PDFs ao mesmo tempo, 2 por cliente, senão 429);',
        'PDF cifrado ou com LZW/RunLength/Brotli é recusado (422): envie o XML.',
      ].join(' '),
      parameters: [{ name: 'x-filename', in: 'header', required: false, schema: { type: 'string' }, description: 'Nome do arquivo (URL-encoded)' }],
      requestBody: { required: true, content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } },
      responses: {
        200: { description: 'Nota lida (`{nota}`) ou evento de cancelamento (`{evento}`)', content: { 'application/json': { schema: obj, examples: {
          nota: { value: { nota: { id: '…', tipo: 'NFS-e', numero: '228', chave: '…', dataEmissao: '2026-04-29', valor: '950.00', prestador: { doc: '11111111000111', nome: '…' }, ignorar: null, avisos: [], avisosSimples: [] } } },
          evento: { value: { evento: { tipo: 'cancelamento', chave: '41137002211111111000111000000000022826054848833960', descricao: 'Cancelamento de NFS-e' } } },
        } } } },
        413: { description: 'Arquivo maior que 2 MB', ...json(obj) },
        422: { description: 'Arquivo não lido (formato, PDF danificado, pesado ou com senha, evento que não é de cancelamento ou não registrado pela SEFAZ). `erro` sempre em português, dizendo o que fazer; quando a causa é técnica (mensagem do leitor de PDF), o texto original vem em `detalheTecnico`', ...json(obj, { erro: 'Formato não reconhecido. Envie o PDF (DANFSe) ou o XML da nota.', arquivo: 'x.txt' }) },
        429: { description: 'Muitas requisições (RATE_LIMIT) ou fila de PDFs cheia: repita após `Retry-After` segundos', ...json(obj, { erro: 'Muitos PDFs sendo lidos agora: tente de novo em alguns segundos, ou envie o XML da nota.', arquivo: 'nota.pdf' }) },
      },
    },
  },
  '/simples/info': { get: { tags: [TAG], summary: 'Atividades do Simples (para escolher na nota) e períodos das tabelas', responses: { 200: { description: 'OK', ...json(obj) } } } },
  '/simples/calcular': {
    post: {
      tags: [TAG], summary: 'DAS do mês (LC 123) + CBS/IBS de cada nota pela calculadora oficial',
      description: 'Até 2.000 notas e 10.000 itens de NF-e por requisição; `notas` é uma lista. Cada mês da resposta traz `vencimento` = `{data: "AAAA-MM-DD", ajustado, motivo}`: dia 20 do mês seguinte ou, sem expediente bancário nesse dia, o dia útil seguinte (Resolução CGSN nº 140/2018, art. 40, § 3º; feriados nacionais, Carnaval, Sexta-feira da Paixão e Corpus Christi; feriados estaduais e municipais não entram).',
      requestBody: { required: true, ...json(obj, { notas: [{ id: 'manual-1', tipo: 'manual', competencia: '2026-10', valor: '22000.00', atividade: 'servicos-iii' }], empresa: { '2026-10': { rbt12: '240000.00', folha12: '' } }, simularReforma: true }) },
      responses: { 200: { description: 'Resultado por mês', ...json(obj) }, 400: { description: 'Corpo inválido ou acima dos limites', ...json(obj, { erro: '…' }) } },
    },
  },
  '/regime-regular/preparar': {
    post: {
      tags: [TAG], summary: 'Transforma notas lidas em operações editáveis do regime regular (data, local do IBS, itens, classificação)',
      description: 'Até 500 notas, 5.000 itens no total e 990 por nota, 2 MB de JSON. Itens com IS trazem `aliquotasIS` {adValorem, adRem} da nota (usadas a partir de 2027). Notas repetidas, substituídas, canceladas ou de outro CNPJ NÃO são retiradas aqui: a tela faz isso; quem usa a API decide quais operações calcular.',
      requestBody: { required: true, ...json(obj, { notas: ['<campo nota da resposta de POST /notas>'] }) },
      responses: { 200: { description: 'Operações', ...json(obj) }, 400: { description: 'Corpo inválido ou acima dos limites', ...json(obj, { erro: '…' }) } },
    },
  },
  '/regime-regular/calcular': {
    post: {
      tags: [TAG], summary: 'CBS, IBS e Imposto Seletivo de cada operação (calculadora oficial) e soma por mês',
      description: [
        'Cada operação vira uma requisição a POST /calculadora/observabilidade/regime-geral. A partir de 2027 informe `aliquotas` (cbs, ibsEstadual, ibsMunicipal em %;',
        'impostoSeletivo {adValorem, adRem} opcional, senão vale `item.aliquotasIS`). Até 500 operações, 5.000 itens no total e 990 por operação, 2 MB de JSON:',
        'para mais, envie em lotes e some os resumos (a tela faz isso). `resumo[]` traz por mês notas, vBC, vCBS, vIBSUF, vIBSMun, vIBS, vIS, total,',
        '`notasNaoCalculadas` e `itensNaoCalculados` (o que ficou fora do total); `naoCalculadasSemMes` conta as operações sem data válida.',
      ].join(' '),
      requestBody: { required: true, ...json(obj, { operacoes: [{ notaId: 'op-1', tipo: 'Digitado', tpDoc: 91, data: '2027-03-10', municipio: 4314902, itens: [{ numero: 1, nbs: '122011200', cst: '200', cClassTrib: '200028', baseCalculo: '1200.00' }] }], aliquotas: { cbs: '8.8', ibsEstadual: '0.05', ibsMunicipal: '0.05' } }) },
      responses: { 200: { description: 'Resultados e resumo mensal', ...json(obj) }, 400: { description: 'Corpo inválido ou acima dos limites', ...json(obj, { erro: '…' }) } },
    },
  },
  ...danfse,
  ...dados,
};

// Request examples that work (the official springdoc export has none): same ones as the API page.
for (const [chave, ex] of Object.entries(EXEMPLOS)) {
  const [metodo, caminho] = chave.split(' ');
  const op = { ...app, ...regular.paths, ...pathsSimples }[caminho]?.[metodo.toLowerCase()];
  if (!op) continue;
  const conteudo = op.requestBody?.content?.['application/json'];
  if (ex.corpo && conteudo) conteudo.example = JSON.parse(ex.corpo);
  for (const p of op.parameters ?? []) if (ex.parametros?.[p.name] != null) p.example = ex.parametros[p.name];
}

const doc = {
  openapi: '3.1.0',
  info: {
    title: 'Calculadora de tributos — API',
    version: pacote.version,
    description: [
      'API desta calculadora local. Dois grupos de rotas:',
      '',
      '* **Contrato oficial** (`/calculadora/...`, `/versao/...`): as mesmas requisições e respostas das APIs Java da Receita Federal',
      '  [calculadora-rtc-regime-regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) 1.7.3 (base de dados V0074) e',
      '  [calculadora-rtc-simples-nacional](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional) 1.0.2, portadas para JavaScript.',
      '  Um cliente feito para a API oficial funciona trocando só a URL base.',
      '* **Aplicação** (`/notas`, `/simples/*`, `/regime-regular/*`): leitura de notas fiscais e o fluxo usado pela tela.',
      '* **Gerador de DANFSe** (`/danfse`): XML da NFS-e → PDF, porte do',
      '  [calculadora-rtc-gerador-danfse](https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse) 1.0.0 com o mesmo contrato;',
      '  `modo=fiel` (padrão) gera o PDF idêntico ao oficial e `modo=corrigido` corrige 9 desvios em relação à NT-008.',
      '* **Dados salvos** (`/dados/**`): empresas, o trabalho de cada tela e o backup, no arquivo `dados.db` da pasta de dados (DATA_DIR).',
      '  Elas respondem 403 quando a calculadora é publicada sem token, e só aceitam chamadas de outros sites listados pelo nome em CORS_ORIGINS (o `*` não vale).',
      '',
      '`GET /info` diz a versão desta calculadora (`versaoApp`), do Node (`versaoNode`) e das calculadoras oficiais (`calculadorasOficiais`), os regimes (`regimes`),',
      'o modo (`local` ou `servidor`), se os dados salvos estão ligados (`dadosSalvos`), a pasta deles (`pastaDados`, só no modo local sem token) e se a interface já foi gerada (`interfaceGerada`).',
      '',
      'Quando o servidor é publicado com `API_TOKEN`, envie `Authorization: Bearer <token>` (ou `X-API-Key`). `GET /saude`, `GET /info`, `GET /openapi.json` e `GET /api-docs` são públicas.',
      '',
      'Diferenças conhecidas em relação às APIs Java: as rotas de cálculo oficiais (`/calculadora/regime-geral`, `/calculadora/observabilidade/regime-geral`,',
      '`/calculadora/observabilidade/simples-nacional` e `.../nao-assistido`) aceitam até 10.000 itens por operação (acima: 413 `{erro}`);',
      'em `/calculadora/xml/validate`, um texto acima de 64 KB num campo com tamanho máximo é recusado por tamanho (cvc-maxLength-valid) e não por padrão.',
    ].join('\n'),
  },
  servers: [{ url: '/api', description: 'Este servidor' }],
  tags: [{ name: TAG }, { name: TAG_DANFSE }, { name: TAG_DADOS }, ...(regular.tags ?? []), ...(simples.tags ?? [])],
  security: [{}, { token: [] }],
  paths: { ...app, ...regular.paths, ...pathsSimples },
  components: {
    securitySchemes: { token: { type: 'http', scheme: 'bearer', description: 'Exigido só quando o servidor foi iniciado com API_TOKEN.' } },
    schemas: { ...(regular.components?.schemas ?? {}), ...schemasSimples, EmpresaSalva: EMPRESA, BackupDados: BACKUP },
  },
};
writeFileSync(new URL('docs/openapi.json', raiz), `${JSON.stringify(doc, null, 1)}\n`);
console.log(`docs/openapi.json: ${Object.keys(doc.paths).length} caminhos, ${Object.keys(doc.components.schemas).length} schemas, ${Object.keys(renomear).length} renomeados (${Object.keys(renomear).join(', ')})`);
