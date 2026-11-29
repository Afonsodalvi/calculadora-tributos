// Helpers for tests that read the repository outside web/ (public fixtures, server modules). Only
// public fixtures (test/fixtures/notas, test/fixtures/danfse) are read; never test/fixtures/private.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const raizRepo = new URL('../../../', import.meta.url);
export const caminhoRepo = (rel: string): string => fileURLToPath(new URL(rel, raizRepo));
export const existeNoRepo = (rel: string): boolean => existsSync(caminhoRepo(rel));
export const lerDoRepo = (rel: string): string => readFileSync(caminhoRepo(rel), 'utf8');

/** Dynamic import of a repository module (typed by the caller). */
export async function importarDoRepo<T>(rel: string): Promise<T> {
  return (await import(/* @vite-ignore */ new URL(rel, raizRepo).href)) as T;
}

