// Copies a text to the clipboard. The async Clipboard API needs a secure context (localhost is
// one); the old execCommand path covers browsers or frames where it is missing or refused.
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* fall through to the textarea copy */
  }
  try {
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    const focoAntes = document.activeElement as HTMLElement | null;
    area.select();
    const ok = document.execCommand?.('copy') ?? false;
    area.remove();
    focoAntes?.focus?.();
    return ok;
  } catch {
    return false;
  }
}
