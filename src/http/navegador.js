// Opens a URL in the user's default browser (ABRIR_NAVEGADOR=1, local mode only): macOS `open`,
// Windows `start`, Linux and others `xdg-open`. A failure only prints the address to open by hand.
import { spawn } from 'node:child_process';

export function comandoNavegador(url, plataforma = process.platform) {
  if (plataforma === 'darwin') return ['open', [url], {}];
  // `start` is a cmd built-in; the empty "" is the window title. The URL is ours (no quotes in it).
  if (plataforma === 'win32') return ['cmd', ['/d', '/s', '/c', `start "" "${url}"`], { windowsVerbatimArguments: true }];
  return ['xdg-open', [url], {}];
}

export function abrirNavegador(url, { aviso = console.log } = {}) {
  if (!/^http:\/\/[\w.:[\]-]+\/[\w#/-]*$/.test(url)) return; // only our own plain address
  const [cmd, args, extra] = comandoNavegador(url);
  const manual = () => aviso(`Abra no navegador: ${url}`);
  try {
    const filho = spawn(cmd, args, { stdio: 'ignore', detached: true, ...extra });
    filho.on('error', manual);
    filho.on('exit', (codigo) => { if (codigo) manual(); });
    filho.unref();
  } catch {
    manual();
  }
}
