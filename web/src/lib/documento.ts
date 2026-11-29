// CNPJ (numeric or alphanumeric, from July 2026) and CPF of the empresa: normalize, check the
// check digits and format. The server stores the normalized text (14 chars [0-9A-Z] or 11 digits).

/** Punctuation and spaces out, letters upper case ("12.ABC.345/01DE-35" → "12ABC34501DE35"). */
export const normalizarDocumento = (t: string | null | undefined): string => String(t ?? '').toUpperCase().replace(/[\s./-]/g, '');

/** Value of a CNPJ character for the check digit: its ASCII code − 48 (0–9 → 0–9, A → 17 … Z → 42). */
const valorCnpj = (c: string): number => c.charCodeAt(0) - 48;

function dvCnpj(base: string): number {
  let peso = 2;
  let soma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += valorCnpj(base.charAt(i)) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

/** CNPJ with valid check digits (numeric or alphanumeric). */
export function cnpjValido(doc: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(doc) || /^(\d)\1{13}$/.test(doc)) return false;
  const d1 = dvCnpj(doc.slice(0, 12));
  const d2 = dvCnpj(doc.slice(0, 12) + d1);
  return doc.slice(12) === `${d1}${d2}`;
}

/** CPF with valid check digits. */
export function cpfValido(doc: string): boolean {
  if (!/^\d{11}$/.test(doc) || /^(\d)\1{10}$/.test(doc)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(doc[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(doc[9]) && dv(10) === Number(doc[10]);
}

/**
 * Checks what the person typed. Empty is fine (CNPJ is optional): { ok: true, valor: null }.
 * Otherwise the normalized value, or the reason it is not a CNPJ/CPF.
 */
export function validarDocumento(texto: string | null | undefined): { ok: true; valor: string | null } | { ok: false; erro: string } {
  const doc = normalizarDocumento(texto);
  if (!doc) return { ok: true, valor: null };
  if (/^\d{11}$/.test(doc)) return cpfValido(doc) ? { ok: true, valor: doc } : { ok: false, erro: 'Confira o CPF: os dígitos verificadores não conferem.' };
  if (doc.length === 14 && /^[0-9A-Z]+$/.test(doc)) return cnpjValido(doc) ? { ok: true, valor: doc } : { ok: false, erro: 'Confira o CNPJ: os dígitos verificadores não conferem.' };
  return { ok: false, erro: 'Digite o CNPJ com 14 caracteres (como 12.345.678/0001-95) ou o CPF com 11 dígitos.' };
}

/** "12345678000195" → "12.345.678/0001-95"; CPF → "123.456.789-09"; other text unchanged. */
export function formatarDocumento(doc: string | null | undefined): string {
  const d = normalizarDocumento(doc);
  if (/^[0-9A-Z]{14}$/.test(d)) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (/^\d{11}$/.test(d)) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return doc ?? '';
}
