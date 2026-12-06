#!/usr/bin/env bash
# Prueba de punta a punta del tablero y la evidencia: hub real (sin Claude) + app de escritorio en un test de Compose.
#   app/scripts/e2e-board.sh [carpeta-de-evidencia]
set -euo pipefail
APP=$(cd "$(dirname "$0")/.." && pwd)
HUB="$APP/../hub"
WORK=$(mktemp -d -t potion-board-XXXXXX)
command -v cygpath >/dev/null && WORK=$(cygpath -m "$WORK") # Git Bash en Windows: rutas que entienda bun
EVIDENCE=${1:-$APP/desktopApp/build/e2e-board}
# Puerto libre por corrida: el 7392 fijo chocaba cuando dos worktrees corrían este script a la vez
# (EADDRINUSE en uno y el seed del otro contra un hub que no era el suyo). POTION_E2E_PORT lo fija.
if [ -n "${POTION_E2E_PORT:-}" ]; then
  PORT=$POTION_E2E_PORT
else
  PORT=$(bun -e 'const net = require("node:net"); const s = net.createServer(); s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });')
fi

for p in ada:coordinador:purple kai:worker:teal vera:verificador:amber; do
  IFS=: read -r id role color <<<"$p"
  mkdir -p "$WORK/home/personas/$id"
  printf 'id: %s\nname: %s\nrole: %s\nmodel: haiku\ncolor: %s\n' "$id" "${id^}" "$role" "$color" > "$WORK/home/personas/$id/persona.yaml"
  echo "Persona de prueba." > "$WORK/home/personas/$id/soul.md"
done
mkdir -p "$WORK/project/potion"
printf 'port: %s\nclaudeExecutable: unused\nsearch:\n  autostart: false\n' "$PORT" > "$WORK/home/config.yaml"

(cd "$HUB" && POTION_HOME="$WORK/home" exec bun src/main.ts) > "$WORK/hub.log" 2>&1 &
HUB_PID=$!
trap 'kill $HUB_PID 2>/dev/null || true; wait $HUB_PID 2>/dev/null || true' EXIT
ready=0
for _ in $(seq 1 50); do
  if [ -s "$WORK/home/token" ] && grep -q escuchando "$WORK/hub.log"; then ready=1; break; fi
  if ! kill -0 "$HUB_PID" 2>/dev/null; then
    echo "El hub de prueba no arrancó:" >&2
    cat "$WORK/hub.log" >&2
    exit 1
  fi
  sleep 0.2
done
if [ "$ready" != 1 ]; then
  echo "El hub de prueba no escuchó en 10 s:" >&2
  cat "$WORK/hub.log" >&2
  exit 1
fi

(cd "$HUB" && bun scripts/seed-board.ts "ws://127.0.0.1:$PORT/ws" "$(cat "$WORK/home/token")" "$WORK/project/potion" "$APP/../design/icon/potion-icon-512.png")
POTION_E2E_HOME="$WORK/home" POTION_E2E_EVIDENCE="$EVIDENCE" \
  "$APP/gradlew" -p "$APP" :desktopApp:test --tests '*BoardE2ETest*' --rerun -q
echo "Evidencia en $EVIDENCE · log del hub: $WORK/hub.log"
