// Municipality catalog (IBGE code → name + UF acronym).
// 'fiel': the generator's own catalog (internal/domain/localidade, 28 UFs / 5,525 municipalities),
//   which lacks the 47 municipalities whose names contain an apostrophe.
// 'corrigido': the same catalog plus those 47, taken from the official database table MUNICIPIO
//   (data/calculadora-pro.db) by test/danfse/ferramentas/gerar-dados.mjs.
import { readFileSync } from 'node:fs';

const dados = (f) => JSON.parse(readFileSync(new URL(`../../data/danfse/${f}`, import.meta.url), 'utf8'));

function montar(complemento) {
  const base = dados('localidades.json');
  const ufs = new Map(base.estados.map(([codigo, sigla]) => [codigo, sigla]));
  const municipios = new Map(base.municipios.map(([codigo, nome, uf]) => [codigo, { nome, uf }]));
  if (complemento) {
    for (const [codigo, nome, uf] of dados('municipios-complemento.json').municipios) {
      if (!municipios.has(codigo)) municipios.set(codigo, { nome, uf });
    }
  }
  return {
    tamanho: municipios.size,
    /** Localidades.BuscarMunicipio → { nome, uf } or null. */
    buscar(codigo) {
      const m = municipios.get(codigo);
      if (!m) return null;
      const uf = ufs.get(m.uf);
      return uf === undefined ? null : { nome: m.nome, uf };
    },
  };
}

let fiel = null;
let corrigido = null;
export const catalogoFiel = () => (fiel ??= montar(false));
export const catalogoCorrigido = () => (corrigido ??= montar(true));
