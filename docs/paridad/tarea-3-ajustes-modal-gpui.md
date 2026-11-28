# Tarea: Ajustes como ventana modal (GPUI)

Repo Potion. Cliente de escritorio GPUI en Rust (`gpui/`). Lee primero `CLAUDE.md`, `docs/features/componentes.md` y `docs/features/conocimiento.md`.

## Objetivo
Ajustes deja de ser una página del panel central y pasa a ser una **ventana modal** sobre la app, como los ajustes de Claude Code:
- **Fondo:** cubre toda la ventana de Potion, en negro al 50 %. Al hacer clic en el fondo, el modal se cierra.
- **Tarjeta:** centrada, de 1100 px de ancho máximo y como mucho 85 % del alto de la ventana, con radio 16, fondo `c.surface`, borde `c.border` y sombra.
- **Cabecera** de la tarjeta: el título «Settings» a la izquierda y un botón ✕ (`kit::icon_button` con el glifo "close", id `settings_close`) a la derecha, con una línea divisoria debajo.
- **Cuerpo:** a la izquierda la navegación de secciones que ya existe (la de `gpui/src/ui/settings.rs`, 232 px); a la derecha el contenido de la sección, con scroll y **ocupando todo el ancho que queda**, sin `max_w`.
- **Esc** cierra el modal.
- La app sigue visible detrás. Al cerrar el modal vuelves a la pantalla en la que estabas, porque la ruta no cambia.

## Dónde
- **Estado:** quita la ruta `AppRoute::Settings` y añade `settings_open: bool` en `AppState` (`gpui/src/state/app_state.rs`). Se conserva `settings_section`.
- **Abrir:** `on_open_settings` y `on_open_settings_at` (`gpui/src/ui/shell_sidebar_actions.rs`) ponen `settings_open = true` en vez de cambiar la ruta. El ítem Settings del menú de navegación (`gpui/src/ui/sidebar_nav.rs`) abre el modal; como ya no es una ruta, no se marca como seleccionado.
- **Dibujo:** pon el modal en un archivo nuevo, `gpui/src/ui/settings_modal.rs`, y reutiliza la navegación y el contenido de `settings.rs`, partiéndolo en funciones si hace falta. No dupliques nada. En `shell.rs`, el modal se dibuja como última capa sobre todo lo demás, solo si `settings_open`; usa `deferred(...)` o un `div().absolute().inset_0()` en la raíz.
- **Esc:** con `on_key_down` en la raíz del modal, o con una acción, como prefieras. El clic dentro de la tarjeta no debe cerrar el modal: detén la propagación.
- **Componentes:** solo los del kit (`gpui/src/ui/kit/`). El test `kit_rule_test.rs` debe seguir pasando.
- **Textos:** con `tr()`; añade a `gpui/src/i18n/es.rs` los textos nuevos que no existan ya.

## Reglas
- No toques `app/`, `hub/` ni el protocolo.
- No hagas commits ni cambies de rama.
- No lances la app gráfica ni uses ydotool, grim ni hyprctl.
- Cambio mínimo. Conserva los ids de prueba existentes (`settings_nav_*`, `knowledge_*`, `theme_choice`, etc.).

## Hecho cuando
1. Un test nuevo en `gpui/src/ui/settings_modal_test.rs` (registrado con `#[cfg(test)]`), en el estilo de los tests de shell existentes (mira `gpui/src/ui/shell_test.rs` y `knowledge_test.rs`), comprueba:
   - al abrir Ajustes se ve `settings_close` y la sección actual, y la ruta anterior sigue siendo la misma;
   - al pulsar `settings_close`, `settings_open` vuelve a false.
2. Los tests que usaban `AppRoute::Settings` quedan adaptados y pasan.
3. Pasan `cd gpui && cargo test` (todos) y `cargo build` sin avisos.
4. Actualiza `docs/features/gpui-shell.md`: Ajustes es un modal (cómo abrirlo, ✕, Esc y clic fuera).
5. Al terminar, escribe un resumen corto: archivos tocados, tests y la línea final real de `cargo test`.
