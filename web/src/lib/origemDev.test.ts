import { describe, expect, it } from 'vitest';
import { origemDoProprioDev } from './origemDev';

describe('npm run dev proxy: which Origin is dropped', () => {
  it('only the dev page itself; any other site keeps its Origin (the calculator refuses it)', () => {
    expect(origemDoProprioDev('http://localhost:5173', 'localhost:5173')).toBe(true);
    expect(origemDoProprioDev('http://127.0.0.1:5174', '127.0.0.1:5174')).toBe(true);
    expect(origemDoProprioDev('http://site-malicioso.example', 'localhost:5173')).toBe(false);
    expect(origemDoProprioDev('http://localhost:3000', 'localhost:5173')).toBe(false);
    expect(origemDoProprioDev(undefined, 'localhost:5173')).toBe(false);
    expect(origemDoProprioDev('null', 'localhost:5173')).toBe(false);
  });
});
