#!/bin/bash
# Calculadora de tributos no macOS: dê dois cliques neste arquivo no Finder.
# Ele abre o Terminal, confere o Node.js, instala o que falta na primeira vez e abre o navegador.
# Se o macOS bloquear o arquivo na primeira vez: clique em "Concluído", abra Ajustes do Sistema >
# Privacidade e Segurança e clique em "Abrir Mesmo Assim" (confirme de novo). No macOS 14 ou anterior,
# basta clicar no arquivo com o botão direito e escolher "Abrir". Só é preciso na primeira vez.
cd "$(dirname "$0")" || exit 1

# O Homebrew instala versões LTS alternativas fora do PATH padrão do Finder.
verificar_node() {
  "$1" --input-type=module -e "import { nodeSuportado } from './src/http/versao-node.js';process.exitCode=nodeSuportado()?0:1" >/dev/null 2>&1
}
if ! verificar_node node; then
  for prefixo in /opt/homebrew/opt /usr/local/opt; do
    for versao in 24 26 22; do
      bin="$prefixo/node@$versao/bin"
      if [ -x "$bin/npm" ] && verificar_node "$bin/node"; then
        export PATH="$bin:$PATH"
        break 2
      fi
    done
  done
fi
exec /bin/bash ./iniciar.sh
