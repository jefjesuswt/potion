# Tarea: sección Knowledge en Ajustes (GPUI)

Repo Potion. Cliente de escritorio GPUI en Rust (`gpui/`). Lee primero `CLAUDE.md`, `docs/features/conocimiento.md` (es el contrato) y `docs/features/componentes.md`.

## Objetivo
Cumplir `docs/features/conocimiento.md` en GPUI:
- Ajustes gana la sección **Knowledge**, con tres partes: About you (`USER.md`), Memory per persona (barra de uso y `MEMORY.md` editable) y Learnings to review (las propuestas).
- Desaparecen la sección **You** de Ajustes y el ítem **Memory** del menú de navegación. Rutinas se queda en el menú.

## Dónde
- `gpui/src/state/app_state.rs`, enum `SettingsSection`: quita `You` y añade `Knowledge` (etiqueta "Knowledge", icono "brain"), en segunda posición tras General. Ajusta `ALL` y `label_icon`.
- `gpui/src/ui/settings_sections.rs`: el contenido de `You` (área de `USER.md` + Save) pasa a la nueva función de Knowledge. Pon esa función en un archivo nuevo, `gpui/src/ui/settings_knowledge.rs`, para no pasar de ~300 líneas.
- **Propuestas:** reutiliza lo de `gpui/src/ui/memory.rs` (las filas de propuesta, `MemoryHost`, `on_run_reflect` y `on_resolve_proposal`) dentro de Knowledge. No lo copies: muévelo o haz que memory.rs exporte la parte de la lista y llámala desde Knowledge. Después borra la página Memoria (`AppRoute::Memory`, `Nav::Memory` en `sidebar_nav.rs`, `on_open_memory` en `shell_sidebar_actions.rs` y los usos en `shell.rs` y `shell_phase4_actions.rs`), menos lo que reutilices.
- **Memoria por persona:**
  - Datos: los perfiles se cargan con `persona.get`, como hace `on_edit_persona` en `gpui/src/ui/shell_phase4_actions.rs`. Para no pedirlos todos al abrir, pide el de una persona al desplegar su fila. La barra de uso necesita la longitud: si `PersonaSummary` no la trae, la barra aparece al desplegar o tras cargar el perfil. No cambies el protocolo del hub.
  - Guardar: con `persona.save` (`PersonaSavePayload { profile, create: false }`), cambiando solo `memory`.
  - Si la memoria pasa de `MEMORY_MAX` (`gpui/src/protocol/persona.rs`), no se envía y se muestra el error.
- **Componentes:** usa solo los del kit (`gpui/src/ui/kit/`): `list_row`, `card`, `progress`, `empty_hint`, `pill_button`, `section_label` y `page_section`/`setting_row`. El test `kit_rule_test.rs` falla si dibujas a mano píldoras o botones.
- **Textos:** todos en inglés con `tr()`, y su traducción en `gpui/src/i18n/es.rs` (tabla `KIT` u otra al final). Ninguna entrada puede ser igual a su clave ni estar repetida.

## Reglas
- No toques `app/`, `hub/` ni el protocolo.
- No hagas commits ni cambies de rama.
- No lances la app gráfica ni uses ydotool, grim ni hyprctl.
- Cambio mínimo, nada de refactors fuera de esto. Conserva los ids de prueba existentes que sigan teniendo sentido.

## Hecho cuando
1. Añades `gpui/src/ui/knowledge_test.rs` (registrado con `#[cfg(test)]` en `ui/mod.rs`), en el estilo de `gpui/src/ui/phase4_test.rs` con un harness, que compruebe:
   - Knowledge muestra «About you», el nombre de cada persona y «No learnings to review» sin propuestas;
   - con una propuesta pendiente, se ven su línea y «Approve»;
   - `SettingsSection::ALL` no tiene `You` y el menú de navegación ya no tiene Memory.
   Recuerda: el soporte de test de GPUI solo encuentra texto e ids dentro de `Label`/`Button` y divs con id.
2. Pasan `cd gpui && cargo test` (todos los tests) y `cargo build` sin avisos nuevos.
3. Actualiza `docs/features/memoria-reflect.md` y `docs/features/gpui-shell.md` para que apunten a Knowledge en lugar de la página Memoria.
4. Al terminar, escribe un resumen corto: archivos tocados, tests añadidos y la línea final real de `cargo test`.
