// A success message that survives the screen being mounted again: the shell remounts a screen when
// the current company changes (switching, creating or deleting one), which would drop local state.
// The action stores the message before it changes the company; the new screen reads it on its
// first render and forgets it after mounting. Stale messages (older than a few seconds) are ignored.

export type LugarAviso = 'lista' | 'dados';

interface Pendente {
  texto: string;
  lugar: LugarAviso;
  em: number;
}

const VALIDADE_MS = 5000;
let pendente: Pendente | null = null;

export function guardarAviso(texto: string, lugar: LugarAviso, agora = Date.now()): void {
  pendente = { texto, lugar, em: agora };
}

export function lerAviso(lugar: LugarAviso, agora = Date.now()): string | null {
  return pendente && pendente.lugar === lugar && agora - pendente.em < VALIDADE_MS ? pendente.texto : null;
}

export function esquecerAviso(): void {
  pendente = null;
}
