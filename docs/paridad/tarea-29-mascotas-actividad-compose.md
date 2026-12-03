# Tarea: mascotas con actividad en Compose (Android), fase 2 de `mascotas-animadas`

Lee primero, enteros:
- `docs/features/mascotas-animadas.md`, sobre todo la tabla de **tres estados de actividad** y los estados 2 a 7.
- `design/mascots/PORTING.md`.
- La implementación de GPUI, que ya cumple el contrato y es la referencia de comportamiento:
  - `gpui/src/state/session_activity.rs` y su test, la función pura que deriva la actividad de los eventos de la sesión;
  - `gpui/src/ui/mascot/anims.rs`, `states.rs`, `overlays.rs` y `fidget.rs`, las animaciones de Thinking, Writing y Working (`reading`/`editing`/`running`);
  - el ajuste «Reduce motion».

Esta tarea es **solo `app/`**. Lo que cuenta es Android; Compose Desktop está congelado, pero tiene que seguir compilando.

## Qué hacer
1. **`sessionActivity`** (función pura, en `app/ui/.../mascot/` o donde viva el estado de la sesión): el mismo comportamiento que `session_activity.rs`.
   - Entradas: los eventos recientes de la sesión y la hora.
   - Salida: `Thinking`, `Writing` o `Working(Reading|Editing|Running)`, o nada (se usa el estado de siempre).
   - Mismas reglas: Writing con `text_delta`, o con un `text` de hace menos de 1,5 s; Working con un `tool_use` sin su `tool_result`, y el matiz por el nombre de la herramienta; Thinking si la sesión está en marcha y no hay nada desde tu mensaje o el último `tool_result`.
   - Tests calcados de `session_activity_test.rs`.
2. **`MascotState`** gana `Thinking`, `Writing`, `WorkingReading`, `WorkingEditing` y `WorkingRunning` (o un `Working(kind)`, si encaja mejor con `MascotStates.kt`). Cada uno con la animación del contrato, a la par con GPUI:
   - **Thinking:** ojos arriba y a un lado, cabeza ladeada, puntitos que laten encima y balanceo lento.
   - **Writing:** mira abajo, cabeceo corto y algún parpadeo.
   - **Working:** el «bob» de Running y, según el matiz, la mirada de lado a lado (`reading`), el «tecleo» (`editing`) o la cara concentrada con burbujas (`running`).
   - Reutiliza `Keyframes`, `MascotAnimator`, `EffectsPainter` y `OverlayPainter`. Nada de un motor nuevo.
3. **Conéctalo** donde se ve la mascota de una sesión en marcha: la fila de la sesión en la portada y en las listas, la cabecera del chat y la fila «X is thinking…», si existe.
   - `Modifier.testTag("mascot_activity")`, con la actividad (`thinking`, `writing`, `working:reading`…) en la descripción o el `stateDescription`, para que se lea por uiautomator.
4. **Reposo variado.**
   - Comprueba que se cumple el estado 1: respiración, parpadeo, mirada y gestos cada 8–20 s, sin repetir el mismo dos veces seguidas y con fase aleatoria entre mascotas.
   - Lo que falte respecto a GPUI (estirarse, girarse a mirar a la de al lado), añádelo.
5. **Movimiento reducido** (estado 7): si Android pide menos animaciones (`Settings.Global.ANIMATOR_DURATION_SCALE == 0` o el ajuste de accesibilidad), o el ajuste «Reduce motion» de la app (`reduce_motion_toggle` en Ajustes → General, que creas si no existe, guardado en las preferencias de la app):
   - no hay gestos ni rebotes;
   - quedan la respiración suave, el parpadeo y el cambio de cara del estado.
6. **Rendimiento** (estado 8):
   - un solo reloj por pantalla, no un `infiniteTransition` por mascota si se puede evitar;
   - las mascotas fuera de la pantalla en `LazyColumn` no animan.

## Reglas
Lee `CLAUDE.md`.
- **Busca antes de escribir:** todo el motor de `app/ui/.../mascot/` ya existe.
- 300 líneas como máximo por archivo.
- Cada pieza con su test: `sessionActivity`, la elección de estado y las animaciones nuevas con fotogramas que cambian, igual que los tests de `MascotAnimator` que ya hay.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`.
- No toques `hub/`, `gpui/`, `~/.potion`, `potion-siguiente.md` ni `app/androidApp/build.gradle.kts`. No arranques el emulador. **No lances subagentes ni tareas en segundo plano:** hazlo todo tú.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts`
- `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (con `ANDROID_HOME=$HOME/Android/Sdk` si hace falta), y después `./gradlew --stop` si no hay otro build en marcha.

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, los test tags, en qué te separaste y por qué, y las salidas reales.
