import { describe, expect, it } from 'vitest';
import { mensagemDeResposta } from './mensagens';

describe('mensagemDeResposta', () => {
  it('reads { erro }, the { sucesso: false, mensagem } of /api/danfse, ProblemDetail, then the status', () => {
    expect(mensagemDeResposta(422, { erro: 'O arquivo não parece ser uma nota fiscal.' })).toBe('O arquivo não parece ser uma nota fiscal.');
    expect(mensagemDeResposta(400, { sucesso: false, mensagem: 'parâmetro stc inválido: deve ser 0, 1 ou 2' })).toBe('parâmetro stc inválido: deve ser 0, 1 ou 2');
    expect(mensagemDeResposta(413, { sucesso: false, mensagem: 'Conteúdo grande demais.' })).toMatch(/Envie menos notas por vez/);
    expect(mensagemDeResposta(400, { sucesso: false, mensagem: '' })).toMatch(/recusou os dados/);
    expect(mensagemDeResposta(422, { errors: [{ code: 'REG-005', detail: 'Classificação não encontrada' }] })).toBe('REG-005: Classificação não encontrada');
    expect(mensagemDeResposta(500, null)).toMatch(/erro interno/);
  });
});
