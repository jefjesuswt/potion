#!/usr/bin/env bash
# control-android: maneja un dispositivo Android con adb y guarda evidencia para el tablero de Potion.
# Uso: android.sh <comando> [args]   (ver SKILL.md)
#   Variables: ANDROID_SERIAL (dispositivo; por defecto emulator-5556), EVIDENCE_DIR (por defecto .potion/runs/manual),
#              POTION_SESSION (nombre para kvm-turn; por defecto potion-$PPID).
set -euo pipefail

SERIAL="${ANDROID_SERIAL:-emulator-5556}"
EVIDENCE_DIR="${EVIDENCE_DIR:-.potion/runs/manual}"
SESSION="${POTION_SESSION:-potion-$PPID}"
ADB=(adb -s "$SERIAL")

stamp() { date +%Y%m%d-%H%M%S; }
out() { mkdir -p "$EVIDENCE_DIR"; printf '%s/%s-%s.%s' "$EVIDENCE_DIR" "$1" "$(stamp)" "$2"; }
die() { echo "control-android: $*" >&2; exit 1; }
need_device() { "${ADB[@]}" get-state >/dev/null 2>&1 || die "el dispositivo $SERIAL no está conectado (adb devices)"; }

cmd="${1:-}"; shift || true
case "$cmd" in
  take)      # Pide turno del emulador compartido (regla ram.md). Sin kvm-turn, avisa y sigue.
    if command -v kvm-turn >/dev/null; then kvm-turn take "$SESSION" "${1:-verificación de Potion}";
    else echo "control-android: kvm-turn no está instalado; asegúrate de que nadie más usa $SERIAL" >&2; fi ;;
  release)   # Suelta el turno. Hazlo SIEMPRE al terminar.
    if command -v kvm-turn >/dev/null; then kvm-turn release "$SESSION"; fi ;;
  screenshot) need_device; f=$(out "${1:-screen}" png); "${ADB[@]}" exec-out screencap -p > "$f"; echo "$f" ;;
  record-start)  # Graba hasta 180 s en el dispositivo; para con record-stop.
    need_device; "${ADB[@]}" shell "screenrecord --time-limit 180 /sdcard/potion-rec.mp4" >/dev/null 2>&1 &
    echo $! > "$EVIDENCE_DIR/.record.pid" 2>/dev/null || { mkdir -p "$EVIDENCE_DIR"; echo $! > "$EVIDENCE_DIR/.record.pid"; }
    echo "grabando (pid $(cat "$EVIDENCE_DIR/.record.pid"))" ;;
  record-stop)
    need_device; "${ADB[@]}" shell "pkill -INT screenrecord" >/dev/null 2>&1 || true
    [ -f "$EVIDENCE_DIR/.record.pid" ] && { wait "$(cat "$EVIDENCE_DIR/.record.pid")" 2>/dev/null || true; rm -f "$EVIDENCE_DIR/.record.pid"; }
    sleep 1; f=$(out "${1:-flow}" mp4); "${ADB[@]}" pull /sdcard/potion-rec.mp4 "$f" >/dev/null; "${ADB[@]}" shell rm -f /sdcard/potion-rec.mp4; echo "$f" ;;
  ui-dump)   # Árbol de UI (para encontrar test tags / textos sin mirar la pantalla).
    need_device; f=$(out "${1:-ui}" xml); "${ADB[@]}" exec-out uiautomator dump /dev/tty | sed 's#UI hierchary dumped to: /dev/tty##' > "$f"; echo "$f" ;;
  tap)       need_device; [ $# -eq 2 ] || die "uso: tap <x> <y>"; "${ADB[@]}" shell input tap "$1" "$2" ;;
  text)      need_device; [ $# -ge 1 ] || die "uso: text <texto>"; "${ADB[@]}" shell input text "$(printf '%s' "$*" | sed 's/ /%s/g')" ;;
  key)       need_device; [ $# -eq 1 ] || die "uso: key <KEYCODE_BACK|KEYCODE_HOME|…>"; "${ADB[@]}" shell input keyevent "$1" ;;
  launch)    need_device; [ $# -eq 1 ] || die "uso: launch <paquete>"; "${ADB[@]}" shell monkey -p "$1" -c android.intent.category.LAUNCHER 1 >/dev/null ;;
  logcat)    # Últimas líneas del log, filtradas opcionalmente por paquete.
    need_device; f=$(out "${2:-logcat}" log)
    if [ -n "${1:-}" ]; then pid=$("${ADB[@]}" shell pidof "$1" | tr -d '\r'); [ -n "$pid" ] || die "$1 no está corriendo"; "${ADB[@]}" logcat -d --pid="$pid" -t 500 > "$f";
    else "${ADB[@]}" logcat -d -t 500 > "$f"; fi; echo "$f" ;;
  meminfo)   need_device; [ $# -ge 1 ] || die "uso: meminfo <paquete>"; f=$(out "meminfo" txt); "${ADB[@]}" shell dumpsys meminfo "$1" > "$f"; echo "$f" ;;
  gfxinfo)   need_device; [ $# -ge 1 ] || die "uso: gfxinfo <paquete>"; f=$(out "gfxinfo" txt); "${ADB[@]}" shell dumpsys gfxinfo "$1" > "$f"; echo "$f" ;;
  *) die "comandos: take, release, screenshot, record-start, record-stop, ui-dump, tap, text, key, launch, logcat, meminfo, gfxinfo" ;;
esac
