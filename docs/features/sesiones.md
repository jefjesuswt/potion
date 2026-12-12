# Feature: sesiones sueltas y máquinas (nodos)

> Decisión: `docs/decisions/0046-sesiones-sueltas-y-nodos.md`. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Seguir desde cualquier cliente (escritorio o móvil) una conversación normal de Claude Code, opencode o Antigravity (agy), sin persona, corra en la máquina que corra. Cada agente trabaja en la máquina donde está su código, y en la app se ven todas juntas con su máquina.

## Archivos
- Hub: `hub/src/loose/` (descubrir y abrir sesiones de cada runtime), `hub/src/nodes/` (registro, canal y reenvío) y `hub/src/protocol/` (`kind`, `runtime`, `nodeId`, mensajes `loose.*` y `node*`).
- Compose: `app/shared/.../protocol/Loose.kt`, `app/shared/.../data/LooseSessionRepository.kt`, `app/ui/.../sessions/LooseSessions.kt`, `LooseSessionsModel.kt`, `LooseRead.kt`, `LooseNew.kt`. Fase 2: `app/shared/.../protocol/Nodes.kt`, `app/shared/.../data/NodeRepository.kt`, `app/ui/.../sessions/Machines.kt` y `app/ui/.../settings/NodesSection.kt`; tests en `NodesScreensTest`.
- GPUI: `gpui/src/ui/sessions/` (`loose.rs`, `loose_list.rs`, `loose_read.rs`, `loose_new.rs`), `gpui/src/protocol/loose.rs`, `gpui/src/state/loose_state.rs`, `gpui/src/ui/sessions/loose_view.rs` (entidad), `gpui/src/client/loose_api.rs`, `gpui/src/ui/shell_loose_actions.rs`. Fase 2: `gpui/src/protocol/nodes.rs`, `gpui/src/state/nodes_state.rs`, `gpui/src/ui/settings_nodes.rs` y `gpui/src/ui/settings_view_nodes.rs`; tests en `gpui/src/ui/sessions/nodes_test.rs`.
- Tests: descubrir sesiones con carpetas de ejemplo de cada runtime, reenvío por un nodo falso y tests de vista por estado.

## Datos de prueba
- Máquina del hub con dos sesiones de Claude Code en `~/.claude/projects` (una con título y otra sin él), una de opencode y una de agy.
- Un nodo «laptop» emparejado con una sesión de Claude Code en un repo que solo existe en la laptop.
- El mismo nodo apagado (fase 2).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sección | Barra lateral (escritorio) o portada (móvil): «Sessions» (`loose_sessions_nav`; en la web, la píldora de la portada, y en la barra lateral de escritorio `nav_loose`, `portada-y-shell.md`) | Lista `loose_session_row_<id>`, de la más reciente a la más antigua. Cada fila muestra título (o el primer mensaje), carpeta, fecha relativa, insignia del runtime (`loose_runtime_badge`: «Claude Code», «opencode», «Antigravity») y, con más de una máquina, su máquina (`loose_machine`: «PC», «laptop»). Filtros `loose_filter_<runtime>` y por máquina. |
| 2 | Vacía | Ninguna sesión encontrada | `empty_state`: «No sessions found on this machine» y, debajo, qué carpetas se miraron |
| 3 | Leer | Tocar una fila | Su historial en el chat de siempre, en solo lectura hasta continuar. Cabecera con runtime, máquina y carpeta. Pie: «Continue in a copy» (`loose_continue_fork`), y debajo «The original stays as it is; you can keep using it in its app.» |
| 4 | Continuar con copia | Pulsar «Continue in a copy» y escribir | Se crea una sesión nueva con `origin` = la original (`loose_forked_from`: «Copy of …»). El agente responde en la carpeta de la máquina de la sesión. La original no cambia (Claude Code: su `.jsonl` sigue igual). |
| 5 | Sin copia posible | Abrir una sesión de un runtime que no puede copiarla | Aviso `loose_in_use_warning`: «This session may be open in another app. Writing here and there at once can mix the conversation.» Botones «Continue here» (`loose_continue_here`) y «Just read» |
| 6 | Nueva sesión suelta | «+» → «New session» (`loose_new`) | Elegir runtime (solo los instalados en la máquina elegida), máquina (`loose_pick_machine`, con más de una) y carpeta (las recientes de esa máquina, «No environment» o explorar). El primer mensaje arranca la sesión allí. |
| 7 | Máquina apagada (fase 2) | Apagar el nodo con una sesión abierta | La fila y la cabecera dicen «laptop · offline» (`loose_machine_offline`). El historial se puede leer y el compositor queda deshabilitado con «laptop is offline. The conversation continues when it reconnects.» |
| 8 | Máquinas en Ajustes (fase 2) | Ajustes → Hub → «Machines» (`nodes_section`) | Una fila por máquina (`node_row_<id>`) con nombre, estado («Online»/«Offline · seen 5 min ago»), runtimes y versión. «Pair a machine» (`node_pair`) muestra un PIN, y «Remove» (`node_remove_<id>`) revoca su token. |
| 9 | Permiso o pregunta en un nodo (fase 2) | El agente de una sesión de la laptop pide permiso | Llega igual que cualquier otro (tarjeta de permiso, «Permissions · 1 waiting»), con la máquina en el texto: «Claude Code on laptop wants to run …» |

