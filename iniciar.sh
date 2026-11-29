#!/usr/bin/env bash
# Calculadora de tributos: inicia a calculadora neste computador (Linux; no macOS use o
# "Iniciar (macOS).command", que chama este arquivo).
#   1. confere o Node.js LTS;
#   2. na primeira vez (ou quando as dependências mudam) roda "npm ci";
#   3. roda "npm start" e abre o navegador.
# No terminal: ./iniciar.sh   (ou: bash iniciar.sh)
set -u
cd "$(dirname "$0")" || exit 1

LINK_NODE='https://nodejs.org/pt-br/download'
MARCA='node_modules/.calculadora-tributos-instalacao'

# Started by a file manager without a terminal (Linux): reopen inside one so the messages show.
if [ -z "${CALCULADORA_TERMINAL:-}" ] && [ "$(uname -s)" = Linux ] && [ ! -t 0 ] && [ ! -t 1 ] \
  && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  export CALCULADORA_TERMINAL=1
  script="$PWD/$(basename "$0")"
  for t in "gnome-terminal --" "konsole -e" "xfce4-terminal -x" "xterm -e" "x-terminal-emulator -e"; do
    # shellcheck disable=SC2086
    if command -v ${t%% *} >/dev/null 2>&1; then exec $t bash "$script"; fi
  done
fi

pausar() {
  # keep the window open when it was opened by a double click (stdin is that window)
  if [ -t 0 ]; then
    printf '\nPressione Enter para fechar esta janela.'
    read -r _ || true
  fi
}

# Node.js installed by Homebrew or a version manager is not on the PATH of a double-clicked script.
if ! command -v node >/dev/null 2>&1; then
  for d in /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin" "$HOME/.asdf/shims" "$HOME/.local/share/mise/shims" "$HOME/.local/bin"; do
    [ -x "$d/node" ] && PATH="$PATH:$d"
  done
  if ! command -v node >/dev/null 2>&1 && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
    # shellcheck disable=SC1091
    . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" >/dev/null 2>&1
  fi
  export PATH
fi

if ! command -v node >/dev/null 2>&1; then
  echo "A calculadora precisa do Node.js LTS atualizado (22.22.2+, 24.15+ ou 26), e ele não foi encontrado neste computador."
  echo "Instale a versão LTS em $LINK_NODE e depois abra este arquivo de novo."
  pausar
  exit 1
fi
if ! node --input-type=module -e "import { nodeSuportado } from './src/http/versao-node.js';process.exitCode=nodeSuportado()?0:1" >/dev/null 2>&1; then
  echo "Este computador tem o Node.js $(node --version 2>/dev/null), mas a calculadora precisa do Node.js LTS atualizado (22.22.2+, 24.15+ ou 26)."
  echo "Instale a versão LTS em $LINK_NODE e depois abra este arquivo de novo."
  pausar
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "O npm (que vem junto com o Node.js) não foi encontrado. Reinstale o Node.js LTS em $LINK_NODE."
  pausar
  exit 1
fi

# First run, or package-lock.json changed since the last install (git pull, new ZIP).
if ! node -e "const f=require('fs'),c=require('crypto');let s='';try{s=f.readFileSync('$MARCA','utf8')}catch(e){}process.exit(s===c.createHash('sha256').update(f.readFileSync('package-lock.json')).update(process.platform+process.arch).digest('hex')?0:1)" >/dev/null 2>&1; then
  echo "Instalando o que a calculadora precisa (só na primeira vez; leva alguns minutos e precisa de internet)..."
  if ! npm ci --no-audit --no-fund --loglevel=error; then
    echo
    echo "Não foi possível instalar. Confira a conexão com a internet e abra este arquivo de novo."
    pausar
    exit 1
  fi
  node -e "const f=require('fs'),c=require('crypto');f.writeFileSync('$MARCA',c.createHash('sha256').update(f.readFileSync('package-lock.json')).update(process.platform+process.arch).digest('hex'))"
fi

echo
echo "Para fechar a calculadora, feche esta janela (ou aperte Ctrl+C)."
echo
# Ctrl+C reaches the calculator, which closes cleanly; this script carries on to the message below.
trap 'echo' INT
ABRIR_NAVEGADOR=1 npm start
codigo=$?
trap - INT
echo
if [ "$codigo" -eq 0 ] || [ "$codigo" -eq 130 ]; then
  echo "A calculadora foi fechada."
else
  echo "A calculadora parou com um erro (veja as mensagens acima)."
fi
pausar
exit "$codigo"
