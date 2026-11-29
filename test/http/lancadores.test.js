// Double-click launchers at the repository root. iniciar.sh (Linux) and "Iniciar (macOS).command"
// run here against a copy with a fake npm on the PATH (nothing is installed, no browser opens);
// "Iniciar (Windows).bat" is only checked as text (CRLF, UTF-8 code page first, same steps).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, chmodSync, statSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { raiz } from '../lib/servidor.js';

const NODE = process.execPath;
const SH = 'iniciar.sh';
const MAC = 'Iniciar (macOS).command';
const WIN = 'Iniciar (Windows).bat';
const temBash = spawnSync('bash', ['-c', 'exit 0']).status === 0;

/** Temporary project with the launchers, a package.json/lock and a fake npm that only logs. */
function projeto({ instalacaoFalha = false, startFalha = false, nodeAntigo = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'lancador-'));
  const bin = mkdtempSync(join(tmpdir(), 'lancador-bin-'));
  for (const f of [SH, MAC]) { copyFileSync(join(raiz, f), join(dir, f)); chmodSync(join(dir, f), 0o755); }
  mkdirSync(join(dir, 'src/http'), { recursive: true });
  copyFileSync(join(raiz, 'src/http/versao-node.js'), join(dir, 'src/http/versao-node.js'));
  writeFileSync(join(dir, 'package.json'), '{"name":"x","type":"module"}');
  writeFileSync(join(dir, 'package-lock.json'), '{"lockfileVersion":3}');
  const log = join(bin, 'npm.log');
  writeFileSync(join(bin, 'npm'), `#!/bin/sh
echo "$PWD|$*|ABRIR_NAVEGADOR=\${ABRIR_NAVEGADOR:-}" >> "${log}"
if [ "$1" = ci ]; then mkdir -p node_modules; exit ${instalacaoFalha ? 1 : 0}; fi
exit ${startFalha ? 1 : 0}
`);
  chmodSync(join(bin, 'npm'), 0o755);
  if (nodeAntigo) {
    writeFileSync(join(bin, 'node'), '#!/bin/sh\nif [ "$1" = --version ]; then echo v20.11.0; exit 0; fi\nexit 1\n');
    chmodSync(join(bin, 'node'), 0o755);
  }
  const PATH = [bin, dirname(NODE), '/usr/bin', '/bin'].join(delimiter);
  const rodar = (arquivo = SH, { cwd = dir, script } = {}) => new Promise((resolve) => {
    execFile('bash', [script ?? join(dir, arquivo)], { cwd, env: { PATH, HOME: dir, CALCULADORA_TERMINAL: '1' }, timeout: 60_000 },
      (e, stdout, stderr) => resolve({ codigo: e ? e.code : 0, saida: stdout + stderr }));
  });
  const chamadas = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);
  return { dir, rodar, chamadas, limpar: () => { rmSync(dir, { recursive: true, force: true }); rmSync(bin, { recursive: true, force: true }); } };
}

