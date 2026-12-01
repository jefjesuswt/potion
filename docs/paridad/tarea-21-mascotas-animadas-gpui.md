# Tarea: mascotas animadas en GPUI

Implementa en el cliente de escritorio GPUI (`gpui/`) lo que pide `docs/features/mascotas-animadas.md`: mascotas que respiran y hacen cosas distintas en reposo, y estados de actividad (pensar, escribir, trabajar) mientras su sesión corre. El usuario lo pidió primero para **la barra lateral** (filas de persona y de sesión) y **las conversaciones** (cabecera del chat y fila «X is thinking…»).

## Fuentes (léelas antes de escribir código)
- `docs/features/mascotas-animadas.md`: el contrato y los estados esperados.
- `design/mascots/PORTING.md`: el modelo, las capas, los pivotes, las curvas, las animaciones por estado, el planificador de parpadeo y mirada, y el movimiento reducido.
- La implementación de Compose, que es la referencia de comportamiento: `app/ui/src/commonMain/kotlin/dev/potion/ui/mascot/` (`MascotLife.kt`, `MascotAnimator.kt`, `Keyframes.kt`, `MascotStates.kt`, `MascotAnims.kt`, `MascotExpression.kt`, `EyesPainter.kt`, `BodyPainter.kt`…). Repite su comportamiento, no su código línea a línea.
- La mascota actual de GPUI: `gpui/src/ui/mascot/` (SVG estático con forma, color y gorro), y `gpui/src/ui/kit/anim.rs` (animaciones compartidas).
- `docs/decisions/0022-mascotas-expresivas.md` y `docs/decisions/0043-potion-ludica.md`.

## Qué construir
1. **Motor de animación en `gpui/src/ui/mascot/`.**
   - Las capas de PORTING.md: cuerpo, ojos y párpados, efectos, gorro, cada una con su transformación.
   - Respiración, parpadeo, mirada y los gestos de reposo variados del contrato.
   - Los 9 estados de Compose más Thinking, Writing y Working, este último con sus tres matices.
   - Un solo reloj por ventana: un tick compartido que solo pide frames si hay alguna mascota animada visible.
   - Todo número animable va en lógica pura con test (curvas, keyframes, planificador con semilla fija).
2. **Actividad de la sesión** (`session_activity`, pura, en `gpui/src/state/`). Se calcula a partir de los eventos de la sesión (`user_message`, `text_delta`, `text`, `tool_use`, `tool_result` y `turn_end`) y su estado, con las reglas de la tabla del contrato. Test con secuencias de eventos.
3. **Conectarla:**
   - la mascota de cada fila de persona y de sesión en la barra lateral;
   - la de la cabecera del chat;
   - la de «X is thinking…» (o equivalente en el feed).

   Con test tags `mascot_<persona>` y `mascot_activity` (valor del estado), registrados con `test_support()` para que `potion-ctl tree` los vea.
4. **Movimiento reducido:** respeta la preferencia del sistema si GPUI la expone; si no, un ajuste en Settings → General («Reduce motion», `reduce_motion_toggle`) con el comportamiento del estado 7.

## Reglas
Lee `CLAUDE.md` y `docs/features/componentes.md`.
- Las animaciones reutilizables van al kit. `kit_rule_test` prohíbe `.with_animation(` fuera de `ui/kit/`: si necesitas animar en `mascot/`, hazlo con el reloj compartido o extiende el kit.
- Una sola talla de texto y sin negritas (`kit_rule_test`).
- Archivos de 300 líneas como máximo; parte por responsabilidad (capas, planificador, estados, pintado).
- Rendimiento: con 10 o más mascotas en la barra lateral no debe haber caída visible de fps. Mide el coste del tick en un test o benchmark simple y cuéntalo en el resumen.
- Añade tu línea en `CHANGELOG.md` bajo `## [Unreleased]` → `### Added`.
- No toques `hub/`, `app/` (Compose queda para otra tarea), `~/.potion`, el emulador ni `potion-siguiente.md`. No lances la app con ventana.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- `cd gpui && cargo test && cargo test --features control && cargo build` (sin warnings nuevos)

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste por estado del contrato, qué reutilizaste y las salidas reales. Si algo de PORTING.md no encaja con GPUI, dilo con detalle.
