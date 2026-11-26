#!/usr/bin/env bash
# Sobe o PDV em modo desenvolvimento com CDP aberto (para os testes e2e).
# Uso: scripts/dev-app.sh [--fresh]   (--fresh apaga data/ antes de subir)
set -u
cd "$(dirname "$0")/.."

PORT="${CDP_PORT:-9222}"
PATTERN='node_modules/electron/dist/electron'

# Encerra instâncias anteriores sem casar com este script.
for pid in $(pgrep -f "$PATTERN" || true); do
  [ "$pid" = "$$" ] && continue
  kill "$pid" 2>/dev/null || true
done
sleep 1

if [ "${1:-}" = "--fresh" ]; then
  rm -rf data
  echo "dados apagados (banco novo será criado)"
fi

export DISPLAY="${DISPLAY:-:1}"
unset ELECTRON_RUN_AS_NODE
exec ./node_modules/electron/dist/electron . --remote-debugging-port="$PORT" --no-sandbox
