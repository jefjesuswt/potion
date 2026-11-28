# Tarea: modos de envío y resultado de herramientas desplegable (GPUI)

Repo Potion. El cliente de escritorio GPUI en Rust está en `gpui/`. Lee primero `CLAUDE.md` y `docs/features/componentes.md`.

## Objetivo
Compose tiene dos cosas que GPUI no tiene. Hay que hacerlas igual en GPUI.

1. **Modos de envío.**
   - Mientras el agente trabaja (`session.state.is_busy()`), el compositor ofrece dos formas de enviar:
     - «Send now (steer)», que es `SendMode::Steer` y el comportamiento actual;
     - «Send when the turn ends», que es `SendMode::Queue`.
   - Cuando el agente no trabaja, se envía como ahora.
   - Un mensaje en cola se muestra como una burbuja «Queued» con un botón «Interrupt»: interrumpe el turno actual y envía ya.
   - Referencias en Compose: `app/ui/.../chat/Composer.kt:85-95` (modos y textos) y `chat/TranscriptItems.kt:55` (burbuja en cola).
   - En GPUI el envío está en `gpui/src/ui/shell_actions.rs:150`, que hoy siempre usa `SendMode::Steer`, y el compositor en `gpui/src/ui/chat/composer.rs`.
   - Para el menú de modo, reutiliza `menu_card` y `menu_option` (`gpui/src/ui/menu.rs`) o `kit::segment`; no hagas un control nuevo.
2. **Resultado de herramientas desplegable.**
   - Hoy cada fila de herramienta del chat es una sola línea (`gpui/src/ui/chat/feed.rs:112-148`). Al hacer clic se despliega con «Show result» y se pliega con «Collapse», mostrando la salida en monoespaciada, con scroll y alto máximo de 240 px.
   - Referencia: `app/ui/.../chat/TranscriptItems.kt:73-79`.
   - El estado desplegado se guarda por id de herramienta en el estado de UI del chat, no en el transcript.

## Reglas
- No toques `app/`, `hub/` ni el protocolo. `SendMode::Queue` ya existe.
- No hagas commits ni cambies de rama.
- No lances la app gráfica ni uses ydotool, grim ni hyprctl.
- Solo componentes del kit (`gpui/src/ui/kit/`); `kit_rule_test.rs` y `scroll_rule_test.rs` tienen que seguir pasando.
- Textos con `tr()` y su entrada en `gpui/src/i18n/es.rs`, sin claves repetidas.
- El soporte de test de GPUI solo ve texto dentro de `Label`/`Button` y elementos con id.

## Hecho cuando
1. `gpui/src/ui/chat/send_modes_test.rs` (registrado con `#[cfg(test)]`) comprueba:
   - con la sesión ocupada se ve la opción de cola y, al elegirla, se envía con `SendMode::Queue`;
   - con la sesión libre se envía con `Steer`;
   - una fila de herramienta se despliega al hacer clic, muestra su salida y se vuelve a plegar.
2. Pasan `cd gpui && cargo test` (todos) y `cargo build` sin avisos.
3. En `docs/gpui-tests-pendientes.md`, la línea de «Mascotas animadas» está marcada `[x]`, pero GPUI no tiene animaciones. Cámbiala a `[ ]` con la nota «pendiente: hoy son estados estáticos».
4. Resumen corto al final: archivos, tests y la línea real de `cargo test`.
