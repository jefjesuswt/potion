#!/usr/bin/env bash
# control-desktop: lanza :desktopApp:run conectado al hub indicado sin tocar ~/.config/potion.
# Uso:
#   run.sh [--potion-home <dir>]
#   run.sh --url <ws-url> --token <token>
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$DIR/../../.." && pwd)"
APP="$REPO/app"
GRADLEW="${POTION_GRADLEW:-$APP/gradlew}"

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

if [ -n "$url" ] || [ -n "$token" ]; then
  [ -n "$url" ] && [ -n "$token" ] || die "--url y --token deben pasarse juntos"
  exec "$GRADLEW" -p "$APP" :desktopApp:run "--args=--url $url --token $token"
elif [ -n "$home" ]; then
  [ -d "$home" ] || die "la carpeta POTION_HOME no existe: $home"
  exec "$GRADLEW" -p "$APP" :desktopApp:run "--args=--potion-home $home"
else
  exec "$GRADLEW" -p "$APP" :desktopApp:run
fi
