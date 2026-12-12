# Feature: gpui-shell

## Propósito
Ventana inicial de escritorio en GPUI (`Potion`, 1280×820) que resuelve el hub local o por flags (`--potion-home`, `--url`, `--token`), mantiene la conexión WebSocket con `hello` + `lastSeq`, reporta presencia de foco (`client.presence`) y muestra el estado de conexión.

## Archivos
- `gpui/src/main.rs` — arranque de aplicación GPUI, CLI flags y descubrimiento de hub
- `gpui/src/ui/shell.rs` — `ShellView` con estado de conexión y botón de reintento
- `gpui/src/client/ws.rs` — `HubClient` (reconexion exponencial, correlación `id`/`replyTo`, presencia)
- tests: `gpui/src/launch_test.rs`, `gpui/src/protocol/fixtures_test.rs`, `gpui/src/client/ws_test.rs`
- `tauri/src-tauri/` — shell de escritorio Tauri (Web 1.6, `docs/web-migration.md` §1.6): ventana 1280×820 con bootstrap que espera/levanta el hub, token por origen en `~/.config/potion/web-tokens.json` (`0600`), foco → `client.presence` y entrada `.desktop` con `tauri/scripts/install-desktop.sh`. Los estados 1–5 son los de `ConnectionBanner` en la web (el 4 también lo pinta el bootstrap si el hub no está al arrancar); no añade tags nuevos.

## Datos de prueba
- Hub local descubierto desde `$POTION_HOME` (puerto en `config.yaml` o `7317`, token en `token`) o endpoint explícito vía `--url` / `--token`.
- Fixtures de protocolo en `protocol/examples/*.json`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin emparejar | Arrancar sin `endpoint.json` ni hub local | Aviso sobre el contenido: `connection_status`, texto `"No hub paired"` |
| 2 | Conectando | Endpoint presente, primer intento | nada (`connection_status` no existe); desde el segundo intento sale el aviso del estado 4 |
| 3 | Conectado | `hello` aceptado y `welcome` recibido | nada: como en Compose, con conexión no se muestra estado (`connection_status` no existe) |
| 4 | Desconectado | Caída de red o cierre de socket | `connection_status`, aviso sobre el contenido con texto `"Can't reach the hub:"` y el motivo en inglés aunque Windows esté en español (p. ej. `"connection refused"`), y botón `retry_now` (`"Retry now"`) |
| 5 | Token inválido | El hub responde error `unauthorized` | Aviso sobre el contenido: `connection_status`, texto `"Token rejected (unauthorized)"` |

El estado de la conexión sale solo en ese aviso, nunca bajo el pie «Menu» de la barra lateral.

## Idioma
La UI está en inglés (mismo wording que Compose). El español sale de `gpui/src/i18n/es.rs` y se elige en Ajustes; se guarda en `<config>/lang`.

## Tema
Ajustes → General → Theme ofrece `theme_choice` con System, Light y Dark (en español: Sistema, Claro y Oscuro). Se guarda en `<config>/theme` y por defecto es System. System sigue al sistema operativo en vivo (`observe_window_appearance`).

## Ajustes (modal)
Ajustes se abre como ventana modal centrada sobre la app (sin cambiar la ruta actual) desde el ítem «Settings» (`nav_settings`) del menú de navegación de la barra lateral. Se cierra con el botón ✕ (`settings_close`), pulsando `Esc` o haciendo clic fuera de la tarjeta (en el fondo oscurecido).

## Menús de la barra lateral
- **Menú «+»** (`sidebar_plus`: «New persona» / «New debate»). Se abre **pegado al botón**: justo debajo del «+», a 4 px, con su borde derecho alineado al del botón. No flota lejos, en mitad del contenido.
- **Menú de navegación del pie** (`nav_menu_row`). **No es un popover flotante.** Es el propio botón «Menu» que se despliega hacia arriba como una lista:
  - mismo ancho que el botón y mismo fondo y radio, como si el botón creciera;
  - las opciones (`nav_menu_item_<id>`: Board, Permissions, Routines, Artifacts, Settings, con sus contadores como «1 to confirm») quedan apiladas encima de la fila «Menu»;
  - el chevron gira y no hay sombra ni hueco entre lista y botón.
- **Los dos se cierran igual:** al elegir una opción, al hacer clic fuera, al pulsar `Esc` o al volver a pulsar su botón (sin reabrirse en el mismo clic). Usan `kit::PopoverState`.

## Pantallas al estilo Compose (2026-11-27)
- **Editor de personas** (`persona_editor.rs`). Arriba la mascota de 128 y el nombre. Debajo, las pestañas `persona_tab_shape` / `persona_tab_color` con las muestras `persona_shape_<id>` / `persona_color_<id>`. Siguen los chips `persona_role_<rol>` y `persona_runtime_<id>`, el botón de modelo `persona_model_btn` con su lista `persona_model_option`, y los chips de esfuerzo y permisos. Al final van agente (solo OpenCode), turnos, herramientas permitidas y prohibidas, soul, memoria, `persona_reflect_toggle` y las evals. «Save» (`persona_save`) queda fijo al pie y `persona_close` cierra el editor. Evidencia en `docs/evidence/gpui-pulido/1-2`.
- **Debate** (`debate_room.rs`). La cabecera muestra «Debate» con la pastilla «Round N» o «Closed», y «Close» mientras corre. Debajo van el tema, «N personas · x/max turns» y el escenario con las mascotas (quien habla, en `info`). Luego las rondas, con los turnos en burbujas, la pastilla «Passed» y tus intervenciones a la derecha («You · steer»). Cierra con «X is thinking…» o con el motivo del fin. El compositor siempre está: con el debate en marcha lo encauza y cerrado lo reabre (`steer_debate_btn`). Evidencia en `docs/evidence/gpui-pulido/3-4`.
- **Conocimiento** (`settings_knowledge.rs`, `memory.rs`). Ajustes → Knowledge (`settings_nav_Knowledge`, tras General) reúne `USER.md`, el `MEMORY.md` editable de cada persona (con barra de uso sobre `MEMORY_MAX`) y las propuestas de reflect (`docs/features/conocimiento.md`). Desaparecen la sección You de Ajustes y la página Memoria del menú de navegación; Rutinas sigue en el menú.

## Puerto de control (feature `control`)
Compilado solo con `--features control` (nunca en release): `potion-gpui --control <socket>` abre un socket Unix (`0600`) con protocolo JSON-lines (`ping`, `tree`, `click`, `hover`, `type`, `key`, `scroll`, `wait`, `text`) sobre `gpui_base::test_support` y `Window::dispatch_event`, sin tocar el cursor ni el teclado del sistema. El binario `potion-ctl` (`gpui/src/bin/potion_ctl.rs`) habla con ese socket (o `$POTION_CONTROL`). Ver `docs/decisions/0045-palanca-de-control-gpui.md`.

## Fuera de alcance
Sidebar, chat, tablero Kanban, terminal PTY y mascotas (fases 1–5 de `docs/gpui-migration.md`).
