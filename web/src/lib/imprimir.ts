// "Imprimir / salvar PDF": opens every <details> (the step-by-step explanation must be on paper),
// prints, and closes again the ones that were closed. The print stylesheet (estilos/base.css
// @media print) hides navigation and buttons and shows the .so-impressao header that the shell
// renders with the company, CNPJ, date and the official database version.

/** Prints the page (or `raiz` only: other main content is hidden while printing). */
export function imprimir(raiz?: HTMLElement | null): void {
  const fechados = [...document.querySelectorAll('details')].filter((d) => !d.open);
  for (const d of fechados) d.open = true;
  const ocultos: HTMLElement[] = [];
  if (raiz) {
    // hide siblings of every ancestor of raiz inside <main>
    let no: HTMLElement | null = raiz;
    const main = document.querySelector('main');
    while (no && no !== main && no.parentElement) {
      for (const irmao of [...no.parentElement.children]) {
        if (irmao !== no && irmao instanceof HTMLElement && !irmao.classList.contains('so-impressao') && !irmao.hidden) {
          irmao.classList.add('nao-imprimir');
          ocultos.push(irmao);
        }
      }
      no = no.parentElement;
    }
  }
  const restaurar = () => {
    for (const d of fechados) d.open = false;
    for (const o of ocultos) o.classList.remove('nao-imprimir');
    window.removeEventListener('afterprint', restaurar);
  };
  window.addEventListener('afterprint', restaurar);
  window.print();
}
