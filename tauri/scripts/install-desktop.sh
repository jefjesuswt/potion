#!/usr/bin/env bash
# Dev packaging (docs/web-migration.md §1.6): build the Tauri shell and write
# ~/.local/share/applications/potion-tauri.desktop.
# Usage: tauri/scripts/install-desktop.sh [--release]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
args=()
profile="debug"
if [ "${1:-}" = "--release" ]; then
  args=(--release)
  profile="release"
fi
(cd "$root/src-tauri" && cargo build "${args[@]}")
bin="$root/src-tauri/target/$profile/potion-tauri"
[ -x "$bin" ] || { echo "no binary at $bin" >&2; exit 1; }
"$bin" --install-desktop
echo "Launch it from the app menu (Potion) or: $bin"
