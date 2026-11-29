// Regenerates data/danfse/* from the sources of the official generator (dev tool, not run by npm test).
//   node test/danfse/ferramentas/gerar-dados.mjs <work-dir> <goroot-1.27>
// <work-dir> holds: upstream/calculadora-rtc-gerador-danfse (ReceitaFederal, tag 1.0.0),
// danfse/port-assets/{folio-helvetica-metrics.json,logo-*.flate} and danfse/godump.json
// (Go 1.27 unicode tables and folio metrics, dumped by danfse/godump/main.go).
// <goroot-1.27> is the Go 1.27.0 source tree (for the encoding/xml name tables).
// The municipality complement used by mode 'corrigido' comes from the official database
// data/calculadora-pro.db (table MUNICIPIO), opened read-only.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const raiz = new URL('../../../', import.meta.url).pathname;
const work = process.argv[2] ?? join(raiz, '.work');
const goroot = process.argv[3];
const destino = join(raiz, 'data', 'danfse');
const up = join(work, 'upstream', 'calculadora-rtc-gerador-danfse');

// 1. Helvetica / Helvetica-Bold metrics (folio v0.10.1 font/widths.go + metrics_data.go),
//    cross-checked against the Go dump (MeasureString / Kern of the real library).
const m = JSON.parse(readFileSync(join(work, 'danfse', 'port-assets', 'folio-helvetica-metrics.json'), 'utf8'));
const g = JSON.parse(readFileSync(join(work, 'danfse', 'godump.json'), 'utf8'));
for (const f of ['Helvetica', 'Helvetica-Bold']) {
  const G = g.fonts[f];
  const P = m[f];
  for (const k of new Set([...Object.keys(G.widths), ...Object.keys(P.widths)])) {
    if (Math.round(G.widths[k] ?? G.default) !== (P.widths[k] ?? P.default)) throw new Error(`largura divergente ${f} ${k}`);
  }
  for (const k of new Set([...Object.keys(G.kern), ...Object.keys(P.kern)])) {
    if ((G.kern[k] ?? 0) !== (P.kern[k] ?? 0)) throw new Error(`kerning divergente ${f} ${k}`);
  }
}
writeFileSync(join(destino, 'helvetica.json'), JSON.stringify({
  _origem: m._source,
  ascent: m.ascent,
  'Helvetica-Bold': m['Helvetica-Bold'],
  Helvetica: m.Helvetica,
}));

// 2. Logo streams (zlib level 9 of the RGB pixels and of the alpha channel of logo-nfse.png)
for (const f of ['logo-rgb.flate', 'logo-smask.flate']) copyFileSync(join(work, 'danfse', 'port-assets', f), join(destino, f));

// 3. Go 1.27 unicode tables (grapheme properties, TrimSpace, ToUpper/ToLower) + encoding/xml name tables
const xmlSrc = readFileSync(join(goroot, 'src', 'encoding', 'xml', 'xml.go'), 'utf8');
const tabela = (nome) => {
  const ini = xmlSrc.indexOf(`var ${nome} = &unicode.RangeTable{`);
  const fim = xmlSrc.indexOf('\n}\n', ini);
  return [...xmlSrc.slice(ini, fim).matchAll(/\{0x([0-9A-Fa-f]+), 0x([0-9A-Fa-f]+), (\d+)\}/g)].map((x) => [parseInt(x[1], 16), parseInt(x[2], 16), Number(x[3])]);
};
writeFileSync(join(destino, 'unicode-go.json'), JSON.stringify({
  _origem: `Go 1.27.0 (unicode ${g.unicodeVersion}): unicode.Mn/Mc/Me/Cc/Cf, unicode.IsSpace, unicode.ToUpper/ToLower; encoding/xml first/second`,
  Mn: g.Mn, Mc: g.Mc, Me: g.Me, Cc: g.Cc, Cf: g.Cf,
  space: g.space,
  upper: g.upper,
  lower: g.lower,
  xmlFirst: tabela('first'),
  xmlSecond: tabela('second'),
}));

// 4. Municipality catalog of the official generator (cmd/gen-localidades/data/localidades.json)
const loc = JSON.parse(readFileSync(join(up, 'cmd', 'gen-localidades', 'data', 'localidades.json'), 'utf8'));
const estados = loc.estados.map((e) => [e.codigo, e.sigla]);
const municipios = loc.municipios.map((x) => [x.codigo, x.nome, x.ufCodigo]);
writeFileSync(join(destino, 'localidades.json'), JSON.stringify({
  _origem: 'ReceitaFederal/calculadora-rtc-gerador-danfse 1.0.0, cmd/gen-localidades/data/localidades.json (MIT)',
  estados,
  municipios,
}));

// 5. Complement for mode 'corrigido': MUNICIPIO rows of the official database absent from the catalog
const db = new DatabaseSync(join(raiz, 'data', 'calculadora-pro.db'), { readOnly: true });
const conhecidos = new Set(municipios.map((x) => x[0]));
const extras = db.prepare('SELECT MUNI_CD c, MUNI_NOME n, MUNI_UF_CD u, MUNI_FIM_VIGENCIA f FROM MUNICIPIO ORDER BY MUNI_CD').all()
  .filter((r) => !conhecidos.has(r.c) && r.f == null) // active municipalities only
  .map((r) => [r.c, r.n, r.u]);
db.close();
writeFileSync(join(destino, 'municipios-complemento.json'), JSON.stringify({
  _origem: 'data/calculadora-pro.db, tabela MUNICIPIO (códigos ausentes do catálogo do gerador oficial)',
  municipios: extras,
}));
console.log({ estados: estados.length, municipios: municipios.length, complemento: extras.length });
