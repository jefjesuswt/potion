#!/usr/bin/env bash
# control-desktop: captura la ventana de Potion en Linux (Hyprland + grim) y guarda el PNG en EVIDENCE_DIR.
# Imprime únicamente la ruta del archivo generado (para evidence_attach).
set -euo pipefail

NAME="${1:-desktop}"
TITLE="${POTION_WINDOW_TITLE:-Potion}"
EVIDENCE_DIR="${EVIDENCE_DIR:-.potion/runs/manual}"

die() { echo "control-desktop: $*" >&2; exit 1; }

command -v hyprctl >/dev/null || die "hyprctl no está instalado (usa capture.ps1 en Windows)"
command -v grim >/dev/null || die "grim no está instalado"
command -v python3 >/dev/null || die "python3 no está instalado"

clients="$(hyprctl -j clients 2>/dev/null || true)"
[ -n "$clients" ] || die "hyprctl no devolvió ventanas activas"

geom="$(printf '%s' "$clients" | python3 -c '
import json, sys
title = sys.argv[1]
clients = json.load(sys.stdin)
visible = [c for c in clients if c.get("mapped", True) and c.get("size", [0, 0])[0] > 0 and c.get("size", [0, 0])[1] > 0]
exact = [c for c in visible if c.get("title", "") == title]
match = exact[0] if exact else next((c for c in visible if title.lower() in c.get("title", "").lower()), None)
if not match:
    sys.exit(2)
x, y = match["at"]
w, h = match["size"]
print(f"{x},{y} {w}x{h}")
' "$TITLE")" || die "no hay ninguna ventana abierta con título \"$TITLE\""

mkdir -p "$EVIDENCE_DIR"
out_file="$EVIDENCE_DIR/${NAME}-$(date +%Y%m%d-%H%M%S).png"
grim -g "$geom" "$out_file"
echo "$out_file"
