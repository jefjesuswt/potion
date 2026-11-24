# 0035 — Skill control-desktop y verificación de escritorio por test tag (D3 parte 2)

- **Fecha**: 2026-11-24
- **Estado**: aceptado

## Contexto
Para verificar tarjetas de escritorio desde `verify-feature`, faltaba una skill equivalente a `control-android` (`skills/control-android/`): una forma reproducible de arrancar la app contra un hub concreto, capturar la ventana y guiar la verificación de estados sin clicar por coordenadas frágiles.

## Decisión
- **Interacción por test tag (`runComposeUiTest`), nunca por coordenadas**:
  - `skills/control-desktop/SKILL.md` documenta cómo traducir cada fila de `docs/features/<feature>.md` en tests `runComposeUiTest` usando `onNodeWithTag` / `onNodeWithText` y las utilidades `shot` / `shotDialog` / `shotPopup` de `E2eSupport.kt`.
- **Arranque aislado (`scripts/run.sh` + `LocalHub.kt` / `Main.kt`)**:
  - `Main.kt` y `LocalHub.kt` aceptan `--potion-home <dir>` o `--url <ws> --token <tok>` para guardar `endpoint.json` y `last-seq` fuera de `~/.config/potion`, evitando que pruebas o demos pisen el emparejamiento del usuario.
  - `scripts/run.sh` lanza `:desktopApp:run` respetando `ram.md` (sin `--no-daemon`).
- **Captura de ventana real (`scripts/capture.ps1` y `scripts/capture.sh`)**:
  - En Windows (`capture.ps1`): localiza la ventana por título y captura con `DwmGetWindowAttribute` + `PrintWindow` (con fallback `GetWindowRect` / `CopyFromScreen`).
  - En Linux Hyprland/Wayland (`capture.sh`): localiza la ventana en `hyprctl -j clients` y captura su geometría con `grim`.
  - Ambos guardan `<EVIDENCE_DIR>/<nombre>-<fecha>.png` e imprimen solo la ruta para pasarla a `evidence_attach`.

## Verificación
- Tests unitarios de `parseLaunchArgs` en `app/desktopApp/src/test/.../LocalHubTest.kt`.
- Tests de `run.sh` y `capture.sh` (con `gradlew`, `hyprctl` y `grim` simulados) y comprobación de `capture.ps1` en `hub/test/control-desktop.test.ts`.
- Prueba manual de `capture.sh` sobre una ventana abierta real con `hyprctl` + `grim`.
