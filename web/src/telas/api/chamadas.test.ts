// @vitest-environment node
// Pure helpers of the API page against the real docs/openapi.json: the three groups, the curl line
// read back, the PowerShell line (D2), binary answers and the address check of "Executar aqui".
import { describe, expect, it } from 'vitest';
import { lerDoRepo } from '../../testes/repo';
import { listarRotas, montarChamada } from '../../lib/regras/apiDoc';
import type { OpenApiDoc } from '../../lib/tipos';
import {
  agruparRotas,
  alteraDadosSalvos,
  aspasPs,
  curlComSaida,
  ehTextual,
  extensaoDaResposta,
  formatarCorpo,
  grupoDaRota,
  lerCurl,
  montarPowerShell,
  nomeArquivoSaida,
  nomeTag,
  palavrasShell,
  partesComCodigo,
  recortar,
  tamanhoBR,
  validarEndereco,
} from './chamadas';

const doc = JSON.parse(lerDoRepo('docs/openapi.json')) as OpenApiDoc;
const rotas = listarRotas(doc);
const base = 'http://localhost:5180/api';

describe('groups: Aplicação, Regime regular oficial, Simples Nacional oficial', () => {
  it('every route of the document lands in one group; the official ones by their path', () => {
    const grupos = agruparRotas(rotas);
    expect(grupos.map((g) => g.id)).toEqual(['aplicacao', 'regime-regular', 'simples']);
    expect(grupos.reduce((s, g) => s + g.total, 0)).toBe(rotas.length);
    const caminhos = (id: string) => grupos.find((g) => g.id === id)?.tags.flatMap((t) => t.rotas.map((r) => r.path)) ?? [];
    expect(caminhos('simples')).toEqual(expect.arrayContaining(['/versao', '/calculadora/observabilidade/simples-nacional', '/calculadora/simples-nacional/atividades']));
    expect(caminhos('simples').every((p) => p === '/versao' || p.includes('simples-nacional'))).toBe(true);
    expect(caminhos('regime-regular')).toEqual(expect.arrayContaining(['/calculadora/regime-geral', '/calculadora/dados-abertos/ufs', '/versao/status']));
    expect(caminhos('aplicacao')).toEqual(expect.arrayContaining(['/notas', '/simples/calcular', '/danfse', '/dados', '/info']));
    expect(caminhos('aplicacao').some((p) => p.startsWith('/calculadora'))).toBe(false);
  });

  it('tags in sentence case, without the "VERSÃO BETA" and "(rotas próprias…)" noise', () => {
    expect(nomeTag('Dados Abertos - VERSÃO BETA')).toBe('Dados abertos');
    expect(nomeTag('NFS-e - VERSÃO BETA')).toBe('NFS-e');
    expect(nomeTag('Observabilidade - Calculadora - VERSÃO BETA')).toBe('Observabilidade - calculadora');
    expect(nomeTag('Aplicação (rotas próprias desta calculadora)')).toBe('Aplicação');
    expect(nomeTag('versao-offline-controller')).toBe('Versão da aplicação offline');
    expect(nomeTag('')).toBe('Outras');
    for (const g of agruparRotas(rotas)) for (const t of g.tags) expect(t.tag, t.tag).not.toMatch(/BETA|VERSÃO|controller/);
  });

  it('grupoDaRota on its own', () => {
    expect(grupoDaRota('/versao')).toBe('simples');
    expect(grupoDaRota('/versao/status')).toBe('regime-regular');
    expect(grupoDaRota('/calculadora/simples-nacional/atividades/{codigo}')).toBe('simples');
    expect(grupoDaRota('/calculadora/dados-abertos/ncm')).toBe('regime-regular');
    expect(grupoDaRota('/regime-regular/calcular')).toBe('aplicacao');
  });
});

