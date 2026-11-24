---
name: control-desktop
description: Arranca la app de escritorio de Potion contra un hub, captura su ventana para evidencia y verifica estados e interacciones mediante tests `runComposeUiTest` por test tag (nunca clicando por coordenadas).
---

# control-desktop

Eres tus propios ojos sobre la app de escritorio (Linux y Windows): no des nada por bueno sin verlo en una captura o en un test `runComposeUiTest` en verde.

## Reglas obligatorias

- **Nada de clicar por coordenadas.** La interacción y las transiciones de estado del feature map se verifican siempre con tests `runComposeUiTest` usando `onNodeWithTag` / `onNodeWithText`.
- **Gradle (`ram.md`)**: nunca uses `--no-daemon`; al terminar una tanda de builds o tests, ejecuta `cd app && ./gradlew --stop` (si no hay otro build corriendo).
- **Limpieza**: si arrancaste un hub o la app de escritorio, detén esos procesos al terminar.

## Scripts de la skill

Todos viven en `scripts/` dentro de la carpeta de esta skill:

- `scripts/run.sh`: lanza `:desktopApp:run` contra un hub sin pisar `~/.config/potion/endpoint.json`:
  ```bash
  D=skills/control-desktop/scripts
  $D/run.sh --potion-home /tmp/potion-demo          # lee token y puerto de ese POTION_HOME
  $D/run.sh --url ws://127.0.0.1:7317/ws --token <tok>
  $D/run.sh                                          # usa ~/.config/potion
  ```
- Captura de la ventana real de Potion (imprime la ruta del PNG para pasarla a `evidence_attach`):
  - **Windows (PowerShell)**:
    ```powershell
    $env:EVIDENCE_DIR = ".potion/runs/<id-de-tarjeta>"
    powershell -ExecutionPolicy Bypass -File skills/control-desktop/scripts/capture.ps1 -Name desktop-despues
    ```
  - **Linux (Hyprland / Wayland con `hyprctl` y `grim`)**:
    ```bash
    export EVIDENCE_DIR=.potion/runs/<id-de-tarjeta>
    skills/control-desktop/scripts/capture.sh desktop-despues
    ```

## Cómo verificar una feature desde su feature map

1. Lee `docs/features/<feature>.md`: propósito, archivos, datos de prueba y la tabla **Estados esperados** (estado, cómo llegar, test tags y textos).
2. Revisa los tests existentes en `app/desktopApp/src/test/kotlin/dev/potion/desktop/` (por ejemplo `ArenaTest.kt`, `PersonaEvalsTest.kt`, `E2eSupport.kt`).
3. Para cada fila del feature map, escribe o amplía un `@Test` con `runComposeUiTest` que:
   - monte la pantalla o componente con `PotionTheme`;
   - alcance cada estado mediante `onNodeWithTag("...").performClick()` / `performScrollTo()` (nunca por coordenadas);
   - afirme cada `testTag` y texto esperado (`assertIsDisplayed()`, `assertIsEnabled()`, `assertDoesNotExist()`);
   - guarde capturas con `shot(dir, "nombre")` / `shotDialog(...)` / `shotPopup(...)` de `E2eSupport.kt` si hace falta evidencia visual sin ventana interactiva.
4. Ejecuta el test con:
   ```bash
   cd app && ./gradlew :desktopApp:test --tests '*<NombreTest>*' -q && ./gradlew --stop
   ```
5. Si necesitas comprobar la ventana viva conectada a un hub real, lánzala con `scripts/run.sh`, toma captura antes/después con `capture.sh` o `capture.ps1` y adjunta cada archivo con `evidence_attach`.
6. Emite el veredicto (`PASS`, `FAIL` o `BLOCKED`) con `verdict_submit` y anota las decisiones en `.potion/runs/<id-de-tarjeta>/decisions.tsv`.
