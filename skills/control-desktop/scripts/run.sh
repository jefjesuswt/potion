#!/usr/bin/env bash
# control-desktop: lanza el cliente desktop GPUI conectado al hub indicado sin tocar ~/.config/potion.
# Uso:
#   run.sh [--potion-home <dir>]
#   run.sh --url <ws-url> --token <token>
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$DIR/../../.." && pwd)"
MANIFEST="$REPO/gpui/Cargo.toml"

die() { echo "control-desktop: $*" >&2; exit 1; }

home="${POTION_HOME:-}"
url=""
token=""

while [ $# -gt 0 ]; do
  case "$1" in
    --potion-home)
      [ $# -ge 2 ] || die "falta la ruta tras --potion-home"
      home="$2"; shift 2 ;;
    --url)
      [ $# -ge 2 ] || die "falta la URL tras --url"
      url="$2"; shift 2 ;;
    --token)
      [ $# -ge 2 ] || die "falta el token tras --token"
      token="$2"; shift 2 ;;
    -h|--help)
      echo "Uso: run.sh [--potion-home <dir>] | [--url <ws> --token <tok>]"
      exit 0 ;;
    *)
      die "opción desconocida: $1" ;;
  esac
done

launch_args=()
if [ -n "$url" ] || [ -n "$token" ]; then
  [ -n "$url" ] && [ -n "$token" ] || die "--url y --token deben pasarse juntos"
  launch_args=(--url "$url" --token "$token")
elif [ -n "$home" ]; then
  [ -d "$home" ] || die "la carpeta POTION_HOME no existe: $home"
  launch_args=(--potion-home "$home")
fi

# shortcut: conserva el hook POTION_GRADLEW mientras app/desktopApp siga vivo hasta el retiro de mañana.
if [ -n "${POTION_GRADLEW:-}" ]; then
  if [ -n "${launch_args[*]:-}" ]; then
    exec "$POTION_GRADLEW" -p "$REPO/app" :desktopApp:run "--args=${launch_args[*]}"
  else
    exec "$POTION_GRADLEW" -p "$REPO/app" :desktopApp:run
  fi
elif [ -n "${POTION_DESKTOP_BIN:-}" ]; then
  exec "$POTION_DESKTOP_BIN" "${launch_args[@]}"
elif [ -x "$REPO/gpui/target/release/potion-gpui" ]; then
  exec "$REPO/gpui/target/release/potion-gpui" "${launch_args[@]}"
elif [ -x "$REPO/gpui/target/debug/potion-gpui" ]; then
  exec "$REPO/gpui/target/debug/potion-gpui" "${launch_args[@]}"
else
  exec cargo run --manifest-path "$MANIFEST" -- "${launch_args[@]}"
fi
