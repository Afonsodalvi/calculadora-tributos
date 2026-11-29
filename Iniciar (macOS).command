#!/bin/bash
# Calculadora de tributos no macOS: dê dois cliques neste arquivo no Finder.
# Ele abre o Terminal, confere o Node.js, instala o que falta na primeira vez e abre o navegador.
# Se o macOS bloquear o arquivo na primeira vez: clique em "Concluído", abra Ajustes do Sistema >
# Privacidade e Segurança e clique em "Abrir Mesmo Assim" (confirme de novo). No macOS 14 ou anterior,
# basta clicar no arquivo com o botão direito e escolher "Abrir". Só é preciso na primeira vez.
cd "$(dirname "$0")" || exit 1
exec /bin/bash ./iniciar.sh
