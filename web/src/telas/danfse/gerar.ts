// One DANFSe: the raw XML goes to POST /api/danfse (src/danfse/modulo.js), the PDF comes back.
// apiArquivo sends a File as the raw body and returns the Blob; on 429 (only when the calculator is
// published with RATE_LIMIT) this waits and resends, like apiComPausa does for JSON routes.
import { apiArquivo, ehAbortado, ErroApi, esperar, MAX_PAUSAS, segundosDePausa } from '../../lib/api';
import { enderecoDanfse, mensagemDoCorpo, traduzirErroDanfse, type ErroDanfse, type OpcoesPdf } from './regras';

export type ResultadoPdf = { ok: true; pdf: Blob } | { ok: false; erro: ErroDanfse; /** network down or refused token: stop the batch */ parar: boolean };

const MSG_SEM_PDF = 'A calculadora respondeu, mas não devolveu o PDF. Tente de novo; se continuar, feche e abra a calculadora no terminal.';

/**
 * Generates the PDF of one XML. Throws ErroApi('abortado') when `signal` aborts; every other
 * failure comes back as { ok: false } with a plain message.
 * aoPausar(segundos) is called every second of a 429 pause (countdown on screen).
 */
export async function gerarPdf(xml: Blob, opcoes: OpcoesPdf, { signal, aoPausar = () => {} }: { signal?: AbortSignal; aoPausar?: (segundos: number) => void } = {}): Promise<ResultadoPdf> {
  for (let pausa = 0; ; pausa++) {
    try {
      const r = await apiArquivo(enderecoDanfse(opcoes), { method: 'POST', body: xml, headers: { 'content-type': 'application/xml' }, signal });
      if (!r.blob.size || (r.tipo && !r.tipo.includes('pdf'))) return { ok: false, erro: { mensagem: MSG_SEM_PDF, detalhe: null }, parar: false };
      return { ok: true, pdf: r.blob.type === 'application/pdf' ? r.blob : new Blob([r.blob], { type: 'application/pdf' }) };
    } catch (e) {
      // Cancelar can land while the PDF body is still being read (a bare AbortError from r.blob())
      if (signal?.aborted || ehAbortado(e)) throw e instanceof ErroApi ? e : new ErroApi('abortado', 'Envio cancelado.');
      if (!(e instanceof ErroApi)) return { ok: false, erro: { mensagem: MSG_SEM_PDF, detalhe: e instanceof Error ? e.message : String(e) }, parar: false };
      if (e.tipo === 'rede' || e.tipo === 'token') return { ok: false, erro: { mensagem: e.message, detalhe: null }, parar: true };
      if (e.status === 429 && pausa < MAX_PAUSAS) {
        // the server's Retry-After (1–30 s; 5 s when absent), as apiComPausa does
        for (let t = segundosDePausa(e.retryAfter); t > 0; t--) {
          aoPausar(t);
          await esperar(1000, signal);
        }
        continue;
      }
      return { ok: false, erro: traduzirErroDanfse(mensagemDoCorpo(e.corpo), e.status), parar: false };
    }
  }
}
