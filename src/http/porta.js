// Choosing the port at startup: with PORT given, that port or a clear error; without it, the
// default one or the next free one (up to +20), skipping ports where another program already
// answers on the other loopback (the browser may resolve "localhost" to ::1 or to 127.0.0.1).
import { connect } from 'node:net';

export const PORTAS_EXTRAS = 20;

/** Startup failure with a one-line Portuguese message (server.js prints it and exits 1). */
export class ErroPorta extends Error {}

/** Listens on porta; resolves null on success or the listen error (EADDRINUSE…). */
function escutar(server, porta, host) {
  return new Promise((resolve) => {
    const erro = (e) => { server.off('listening', ok); resolve(e); };
    const ok = () => { server.off('error', erro); resolve(null); };
    server.once('error', erro);
    server.once('listening', ok);
    server.listen(porta, host);
  });
}

/**
 * Whether another program answers on the same port of the other loopback (::1 vs 127.0.0.1).
 * A connect test, not a bind test: on macOS binding 127.0.0.1 succeeds even when another program
 * listens on the dual-stack wildcard [::] (the usual Node default).
 */
export function outraLoopbackOcupada(host, porta) {
  const outra = { '127.0.0.1': '::1', '::1': '127.0.0.1' }[host];
  if (!outra) return Promise.resolve(false);
  return new Promise((resolve) => {
    const s = connect({ port: porta, host: outra });
    const fim = (ocupada) => { s.destroy(); resolve(ocupada); };
    s.setTimeout(800, () => fim(false));
    // a socket that got the same port as its source connected to itself (TCP simultaneous open,
    // possible with ports in the ephemeral range): nobody else is there
    s.once('connect', () => fim(!(s.localPort === s.remotePort && s.localAddress === s.remoteAddress)));
    s.once('error', () => fim(false)); // ECONNREFUSED (free), or no IPv6 on this machine
  });
}

function mensagem(e, { porta, host, inicial, ultima, fixa }) {
  if (e.code === 'EADDRINUSE') {
    return fixa
      ? `A porta ${porta} já está em uso por outro programa (talvez a calculadora já esteja aberta). Feche esse programa ou escolha outra porta, por exemplo PORT=${porta < 65535 ? porta + 1 : 5180}.`
      : `As portas ${inicial} a ${ultima} estão todas em uso. Feche outros programas ou escolha uma porta com PORT=...`;
  }
  if (e.code === 'EACCES' || e.code === 'EPERM') return `Sem permissão para usar a porta ${porta}. Escolha uma porta acima de 1024, por exemplo PORT=5180.`;
  if (e.code === 'EADDRNOTAVAIL' || e.code === 'ENOTFOUND') return `O endereço HOST=${host} não pertence a este computador.`;
  return `Não foi possível abrir a porta ${porta} (${e.code ?? e.message}).`;
}

/**
 * Starts `server` listening. Returns the port, or throws ErroPorta (message for the user).
 * @param fixa    PORT was given explicitly: no other port is tried
 * @param sondar  check the other loopback before keeping an automatic port (default: on)
 */
export async function escolherPorta(server, { host, porta: inicial, fixa, extras = PORTAS_EXTRAS, sondar = true }) {
  const ultima = fixa ? inicial : Math.min(inicial + extras, 65535);
  for (let porta = inicial; porta <= ultima; porta++) {
    const e = await escutar(server, porta, host);
    if (!e) {
      if (!fixa && sondar && await outraLoopbackOcupada(host, porta)) {
        await new Promise((r) => server.close(() => r()));
        continue;
      }
      return porta;
    }
    if (e.code !== 'EADDRINUSE' || fixa) throw new ErroPorta(mensagem(e, { porta, host, inicial, ultima, fixa }));
  }
  throw new ErroPorta(mensagem({ code: 'EADDRINUSE' }, { porta: ultima, host, inicial, ultima, fixa }));
}