describe('the curl line read back and the PowerShell line (D2)', () => {
  it('splits shell words with single quotes and the \'\\\'\' escape', () => {
    expect(palavrasShell(`curl -s -X POST 'http://x/a?b=1' -d '{"n":"d'\\''Oeste"}'`)).toEqual(['curl', '-s', '-X', 'POST', 'http://x/a?b=1', '-d', `{"n":"d'Oeste"}`]);
    expect(palavrasShell('  a   b ')).toEqual(['a', 'b']);
    expect(palavrasShell(`a ''`)).toEqual(['a', '']);
  });

  it('for every route: same method, address and body as the curl line, in PowerShell syntax', () => {
    for (const r of rotas) {
      const c = montarChamada(doc, base, r.path, r.metodo, r.op);
      const p = lerCurl(c.curl);
      const k = `${r.metodo} ${r.path}`;
      expect(p.metodo, k).toBe(r.metodo);
      expect(p.url.startsWith(`${base}${r.path.replace(/\{[^}]+\}.*/, '')}`), k).toBe(true);
      expect(p.corpo, k).toBe(c.corpo);
      const ps = montarPowerShell(p);
      expect(ps, k).toMatch(/^Invoke-RestMethod -Method (Get|Post|Put|Delete) -Uri '/);
      expect(ps, k).toContain(`-Uri ${aspasPs(p.url)}`);
      if (c.corpo != null) {
        expect(ps, k).toContain(`-ContentType 'application/json; charset=utf-8'`);
        expect(ps, k).toContain(`-Body ${aspasPs(c.corpo)}`);
      }
      if (p.arquivo) expect(ps, k).toContain(`-InFile ${aspasPs(p.arquivo)}`);
      expect(ps, k).not.toMatch(/ -d | -H |--data/);
    }
  });

  it('the main example in PowerShell', () => {
    const c = montarChamada(doc, base, '/calculadora/regime-geral', 'POST', doc.paths['/calculadora/regime-geral']?.post ?? {});
    const ps = montarPowerShell(lerCurl(c.curl));
    expect(ps).toBe(
      `Invoke-RestMethod -Method Post -Uri 'http://localhost:5180/api/calculadora/regime-geral' -ContentType 'application/json; charset=utf-8' -Body ${aspasPs(c.corpo ?? '')}`,
    );
  });

  it('a file body goes with -InFile and its headers; the token, when needed, in -Headers', () => {
    const c = montarChamada(doc, base, '/notas', 'POST', doc.paths['/notas']?.post ?? {}, { auth: " -H 'Authorization: Bearer SEU_TOKEN'" });
    const p = lerCurl(c.curl);
    expect(p.arquivo).toBe('nota.xml');
    expect(p.cabecalhos).toContainEqual(['x-filename', 'nota.xml']);
    expect(montarPowerShell(p, { token: true })).toBe(
      `Invoke-RestMethod -Method Post -Uri 'http://localhost:5180/api/notas' -Headers @{ 'x-filename' = 'nota.xml'; Authorization = 'Bearer SEU_TOKEN' } -ContentType 'application/octet-stream' -InFile 'nota.xml'`,
    );
    // without a token the Authorization of the curl line is not repeated
    expect(montarPowerShell(p)).not.toContain('Authorization');
  });

  it('PowerShell single quotes double inside a string', () => {
    expect(aspasPs(`Santa Bárbara d'Oeste`)).toBe(`'Santa Bárbara d''Oeste'`);
  });
});

describe('binary answers (DANFSe PDF)', () => {
  it('the documented 200 of POST /danfse is a PDF: saved to danfse.pdf in both lines', () => {
    const op = doc.paths['/danfse']?.post ?? {};
    expect(extensaoDaResposta(op)).toBe('pdf');
    expect(nomeArquivoSaida('/danfse', 'pdf')).toBe('danfse.pdf');
    expect(nomeArquivoSaida('/dados/empresas/{id}', 'bin')).toBe('empresas.bin');
    const c = montarChamada(doc, base, '/danfse', 'POST', op);
    expect(curlComSaida(c.curl, 'danfse.pdf')).toMatch(/ -o 'danfse\.pdf'$/);
    expect(montarPowerShell(lerCurl(c.curl), { saida: 'danfse.pdf' })).toMatch(/ -OutFile 'danfse\.pdf'$/);
    expect(curlComSaida(c.curl, null)).toBe(c.curl);
  });
  it('only /danfse answers a file; JSON and text are shown on the page', () => {
    const binarias = rotas.filter((r) => extensaoDaResposta(r.op)).map((r) => `${r.metodo} ${r.path}`);
    expect(binarias).toEqual(['POST /danfse']);
    expect(ehTextual('application/json')).toBe(true);
    expect(ehTextual('application/problem+json; charset=utf-8')).toBe(true);
    expect(ehTextual('text/plain')).toBe(true);
    expect(ehTextual('application/xml')).toBe(true);
    expect(ehTextual('application/pdf')).toBe(false);
    expect(ehTextual('')).toBe(true);
  });
});

describe('"Executar aqui"', () => {
  it('routes that change or erase the saved data do not run from the page', () => {
    expect(alteraDadosSalvos('DELETE', '/dados')).toBe(true);
    expect(alteraDadosSalvos('POST', '/dados/backup')).toBe(true);
    expect(alteraDadosSalvos('PUT', '/dados/empresas/{id}/estado/{chave}')).toBe(true);
    expect(alteraDadosSalvos('GET', '/dados/backup')).toBe(false);
    expect(alteraDadosSalvos('POST', '/simples/calcular')).toBe(false);
    expect(alteraDadosSalvos('POST', '/dadosx')).toBe(false);
    const bloqueadas = rotas.filter((r) => alteraDadosSalvos(r.metodo, r.path)).map((r) => `${r.metodo} ${r.path}`);
    expect(bloqueadas).toHaveLength(6);
  });

  it('address check', () => {
    expect(validarEndereco('/calculadora/dados-abertos/ufs')).toBeNull();
    expect(validarEndereco('/calculadora/dados-abertos/ncm?ncm=10063021&data=2026-11-28')).toBeNull();
    expect(validarEndereco('calculadora')).toMatch(/começa com \//);
    expect(validarEndereco('//outro.site/x')).toMatch(/começa com \//);
    expect(validarEndereco('/a b')).toBe('Tire os espaços do endereço.');
    expect(validarEndereco('/calculadora/simples-nacional/atividades/{codigo}')).toMatch(/Troque o que está entre/);
    expect(validarEndereco('/x?codigo=<codigo>')).toMatch(/Troque o que está entre/);
    expect(validarEndereco('/../dados')).toMatch(/\/\.\.\//);
    expect(validarEndereco('/calculadora/./x')).toMatch(/\/\.\//);
  });

  it('answer helpers', () => {
    expect(formatarCorpo('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(formatarCorpo('não é json')).toBe('não é json');
    expect(recortar('abcdef', 3)).toEqual({ texto: 'abc', cortado: true });
    expect(recortar('abc', 3)).toEqual({ texto: 'abc', cortado: false });
    expect(tamanhoBR(512)).toBe('512 bytes');
    expect(tamanhoBR(1536)).toBe('1,5 KB');
    expect(tamanhoBR(3 * 1024 * 1024)).toBe('3 MB');
    expect(partesComCodigo('Use `ncm` ou `nbs`.')).toEqual([
      { codigo: false, texto: 'Use ' },
      { codigo: true, texto: 'ncm' },
      { codigo: false, texto: ' ou ' },
      { codigo: true, texto: 'nbs' },
      { codigo: false, texto: '.' },
    ]);
  });
});

describe('hint before running a command (third review wave)', () => {
  it('names only what applies: placeholders, the file, or both', async () => {
    const { dicaAntesDeRodar } = await import('../../lib/regras/apiDoc');
    expect(dicaAntesDeRodar({ executavel: true, marcadores: false, arquivo: null })).toBeNull();
    expect(dicaAntesDeRodar({ executavel: false, marcadores: true, arquivo: null })).toBe('Troque o que está entre < > ou { } por um valor antes de rodar.');
    expect(dicaAntesDeRodar({ executavel: false, marcadores: false, arquivo: 'nfse.xml' })).toBe('Crie o arquivo nfse.xml (vai com @ no curl e em -InFile no PowerShell) antes de rodar.');
    expect(dicaAntesDeRodar({ executavel: false, marcadores: true, arquivo: 'a.json' })).toMatch(/^Troque .* e crie o arquivo a\.json/);
  });
});
