// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { lerDoRepo } from '../../testes/repo';
import { enderecoDanfse, mensagemDoCorpo, nomePdf, nomesUnicos, nomeZip, normalizarPreferencias, tamanho, traduzirErroDanfse } from './regras';

describe('preferences and request', () => {
  it('default mode is "corrigido" with canhoto; anything odd in the saved data falls back', () => {
    expect(normalizarPreferencias(undefined)).toEqual({ modo: 'corrigido', canhoto: true });
    expect(normalizarPreferencias({ modo: 'fiel', canhoto: false })).toEqual({ modo: 'fiel', canhoto: false });
    expect(normalizarPreferencias({ modo: 'outro', canhoto: 'sim' })).toEqual({ modo: 'corrigido', canhoto: true });
  });

  it('query string of POST /api/danfse', () => {
    expect(enderecoDanfse({ stc: 0, canhoto: true, modo: 'corrigido' })).toBe('/api/danfse?stc=0&canhoto=true&modo=corrigido');
    expect(enderecoDanfse({ stc: 2, canhoto: false, modo: 'fiel' })).toBe('/api/danfse?stc=2&canhoto=false&modo=fiel');
  });
});

describe('file names', () => {
  it('named after the NFS-e number, with the watermark; the file name when there is no number', () => {
    expect(nomePdf('228', 'nota.xml', 0)).toBe('DANFSe-228.pdf');
    expect(nomePdf('228', 'nota.xml', 2)).toBe('DANFSe-228-cancelada.pdf');
    expect(nomePdf('228', 'nota.xml', 1)).toBe('DANFSe-228-substituida.pdf');
    expect(nomePdf(null, 'Nota Fevereiro São Paulo.xml', 0)).toBe('DANFSe-nota-fevereiro-sao-paulo.pdf');
    expect(nomePdf('../../12/3', 'x.xml', 0)).toBe('DANFSe-123.pdf');
  });

  it('repeated names inside the ZIP get (2), (3)…', () => {
    expect(nomesUnicos(['DANFSe-1.pdf', 'DANFSe-2.pdf', 'DANFSe-1.pdf', 'danfse-1.pdf'])).toEqual(['DANFSe-1.pdf', 'DANFSe-2.pdf', 'DANFSe-1 (2).pdf', 'danfse-1 (3).pdf']);
    expect(nomeZip('2026-11-28')).toBe('DANFSe-2026-11-28.zip');
  });

  it('sizes in pt-BR', () => {
    expect(tamanho(500)).toBe('500 bytes');
    expect(tamanho(81_000)).toBe('79 KB');
    expect(tamanho(1.5 * 1024 * 1024)).toBe('1,5 MB');
  });
});

describe('server messages in plain Portuguese', () => {
  interface Caso {
    nome: string;
    erro?: string;
  }
  const casos = (JSON.parse(lerDoRepo('test/fixtures/danfse/esperado.json')) as { casos: Caso[] }).casos.filter((c) => c.erro);

  it('every error of the official generator in the fixtures becomes a Portuguese sentence, keeping the original as detail', () => {
    expect(casos.length).toBeGreaterThan(10);
    for (const c of casos) {
      const t = traduzirErroDanfse(c.erro, 400);
      expect(t.detalhe, c.nome).toBe(c.erro);
      expect(t.mensagem, c.nome).not.toMatch(/strconv|syntax error|expected element|Decoder|infNFSe Id is empty|^EOF$/);
      expect(t.mensagem, c.nome).not.toBe('O gerador não conseguiu ler este XML. Confira se é o XML original da NFS-e, baixado do portal.');
    }
  });

  it('says what happened and what to do', () => {
    expect(traduzirErroDanfse('XML syntax error on line 71: unexpected EOF', 400).mensagem).toBe(
      'O XML termina no meio (linha 71): o arquivo está incompleto. Baixe o XML de novo no portal da NFS-e e tente outra vez.',
    );
    expect(traduzirErroDanfse('strconv.ParseFloat: parsing "1,00": invalid syntax', 400).mensagem).toMatch(/"1,00".*ponto para os centavos/);
    expect(traduzirErroDanfse('expected element type <NFSe> but have <CompNfse>', 400).mensagem).toMatch(/começa com <CompNfse>/);
    expect(traduzirErroDanfse('xml: encoding "ISO-8859-1" declared but Decoder.CharsetReader is nil', 400).mensagem).toMatch(/ISO-8859-1.*UTF-8/);
    expect(traduzirErroDanfse('Xml não informado.', 400).mensagem).toMatch(/vazio/);
    expect(traduzirErroDanfse('Internal Server Error', 500).mensagem).toMatch(/não conseguiu montar o PDF/);
    expect(traduzirErroDanfse('Request Entity Too Large', 413).mensagem).toMatch(/5 MB/);
  });

  it('unknown texts: a generic sentence (detail kept); no body: the message of the HTTP status', () => {
    expect(traduzirErroDanfse('algo novo', 400)).toEqual({ mensagem: 'O gerador não conseguiu ler este XML. Confira se é o XML original da NFS-e, baixado do portal.', detalhe: 'algo novo' });
    expect(traduzirErroDanfse(null, 404).mensagem).toMatch(/não tem esta função/);
    expect(traduzirErroDanfse(null, 429).mensagem).toMatch(/pausa/);
  });

  it('reads {sucesso:false, mensagem} and { erro }', () => {
    expect(mensagemDoCorpo({ sucesso: false, mensagem: 'EOF' })).toBe('EOF');
    expect(mensagemDoCorpo({ erro: 'Muitas requisições.' })).toBe('Muitas requisições.');
    expect(mensagemDoCorpo(null)).toBeNull();
  });
});