## Web (J4, como Compose)
La web (`web/src/sessions/LooseSessions.tsx`, `LooseRead.tsx`, `LooseNew.tsx`, `runtime.tsx`) copia `LooseSessions.kt`, `LooseRead.kt` y `LooseNew.kt`. Pareja visual: `docs/visual/comparacion.md` (J4, `sessions-*`); e2e `web/e2e/visual-j4.spec.ts` con las sesiones de `web/e2e/visual/loose-seed.ts` (HOME falso: el hub de prueba nunca lee el `~/.claude` real).
| Estado | Qué debe verse (test tag / texto) |
|---|---|
| Lista | Cabecera «Sessions» con atrás, recargar (`loose_reload`) y «+» (`loose_new`, abre `loose_new_screen`). Píldoras `loose_filter_all` («All») y una por runtime presente, en el orden Claude Code, opencode, Antigravity. Fila: título (o «Untitled session») y hora corta («now», «3 min ago», «1 h ago», «2 d ago»); debajo, `loose_runtime_badge` (Claude Code azul, opencode verde, Antigravity ámbar), la máquina con nodos y la carpeta; la carpeta de chats del hub o una ruta vacía se lee «No environment». |
| Cargando / error | Mientras llega `loose.list`, `loose_loading` «Loading sessions…». Si falla, aviso `loose_error` «Could not list sessions» con «Retry». |
| Leer | Cabecera con la carpeta de título y, debajo, insignia del runtime, máquina y título de la sesión. Mensajes `loose_message` (lo pedido en burbuja a la derecha, la respuesta a la izquierda), «Loading history…», «No messages in this session yet.» o error con «Retry». Pie fijo: «Continue in a copy» a lo ancho y la nota; al crear la copia, `loose_forked_from` «Copy of …» y «Open the copy» (`loose_open_copy`). Sin copia posible: aviso de uso, «Continue here» y «Just read» (`loose_continue_just_read`, pasa a «Read-only mode»). Sesión que ya no existe: `loose_not_found` «Session not found». |
| Nueva | `loose_new_screen`: «Start a session without a persona» / «Pick a runtime and where to work.»; píldoras de máquina (`loose_pick_machine`), de runtime (`loose_pick_runtime_<runtime>`) y de carpeta (`loose_pick_folder`: `loose_recent_folder`, «No environment» `loose_no_env` y «Browse…» `loose_browse`, que abre `loose_browse_list` con «Up», filas `loose_browse_row_<nombre>`, «Cancel» y «Use this folder» `loose_browse_use`). Abajo, el compositor `loose_new_text` («Message Claude Code…») con `loose_new_send`. Sin runtimes en esa máquina: `loose_no_runtimes` «No runtimes installed». Nada de `<select>` ni campos nativos sin estilo. |

## Máquinas: decisiones de la fase 2
- La máquina del hub se llama «This machine»: los clientes no conocen su nombre de host. Con una sola máquina (sin nodos) la app no nombra ninguna.
- Los filtros de máquina son `loose_filter_machine_all`, `loose_filter_machine_main` y `loose_filter_machine_<id>`; los del selector de «New session», `loose_pick_machine_main` y `loose_pick_machine_<id>`.
- «Pair a machine» muestra el PIN (`node_pair_pin`) y la orden que hay que ejecutar en la otra máquina (`node_pair_command`): `potion-hub node pair <ws://hub/ws> <PIN>`.
- En la lectura de una sesión de una máquina apagada, el pie se cambia por el aviso `loose_offline_note`. En el chat, el compositor queda bloqueado con el mismo texto (`composer_offline_notice` en GPUI).
- En un nodo no se ofrece «Clone from GitHub…», porque `github.clone` no se reenvía.
- Explorar carpetas en un nodo: Android usa el explorador del hub (`fs.list` con `nodeId`). El escritorio no lo ofrece todavía, porque su «Browse folders…» abre el selector nativo del ordenador donde corre la app. Queda pendiente un explorador del hub en el escritorio.
- Con varias máquinas, hay un filtro por runtime (no uno por máquina) y el subtítulo dice «on your machines».
- Evidencia de punta a punta (PC como hub, laptop como nodo): `docs/evidence/nodos/`.

## Textos (inglés en la app; español en `tr()` de GPUI)
- «Sessions», «No sessions found on this machine», «Continue in a copy», «Copy of …», «Continue here», «Just read», «Machines», «Pair a machine», «Remove», «Online», «Offline · seen N min ago», «… is offline. The conversation continues when it reconnects.»

## Fuera de alcance
- Editar o borrar las sesiones originales de cada runtime: Potion las lee y las copia, nunca las modifica.
- Sincronizar código entre máquinas: cada agente usa el código de su máquina (git sigue siendo la forma de moverlo).
- Personas y tarjetas en nodos: fase 3, con su propio contrato.
