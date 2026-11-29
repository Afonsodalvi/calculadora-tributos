// npm start: prepares the interface (scripts/preparar-interface.mjs, in a child process that ends
// before the server opens, so Vite never stays loaded in the server), then opens the server in
// THIS process. One process for npm to signal: `kill <pid of npm>` or a service manager stops the
// server too, and it never stays behind holding the port. Works the same on Windows (no `exec`).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exigirNodeSuportado } from '../src/http/versao-node.js';

exigirNodeSuportado();
spawnSync(process.execPath, [fileURLToPath(new URL('./preparar-interface.mjs', import.meta.url))], { stdio: 'inherit' });
await import('../server.js');
