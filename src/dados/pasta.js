// Where the local data file (dados.db) lives: DATA_DIR, or the usual per-user data folder of
// each OS. Nothing is created here: the folder appears on the first write (see armazem.js).
import { homedir } from 'node:os';
import path from 'node:path';

export const NOME_ARQUIVO = 'dados.db';

/**
 * Data folder for this OS (absolute):
 *  - DATA_DIR when set (relative paths resolved against the working directory);
 *  - macOS:   ~/Library/Application Support/Calculadora de Tributos
 *  - Windows: %APPDATA%\Calculadora de Tributos
 *  - Linux:   ${XDG_DATA_HOME:-~/.local/share}/calculadora-tributos
 */
export function pastaDados({ env = process.env, plataforma = process.platform, casa = homedir() } = {}) {
  if (env.DATA_DIR && env.DATA_DIR.trim()) return path.resolve(env.DATA_DIR.trim());
  if (plataforma === 'win32') {
    const p = path.win32;
    const appdata = env.APPDATA && p.isAbsolute(env.APPDATA) ? env.APPDATA : p.join(casa, 'AppData', 'Roaming');
    return p.join(appdata, 'Calculadora de Tributos');
  }
  const p = path.posix;
  if (plataforma === 'darwin') return p.join(casa, 'Library', 'Application Support', 'Calculadora de Tributos');
  // XDG: a relative XDG_DATA_HOME is invalid and must be ignored
  const xdg = env.XDG_DATA_HOME && p.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : p.join(casa, '.local', 'share');
  return p.join(xdg, 'calculadora-tributos');
}
