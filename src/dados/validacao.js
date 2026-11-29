// Strict validation of what the browser sends to /api/dados/*. Every error is an ErroHttp(400)
// with a message the screen can show as is (Portuguese, says which field and, in a backup, which
// company).
import { ErroHttp } from '../http/roteador.js';

export const FORMATO_BACKUP = 'calculadora-tributos-backup';
export const VERSAO_BACKUP = 1;
export const REGIMES = ['simples', 'regular'];
export const MAX_NOME = 120;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const RE_CHAVE = /^[a-z0-9-]{1,40}$/;
// ISO 8601 as Date#toISOString writes it (and the same with offset or without milliseconds)
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
// eslint-disable-next-line no-control-regex
const RE_CONTROLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

const invalido = (msg) => new ErroHttp(400, msg);

export const ehUuid = (s) => typeof s === 'string' && RE_UUID.test(s);
export const ehChave = (s) => typeof s === 'string' && RE_CHAVE.test(s);
export const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ehIso = (s) => typeof s === 'string' && RE_ISO.test(s) && !Number.isNaN(Date.parse(s));

/** Rejects keys outside `permitidas` (strict input: a typo must not be silently dropped). */
function soChaves(obj, permitidas, onde) {
  const extras = Object.keys(obj).filter((k) => !permitidas.includes(k));
  if (extras.length) throw invalido(`${onde}campo desconhecido: ${extras.slice(0, 3).map((k) => `"${String(k).slice(0, 40)}"`).join(', ')}.`);
}

export function validarNome(v, onde = '') {
  if (typeof v !== 'string') throw invalido(`${onde}informe o nome da empresa.`);
  const nome = v.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!nome) throw invalido(`${onde}informe o nome da empresa.`);
  if (RE_CONTROLE.test(v.trim())) throw invalido(`${onde}o nome da empresa tem caracteres inválidos.`);
  if ([...nome].length > MAX_NOME) throw invalido(`${onde}o nome da empresa pode ter no máximo ${MAX_NOME} caracteres.`);
  return nome;
}

/**
 * CNPJ (14 characters: 12 letters or digits + 2 check digits, the alphanumeric CNPJ included) or
 * CPF (11 digits), after removing dots, slashes, dashes and spaces. Empty or null → null.
 */
export function validarCnpj(v, onde = '') {
  if (v == null) return null;
  if (typeof v !== 'string') throw invalido(`${onde}CNPJ ou CPF inválido.`);
  const s = v.replace(/[.\-/\s]/g, '').toUpperCase();
  if (!s) return null;
  if (/^\d{11}$/.test(s) || /^[0-9A-Z]{12}\d{2}$/.test(s)) return s;
  throw invalido(`${onde}CNPJ ou CPF inválido: use os 14 caracteres do CNPJ ou os 11 dígitos do CPF.`);
}

export function validarRegime(v, onde = '') {
  if (!REGIMES.includes(v)) throw invalido(`${onde}regime inválido: use "simples" (Simples Nacional) ou "regular" (Lucro Presumido ou Real).`);
  return v;
}

// Read-only fields of an Empresa: a client may send the object it got back; they are never applied.
const SO_LEITURA = ['id', 'criadaEm', 'atualizadaEm'];

/** POST /api/dados/empresas body → { nome, cnpj, regime }. */
export function validarNovaEmpresa(corpo) {
  if (!ehObjeto(corpo)) throw invalido('Envie os dados da empresa em JSON: {"nome", "cnpj", "regime"}.');
  soChaves(corpo, ['nome', 'cnpj', 'regime', ...SO_LEITURA], 'Empresa: ');
  return { nome: validarNome(corpo.nome, 'Empresa: '), cnpj: validarCnpj(corpo.cnpj, 'Empresa: '), regime: validarRegime(corpo.regime, 'Empresa: ') };
}

/** PUT /api/dados/empresas/:id body → only the fields present. */
export function validarAlteracaoEmpresa(corpo) {
  if (!ehObjeto(corpo)) throw invalido('Envie as alterações da empresa em JSON: {"nome"?, "cnpj"?, "regime"?}.');
  soChaves(corpo, ['nome', 'cnpj', 'regime', ...SO_LEITURA], 'Empresa: ');
  const saida = {};
  if ('nome' in corpo) saida.nome = validarNome(corpo.nome, 'Empresa: ');
  if ('cnpj' in corpo) saida.cnpj = validarCnpj(corpo.cnpj, 'Empresa: ');
  if ('regime' in corpo) saida.regime = validarRegime(corpo.regime, 'Empresa: ');
  return saida;
}

