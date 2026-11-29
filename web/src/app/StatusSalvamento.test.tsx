import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { frase } from './StatusSalvamento';

describe('header save status: one final period', () => {
  it('keeps the period of a message that already has one, adds it otherwise', () => {
    expect(frase('Empresa não encontrada.')).toBe('Empresa não encontrada.');
    expect(frase('a calculadora não respondeu')).toBe('a calculadora não respondeu.');
    expect(frase('A calculadora encontrou um erro interno. Tente de novo; se continuar, feche e abra a calculadora no terminal.')).not.toMatch(/\.\.$/);
    render(<span>Não salvo: {frase('Empresa não encontrada.')}</span>);
    expect(screen.getByText('Não salvo: Empresa não encontrada.')).toBeTruthy();
  });
});
