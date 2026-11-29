// Polite announcement for screen readers, read once ("DAS de fevereiro: R$ 410,09"). The shell
// renders the live region (<Anunciador/> in app/Casca.tsx); screens just call anunciar(texto).
type Ouvinte = (texto: string) => void;
const ouvintes = new Set<Ouvinte>();

export function anunciar(texto: string): void {
  for (const fn of ouvintes) fn(texto);
}

export function aoAnunciar(fn: Ouvinte): () => void {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}
