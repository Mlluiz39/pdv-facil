#!/usr/bin/env bash
# Inicia o PDV Fácil (Electron) via WSLg sem precisar abrir terminal manualmente.
set -u
cd "$(dirname "$0")/.."

export DISPLAY="${DISPLAY:-:0}"

# No WSLg sem as dependências do Electron instaladas no sistema, as bibliotecas
# ficam em um diretório local (libnspr4, libnss3, libasound etc.).
if [ -z "${LD_LIBRARY_PATH:-}" ] && [ -d "$HOME/electron-libs/root/usr/lib/x86_64-linux-gnu" ]; then
  export LD_LIBRARY_PATH="$HOME/electron-libs/root/usr/lib/x86_64-linux-gnu"
fi

command -v node >/dev/null 2>&1 || export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$PATH"

unset ELECTRON_RUN_AS_NODE
exec ./node_modules/electron/dist/electron . --no-sandbox