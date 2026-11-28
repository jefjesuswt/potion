#!/usr/bin/env bash
# Prueba de punta a punta del tablero y la evidencia: hub real (sin Claude) + app de escritorio en un test de Compose.
#   app/scripts/e2e-board.sh [carpeta-de-evidencia]
set -euo pipefail
APP=$(cd "$(dirname "$0")/.." && pwd)
HUB="$APP/../hub"
WORK=$(mktemp -d -t potion-board-XXXXXX)
command -v cygpath >/dev/null && WORK=$(cygpath -m "$WORK") # Git Bash en Windows: rutas que entienda bun
EVIDENCE=${1:-$APP/desktopApp/build/e2e-board}
PORT=${POTION_E2E_PORT:-7392}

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
for _ in $(seq 1 50); do [ -s "$WORK/home/token" ] && grep -q escuchando "$WORK/hub.log" && break; sleep 0.2; done

(cd "$HUB" && bun scripts/seed-board.ts "ws://127.0.0.1:$PORT/ws" "$(cat "$WORK/home/token")" "$WORK/project/potion" "$APP/../design/icon/potion-icon-512.png")
POTION_E2E_HOME="$WORK/home" POTION_E2E_EVIDENCE="$EVIDENCE" \
  "$APP/gradlew" -p "$APP" :desktopApp:test --tests '*BoardE2ETest*' --rerun -q
echo "Evidencia en $EVIDENCE · log del hub: $WORK/hub.log"
