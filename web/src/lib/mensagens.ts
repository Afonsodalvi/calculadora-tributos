// Turns what the server (or the browser) says into a message a business owner understands:
// what happened and how to get out of it. Technical or English texts never reach the screen.

export const MSG_SERVIDOR_FORA = 'Não foi possível falar com a calculadora. Ela continua aberta no terminal?';
export const MSG_TOKEN_RECUSADO = 'Acesso sem token recusado pelo servidor.';

/** Known raw messages → plain Portuguese. Matched as regular expressions, first match wins. */
const TRADUCOES: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed|network request failed/i, MSG_SERVIDOR_FORA],
  [/invalid page request|invalid pdf|pdf header|xref|unexpected end of/i, 'Este PDF está danificado ou não é um DANFSe. Envie o XML da nota.'],
  [/^conte[uú]do grande demais/i, 'Muita coisa de uma vez: o envio passou do tamanho que a calculadora aceita. Envie menos notas por vez.'],
  [/al[ií]quota de refer[eê]ncia ou padr[aã]o n[aã]o encontrada/i, 'Ainda não há alíquota de referência oficial para essa data. A partir de 2027, informe a alíquota vigente no cálculo.'],
  [/muitas requisi[cç][oõ]es/i, 'A calculadora pediu uma pausa (muitos envios em pouco tempo). Tente de novo em alguns segundos.'],
  [/^token ausente ou inv[aá]lido/i, 'Este servidor pede um token de acesso válido.'],
  [/^json inv[aá]lido/i, 'A calculadora recebeu dados que não entendeu. Recarregue a página e tente de novo.'],
  [/^envie at[eé] \d+ notas por c[aá]lculo/i, 'Um mês tem notas demais para calcular de uma vez (no máximo 2.000 notas no mês). Os outros meses podem ser calculados normalmente.'],
  [/^envie at[eé] \d+ itens de nota por c[aá]lculo/i, 'Um mês tem itens de nota demais para calcular de uma vez (no máximo 10.000 itens no mês). Os outros meses podem ser calculados normalmente.'],
  [/^erro interno/i, 'A calculadora encontrou um erro interno. Tente de novo; se continuar, feche e abra a calculadora no terminal.'],
];

/** Plain message for a raw text (server `erro`, `detail`, or a JS error message). */
export function traduzirMensagem(texto: string): string {
  const t = texto.trim();
  for (const [padrao, msg] of TRADUCOES) if (padrao.test(t)) return msg;
  return t;
}

/** Fallback by HTTP status when the body says nothing useful. */
export function mensagemPorStatus(status: number): string {
  if (status === 400) return 'A calculadora recusou os dados enviados. Confira os campos e tente de novo.';
  if (status === 401) return 'Este servidor pede um token de acesso válido.';
  if (status === 403) return 'O servidor recusou o acesso por este endereço. Abra a calculadora pelo endereço que o terminal mostra (http://localhost:…).';
  if (status === 404) return 'A calculadora não tem esta função. Ela pode estar desatualizada: feche, atualize e abra de novo.';
  if (status === 409) return 'Outra aba salvou estes dados primeiro.';
  if (status === 413) return 'Muita coisa de uma vez: o envio passou do tamanho que a calculadora aceita. Envie menos notas por vez.';
  if (status === 422) return 'A calculadora não conseguiu ler o que foi enviado.';
  if (status === 429) return 'A calculadora pediu uma pausa (muitos envios em pouco tempo). Tente de novo em alguns segundos.';
  if (status === 503) return 'A calculadora ainda está se preparando. Tente de novo em alguns segundos.';
  if (status >= 500) return 'A calculadora encontrou um erro interno. Tente de novo; se continuar, feche e abra a calculadora no terminal.';
  return `A calculadora respondeu com o erro ${status}.`;
}

/** Message of an error answer: { erro } of the app routes, ProblemDetail of the official ones,
 *  { sucesso: false, mensagem } of POST /api/danfse (the official DANFSe generator's contract). */
export function mensagemDeResposta(status: number, corpo: unknown): string {
  const c = (corpo && typeof corpo === 'object' ? corpo : {}) as { erro?: unknown; mensagem?: unknown; detail?: unknown; title?: unknown; errors?: { code?: string; detail?: string }[] };
  if (typeof c.erro === 'string' && c.erro) return traduzirMensagem(c.erro);
  if (typeof c.mensagem === 'string' && c.mensagem) return traduzirMensagem(c.mensagem);
  const erros = Array.isArray(c.errors) ? c.errors.map((e) => [e.code, e.detail].filter(Boolean).join(': ')).filter(Boolean) : [];
  if (erros.length) return traduzirMensagem(erros.join(' '));
  if (typeof c.detail === 'string' && c.detail) return traduzirMensagem(c.detail);
  return mensagemPorStatus(status);
}
