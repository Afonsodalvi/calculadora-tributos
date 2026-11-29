// Municipality catalogs: the generator's own (mode 'fiel') and the complement taken from the
// official database (mode 'corrigido'), checked against data/calculadora-pro.db opened read-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abrirBanco } from '../../src/core/db.js';
import { catalogoCorrigido, catalogoFiel } from '../../src/danfse/catalogo.js';

const dados = (f) => JSON.parse(readFileSync(new URL(`../../data/danfse/${f}`, import.meta.url), 'utf8'));

test('catálogo do gerador: 28 UFs e 5.525 municípios; exterior e busca por código', () => {
  const loc = dados('localidades.json');
  assert.equal(loc.estados.length, 28);
  assert.equal(catalogoFiel().tamanho, 5525);
  assert.deepEqual(catalogoFiel().buscar(3550308), { nome: 'São Paulo', uf: 'SP' });
  assert.deepEqual(catalogoFiel().buscar(9999999), { nome: 'EXTERIOR', uf: 'EX' });
  assert.deepEqual(catalogoFiel().buscar(3107109), { nome: 'Boa Esperança', uf: 'MG' });
  assert.equal(catalogoFiel().buscar(1), null);
  assert.equal(catalogoFiel().buscar(3545803), null); // Santa Bárbara d'Oeste is missing upstream
});

test('modo corrigido: +47 municípios com apóstrofo, todos ativos', () => {
  const extras = dados('municipios-complemento.json').municipios;
  assert.equal(extras.length, 47);
  for (const [, nome] of extras) assert.match(nome, /'/);
  assert.equal(catalogoCorrigido().tamanho, 5525 + 47);
  assert.deepEqual(catalogoCorrigido().buscar(3545803), { nome: "Santa Bárbara d'Oeste", uf: 'SP' });
  assert.deepEqual(catalogoCorrigido().buscar(4317103), { nome: "Sant'Ana do Livramento", uf: 'RS' });
});

test('coerente com a tabela oficial MUNICIPIO (calculadora-pro.db, somente leitura)', (t) => {
  let base;
  try { base = abrirBanco(new URL('../../data/calculadora-pro.db', import.meta.url).pathname); } catch (e) { t.skip(`base indisponível: ${e.message}`); return; }
  try {
    const db = new Map(base.all('SELECT MUNI_CD c, MUNI_NOME n, MUNI_UF_CD u FROM MUNICIPIO WHERE MUNI_FIM_VIGENCIA IS NULL').map((r) => [r.c, r]));
    for (const [c, n, u] of dados('municipios-complemento.json').municipios) assert.deepEqual([db.get(c)?.n, db.get(c)?.u], [n, u], String(c));
    let iguais = 0;
    for (const [c, n] of dados('localidades.json').municipios) if (db.get(c)?.n === n) iguais++;
    assert.equal(iguais, 5525, 'os nomes do gerador são os da tabela oficial');
  } finally {
    base.close();
  }
});
