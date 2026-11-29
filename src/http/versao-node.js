// Keep these minimums aligned with package.json and the Vite/test toolchain.
export function nodeSuportado(versao = process.versions.node) {
  const [maior, menor, correcao] = versao.split('.').map(Number);
  if (maior === 22) return menor > 22 || (menor === 22 && correcao >= 2);
  if (maior === 24) return menor >= 15;
  return maior === 26;
}

export function exigirNodeSuportado() {
  if (nodeSuportado()) return;
  console.error(`Node.js ${process.versions.node} não é suportado. Instale uma versão LTS atualizada: Node.js 22.22.2+, 24.15+ ou 26 (https://nodejs.org).`);
  process.exit(1);
}