/** Most lists/objects one inside the other in a saved state (JSON.stringify overflows the stack far above). */
export const MAX_PROFUNDIDADE = 256;

/** true when v has more than `max` lists/objects one inside the other (explicit stack, no recursion). */
export function fundoDemais(v, max = MAX_PROFUNDIDADE) {
  const pilha = [[v, 1]];
  while (pilha.length) {
    const [x, d] = pilha.pop();
    if (x === null || typeof x !== 'object') continue;
    if (d > max) return true;
    for (const f of Array.isArray(x) ? x : Object.values(x)) if (f !== null && typeof f === 'object') pilha.push([f, d + 1]);
  }
  return false;
}

/** PUT .../estado/:chave body → { dados, versao (number | null) }. */
export function validarEstado(corpo) {
  if (!ehObjeto(corpo) || !('dados' in corpo)) throw invalido('Envie {"dados": ..., "versao": n} em JSON.');
  soChaves(corpo, ['dados', 'versao'], 'Estado: ');
  if (fundoDemais(corpo.dados)) throw invalido(`Estado: os dados têm níveis demais (no máximo ${MAX_PROFUNDIDADE} listas ou objetos um dentro do outro).`);
  const { versao } = corpo;
  if (versao != null && !(Number.isSafeInteger(versao) && versao >= 0)) throw invalido('Estado: "versao" precisa ser um número inteiro (a versão que esta tela leu).');
  return { dados: corpo.dados, versao: versao ?? null };
}

/** POST /api/dados/backup body → normalized list of companies with their states. */
export function validarBackup(corpo) {
  if (!ehObjeto(corpo) || corpo.formato !== FORMATO_BACKUP) throw invalido('Este arquivo não é um backup da calculadora de tributos.');
  soChaves(corpo, ['formato', 'versao', 'exportadoEm', 'empresas'], 'Backup: ');
  if (typeof corpo.versao === 'number' && corpo.versao > VERSAO_BACKUP) {
    throw invalido('Este backup foi feito por uma versão mais nova da calculadora: atualize a calculadora para importá-lo.');
  }
  if (corpo.versao !== VERSAO_BACKUP) throw invalido(`Backup: "versao" inválida (esperado ${VERSAO_BACKUP}).`);
  if (!ehIso(corpo.exportadoEm)) throw invalido('Backup: "exportadoEm" precisa ser uma data e hora ISO 8601.');
  if (!Array.isArray(corpo.empresas)) throw invalido('Backup: "empresas" precisa ser uma lista.');
  const ids = new Set();
  return corpo.empresas.map((e, i) => {
    const onde = `Backup, empresa ${i + 1}: `;
    if (!ehObjeto(e)) throw invalido(`${onde}precisa ser um objeto.`);
    soChaves(e, ['id', 'nome', 'cnpj', 'regime', 'criadaEm', 'atualizadaEm', 'estados'], onde);
    if (!ehUuid(e.id)) throw invalido(`${onde}"id" inválido.`);
    const id = e.id.toLowerCase();
    if (ids.has(id)) throw invalido(`${onde}"id" repetido no arquivo.`);
    ids.add(id);
    if (!ehIso(e.criadaEm) || !ehIso(e.atualizadaEm)) throw invalido(`${onde}"criadaEm" e "atualizadaEm" precisam ser datas ISO 8601.`);
    const estados = e.estados ?? {};
    if (!ehObjeto(estados)) throw invalido(`${onde}"estados" precisa ser um objeto.`);
    for (const chave of Object.keys(estados)) {
      if (!ehChave(chave)) throw invalido(`${onde}estado com chave inválida "${chave.slice(0, 40)}" (use letras minúsculas, números e hífen).`);
      if (fundoDemais(estados[chave])) throw invalido(`${onde}o estado "${chave}" tem níveis demais (no máximo ${MAX_PROFUNDIDADE} listas ou objetos um dentro do outro).`);
    }
    return {
      id,
      nome: validarNome(e.nome, onde),
      cnpj: validarCnpj(e.cnpj, onde),
      regime: validarRegime(e.regime, onde),
      criadaEm: e.criadaEm,
      atualizadaEm: e.atualizadaEm,
      estados,
    };
  });
}
