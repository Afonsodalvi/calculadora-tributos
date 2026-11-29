// @vitest-environment node
// Ports R9 of test/http/revisao-docs.test.js (the per-route curl lines of the API page) without
// running curl: the same invariants over docs/openapi.json.
import { describe, expect, it } from 'vitest';
import { lerDoRepo } from '../../testes/repo';
import type { OpenApiDoc, OpenApiOperacao } from '../tipos';
import { aspas, EXEMPLOS, listarRotas, montarChamada, OPERACAO_EXEMPLO } from './apiDoc';

const doc = JSON.parse(lerDoRepo('docs/openapi.json')) as OpenApiDoc;
const base = 'http://127.0.0.1:5180/api';
const chamadas = listarRotas(doc).map((r) => ({ chave: `${r.metodo} ${r.path}`, ...montarChamada(doc, base, r.path, r.metodo, r.op) }));

describe('R9: the curl lines of the API page run as they are', () => {
  it('a line with an inline body is always runnable; otherwise it marks what to fill', () => {
    expect(chamadas.length).toBeGreaterThan(60);
    for (const c of chamadas) {
      if (/ -d '/.test(c.curl)) expect(c.executavel, `${c.chave}: corpo de exemplo numa linha que não roda`).toBe(true);
      if (!c.executavel) expect(c.curl, `${c.chave}: linha não executável sem marcar o que preencher`).toMatch(/<[^>]+>|\{[^}]+\}|@\w/);
    }
  });
  it('the main routes have a ready line', () => {
    const principais = [
      'POST /calculadora/regime-geral', 'POST /calculadora/observabilidade/regime-geral',
      'POST /calculadora/observabilidade/simples-nacional', 'POST /calculadora/observabilidade/simples-nacional/nao-assistido',
      'GET /calculadora/simples-nacional/atividades', 'GET /calculadora/simples-nacional/atividades/{codigo}',
      'POST /simples/calcular', 'POST /regime-regular/calcular', 'GET /calculadora/observabilidade/erros',
    ];
    for (const k of principais) expect(chamadas.find((c) => c.chave === k)?.executavel, `${k} sem linha pronta`).toBe(true);
  });
  it('EXEMPLOS win over the document; bodies sent from a file carry the hint', () => {
    const rg = chamadas.find((c) => c.chave === 'POST /calculadora/regime-geral');
    expect(rg?.corpo).toBe(OPERACAO_EXEMPLO);
    expect(rg?.curl).toBe(`curl -s -X POST '${base}/calculadora/regime-geral' -H 'Content-Type: application/json' -d ${aspas(OPERACAO_EXEMPLO)}`);
    const notas = chamadas.find((c) => c.chave === 'POST /notas');
    expect(notas?.curl).toContain(`-H 'x-filename: nota.xml'`);
    expect(notas?.curl).toContain(`--data-binary '@nota.xml'`);
    expect(notas?.dica).toBe(EXEMPLOS['POST /notas']?.dica);
    expect(notas?.executavel).toBe(false);
  });
  it('required header parameters go in the line (DELETE /dados x-confirmar); without a value, a placeholder', () => {
    const apagar = chamadas.find((c) => c.chave === 'DELETE /dados');
    expect(apagar?.curl).toBe(`curl -s -X DELETE '${base}/dados' -H 'x-confirmar: apagar-tudo'`);
    expect(apagar?.executavel).toBe(true);
    const semValor: OpenApiOperacao = { parameters: [{ name: 'x-assinatura', in: 'header', required: true }, { name: 'x-opcional', in: 'header', required: false }] };
    const c = montarChamada(doc, base, '/y', 'POST', semValor);
    expect(c.curl).toBe(`curl -s -X POST '${base}/y' -H 'x-assinatura: <x-assinatura>'`);
    expect(c.executavel).toBe(false);
    const danfse = chamadas.find((c) => c.chave === 'POST /danfse');
    expect(danfse?.curl).toContain(`--data-binary '@nfse.xml'`);
    // the command lines already save the PDF: the hint (also under the form's file field) says no curl flag
    expect(danfse?.dica).not.toMatch(/-o danfse\.pdf/);
    expect(danfse).toMatchObject({ arquivo: 'nfse.xml', marcadores: false });
    expect(chamadas.find((c) => c.chave === 'POST /dados/backup')?.curl).toContain(`--data-binary '@backup.json'`);
  });
  it('shell quoting and the token header', () => {
    expect(aspas("it's")).toBe(`'it'\\''s'`);
    const op: OpenApiOperacao = { parameters: [{ name: 'data', in: 'query', required: true }] };
    const c = montarChamada(doc, base, '/x/{id}', 'GET', op, { auth: " -H 'Authorization: Bearer SEU_TOKEN'" });
    expect(c.curl).toBe(`curl -s -X GET '${base}/x/{id}?data=<data>' -H 'Authorization: Bearer SEU_TOKEN'`);
    expect(c.executavel).toBe(false);
  });
});
