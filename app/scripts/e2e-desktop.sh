#!/usr/bin/env bash
# Prueba de punta a punta de la fase 1c: hub real (Claude haiku, gasta poca cuota) + app de escritorio en un test de Compose.
#   app/scripts/e2e-desktop.sh [carpeta-de-evidencia]
set -euo pipefail
APP=$(cd "$(dirname "$0")/.." && pwd)
HUB="$APP/../hub"
WORK=$(mktemp -d -t potion-e2e-XXXXXX)
EVIDENCE=${1:-$APP/desktopApp/build/e2e}
PORT=${POTION_E2E_PORT:-7391}

mkdir -p "$WORK/home/personas/kai" "$WORK/project"
cat > "$WORK/home/personas/kai/persona.yaml" <<YAML
id: kai
name: Kai
role: worker
model: haiku
color: teal
maxTurns: 12
tools:
  allow: []
YAML
echo "Respondes en español, muy breve. Haces exactamente lo que se te pide." > "$WORK/home/personas/kai/soul.md"
echo "port: $PORT" > "$WORK/home/config.yaml"
# El proyecto es un repo git con un commit, para que la vista "Changes" tenga algo que comparar.
git -C "$WORK/project" init -q -b main && echo "# e2e" > "$WORK/project/README.md" \
  && git -C "$WORK/project" -c user.email=e2e@potion -c user.name=e2e add . \
  && git -C "$WORK/project" -c user.email=e2e@potion -c user.name=e2e commit -q -m inicio

(cd "$HUB" && POTION_HOME="$WORK/home" exec bun src/main.ts) > "$WORK/hub.log" 2>&1 &
HUB_PID=$!
trap 'kill $HUB_PID 2>/dev/null || true; wait $HUB_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do [ -s "$WORK/home/token" ] && grep -q escuchando "$WORK/hub.log" && break; sleep 0.2; done

export JAVA_HOME=${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk}
POTION_E2E_HOME="$WORK/home" POTION_E2E_PROJECT="$WORK/project" POTION_E2E_EVIDENCE="$EVIDENCE" \
  "$APP/gradlew" -p "$APP" :desktopApp:test --tests '*DesktopE2ETest*' --rerun -q
echo "Evidencia en $EVIDENCE · log del hub: $WORK/hub.log"
