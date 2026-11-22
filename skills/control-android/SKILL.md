---
name: control-android
description: Maneja la app Android real con adb y deja evidencia (capturas, video, árbol de UI, logcat, memoria) para el tablero de Potion. Úsala para reproducir un bug, verificar una tarjeta o comprobar una pantalla en el emulador.
---

# control-android

Eres tus propios ojos sobre la app: no des nada por bueno sin mirarlo en el dispositivo.

## Reglas de la máquina (obligatorias)

- Hay **un solo emulador compartido**, `emulator-5556`. Antes de usarlo, `take`; al terminar, **siempre** `release`, también si algo falla.
- No arranques otro emulador ni uses otro dispositivo sin que el usuario lo diga. Si `ANDROID_SERIAL` apunta a un teléfono físico, pregunta antes.
- No dejes `adb logcat` corriendo al terminar.

## Uso

Todo pasa por `scripts/android.sh` (en la carpeta de esta skill). Cada comando que guarda algo imprime la ruta del archivo: esa ruta es la que adjuntas con `evidence_attach`.

```bash
export EVIDENCE_DIR=.potion/runs/<id-de-tarjeta>   # donde se guarda la evidencia
A=<ruta-de-esta-skill>/scripts/android.sh

$A take "verificar login"     # pide turno (kvm-turn)
$A launch com.example.app
$A ui-dump login              # árbol de UI: busca test tags y textos aquí, no adivines coordenadas
$A record-start
$A tap 540 1200 ; $A text "usuario@test" ; $A key KEYCODE_ENTER
$A record-stop login-flow     # → .potion/runs/<id>/login-flow-<fecha>.mp4
$A screenshot login-despues
$A logcat com.example.app     # solo los logs de la app
$A meminfo com.example.app
$A release                    # SIEMPRE
```

## Cómo verificar

1. Lee el feature map (`docs/features/<feature>.md`): estados esperados, test tags y datos de prueba.
2. Reproduce el camino del usuario. Si no puedes reproducir **dos veces**, el resultado es BLOCKED, con el motivo.
3. Captura **antes y después** (captura o video) y lo que explique el resultado (logcat, meminfo).
4. Adjunta cada archivo con `evidence_attach` y da el veredicto (PASS / FAIL / BLOCKED) apoyado en esos ids.
5. Un build verde o un "ya funciona" no son evidencia.