test('arquivos dos lançadores: executáveis, finais de linha certos, sintaxe do bash ok', { skip: !temBash && 'sem bash' }, () => {
  for (const f of [SH, MAC]) {
    const texto = readFileSync(join(raiz, f), 'utf8');
    assert.ok(texto.startsWith('#!/'), f);
    assert.ok(!texto.includes('\r'), `${f}: só LF`);
    if (process.platform !== 'win32') assert.ok(statSync(join(raiz, f)).mode & 0o111, `${f} executável (chmod +x)`);
    assert.equal(spawnSync('bash', ['-n', join(raiz, f)]).status, 0, `${f}: sintaxe`);
  }
  const bat = readFileSync(join(raiz, WIN));
  const texto = bat.toString('utf8');
  assert.equal(bat[0], '@'.charCodeAt(0), 'sem BOM');
  assert.equal(texto.split('\r\n').length, texto.split('\n').length, '.bat com CRLF em todas as linhas');
  const ateChcp = texto.slice(0, texto.indexOf('chcp 65001'));
  assert.ok(/^[\x20-\x7e\r\n]*$/.test(ateChcp), 'nada fora do ASCII antes do chcp 65001');
  for (const trecho of ['pushd "%~dp0"', 'call npm ci', 'set "ABRIR_NAVEGADOR=1"', 'call npm start', 'Para fechar a calculadora, feche esta janela',
    'https://nodejs.org', '22.22.2', 'package-lock.json', 'pause']) {
    assert.ok(texto.includes(trecho), `.bat sem ${trecho}`);
  }
  // inside ( ... ) blocks cmd would end the block at the first ")" of a message: the .bat uses goto only
  assert.doesNotMatch(texto, /^\s*if [^\r\n]*\($/m);
});

test('iniciar.sh: primeira vez instala, depois só inicia; reinstala quando o package-lock.json muda', { skip: !temBash && 'sem bash' }, async () => {
  const p = projeto();
  try {
    let r = await p.rodar();
    assert.equal(r.codigo, 0, r.saida);
    assert.deepEqual(p.chamadas().map((l) => l.split('|').slice(1).join('|')), ['ci --no-audit --no-fund --loglevel=error|ABRIR_NAVEGADOR=', 'start|ABRIR_NAVEGADOR=1']);
    assert.ok(p.chamadas().every((l) => l.startsWith(`${p.dir}|`)), 'roda na pasta do projeto');
    assert.match(r.saida, /Instalando o que a calculadora precisa/);
    assert.match(r.saida, /Para fechar a calculadora, feche esta janela/);
    assert.match(r.saida, /A calculadora foi fechada/);
    assert.ok(existsSync(join(p.dir, 'node_modules', '.calculadora-tributos-instalacao')));

    r = await p.rodar();
    assert.equal(r.codigo, 0, r.saida);
    assert.equal(p.chamadas().length, 3, 'segunda vez: só npm start');
    assert.doesNotMatch(r.saida, /Instalando/);

    writeFileSync(join(p.dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}');
    r = await p.rodar();
    assert.deepEqual(p.chamadas().slice(3).map((l) => l.split('|')[1]), ['ci --no-audit --no-fund --loglevel=error', 'start']);
  } finally { p.limpar(); }
});

test('"Iniciar (macOS).command" roda o iniciar.sh na própria pasta, de onde quer que seja aberto', { skip: !temBash && 'sem bash' }, async () => {
  const p = projeto();
  try {
    const r = await p.rodar(MAC, { cwd: tmpdir() });
    assert.equal(r.codigo, 0, r.saida);
    assert.deepEqual(p.chamadas().map((l) => l.split('|').slice(0, 2).join('|')), [`${p.dir}|ci --no-audit --no-fund --loglevel=error`, `${p.dir}|start`]);
  } finally { p.limpar(); }
});

test('iniciar.sh: falhas explicadas em português (Node antigo ou ausente, instalação, calculadora)', { skip: !temBash && 'sem bash' }, async () => {
  let p = projeto({ nodeAntigo: true });
  try {
    const r = await p.rodar();
    assert.equal(r.codigo, 1);
    assert.match(r.saida, /Node\.js v20\.11\.0, mas a calculadora precisa do Node\.js LTS atualizado/);
    assert.match(r.saida, /https:\/\/nodejs\.org/);
    assert.deepEqual(p.chamadas(), []);
  } finally { p.limpar(); }

  // no node anywhere: the copy looks for it only in a folder that does not exist
  p = projeto();
  try {
    const texto = readFileSync(join(p.dir, SH), 'utf8');
    const semNode = texto.replace(/for d in \/opt\/homebrew\/bin[^;]*;/, 'for d in /nao/existe;').replaceAll('$HOME/.nvm', '/nao/existe');
    assert.notEqual(semNode, texto);
    writeFileSync(join(p.dir, 'sem-node.sh'), semNode);
    const r = await new Promise((resolve) => execFile('/bin/bash', [join(p.dir, 'sem-node.sh')], { env: { PATH: '/usr/bin:/bin', HOME: p.dir, CALCULADORA_TERMINAL: '1' } },
      (e, stdout) => resolve({ codigo: e ? e.code : 0, saida: stdout })));
    if (spawnSync('/bin/sh', ['-c', 'command -v node'], { env: { PATH: '/usr/bin:/bin' } }).status !== 0) {
      assert.equal(r.codigo, 1, r.saida);
      assert.match(r.saida, /precisa do Node\.js LTS atualizado .* e ele não foi encontrado/);
    }
  } finally { p.limpar(); }

  p = projeto({ instalacaoFalha: true });
  try {
    const r = await p.rodar();
    assert.equal(r.codigo, 1);
    assert.match(r.saida, /Não foi possível instalar/);
    assert.deepEqual(p.chamadas().map((l) => l.split('|')[1]), ['ci --no-audit --no-fund --loglevel=error'], 'não tenta iniciar');
    assert.equal(existsSync(join(p.dir, 'node_modules', '.calculadora-tributos-instalacao')), false, 'tenta instalar de novo na próxima vez');
  } finally { p.limpar(); }

  p = projeto({ startFalha: true });
  try {
    const r = await p.rodar();
    assert.equal(r.codigo, 1);
    assert.match(r.saida, /parou com um erro/);
  } finally { p.limpar(); }
});
