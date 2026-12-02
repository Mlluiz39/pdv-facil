#!/usr/bin/env bash
# Gera o instalador NSIS (.exe) e o executável portátil do Windows.
#
# Em Linux, o electron-builder precisa de Wine para montar o desinstalador do
# NSIS. Este script usa um Wine portátil (sem precisar de root) quando o Wine
# do sistema não está disponível.
#
# Uso: scripts/build-windows.sh [--dir]
#   --dir   gera apenas a pasta win-unpacked (sem instalador, não precisa Wine)
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="nsis portable"
if [ "${1:-}" = "--dir" ]; then
  TARGET=""
fi

if ! command -v wine >/dev/null 2>&1; then
  WINE_PORTABLE="${WINE_PORTABLE_DIR:-$HOME/.local/opt/wine-proton-11.0-3-amd64-wow64}"
  if [ -x "$WINE_PORTABLE/bin/wine" ]; then
    export PATH="$WINE_PORTABLE/bin:$PATH"
    export WINEPREFIX="${WINEPREFIX:-$HOME/.wine-eb}"
    export WINEDEBUG=-all
    echo "• usando Wine portátil: $WINE_PORTABLE"
  else
    echo "! Wine não encontrado e nenhum Wine portátil em $WINE_PORTABLE" >&2
    echo "  Baixe um build em https://github.com/Kron4ek/Wine-Builds/releases" >&2
    echo "  e extraia em $WINE_PORTABLE (ou rode com --dir para pular o instalador)." >&2
    exit 1
  fi
fi

python3 scripts/make-icons.py

if [ -z "$TARGET" ]; then
  # Sem instalador não há Wine para o rcedit: desliga a edição do .exe
  # (ícone e propriedades de versão só entram no build feito no Windows).
  npx electron-builder --win --x64 --dir -c.win.signAndEditExecutable=false
else
  # shellcheck disable=SC2086
  npx electron-builder --win $TARGET --x64
fi

echo
echo "Artefatos em dist/:"
ls -lh dist/*.exe 2>/dev/null || true
