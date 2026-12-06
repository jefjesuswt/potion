# Feature: herramientas en el chat

## Propósito
Juntar las llamadas seguidas a herramientas del mismo tipo en una sola fila desplegable, como Claude Code. Menos ruido en el chat y el spinner a la vista mientras la última sigue corriendo.

## Archivos
- `app/shared/src/commonMain/kotlin/dev/potion/shared/transcript/ToolGroups.kt` — agrupación pura (`groupTools`, `ToolGroup`)
- `app/shared/src/commonTest/kotlin/dev/potion/shared/ToolGroupsTest.kt` — tests espejo
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/TranscriptItems.kt` — `ToolRow` (suelta) + `ToolGroupRow` (grupo)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatScreen.kt` — el feed agrupa antes de pintar
- `gpui/src/state/transcript.rs` — agrupación pura (`group_tools`, `GroupedItem`, `ToolGroup`)
- `gpui/src/state/transcript_test.rs` — tests espejo
- `gpui/src/ui/chat/feed.rs` — `render_tool_group` + el feed agrupa antes de pintar
- tests: `…/ToolGroupsTest.kt`, `transcript_test.rs`, `send_modes_test.rs` (grupo plegado/desplegado)

## Datos de prueba
- Sesión con transcripción sembrada desde el hub (`tool_use` / `tool_result`):
  - 3× `Bash` seguidos (`cargo test`, `cargo lint`, `cargo build`) → 1 grupo.
  - `Bash`, `Bash`, `Edit` → 2 grupos (2 Bash + 1 Edit suelto).
  - `Bash`, texto del agente ("mirando…"), `Bash` → 2 filas sueltas (el texto corta).
  - `Bash` con resultado + `Bash` sin resultado → grupo en curso (spinner).
  - `Bash` con `is_error` en una llamada → grupo con insignia de error.
- En Android: sembrar por WS contra el hub aislado del skill; en GPUI: `ChatHarness` con `TranscriptItem::Tool`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Grupo plegado | 3 Bash seguidos | `tool_group_<firstId>` con texto "Bash · 3 calls", insignia "Show result"/"Collapse"; los `tool_row_<id>` hijos no se ven |
| 2 | Grupo desplegado | Tocar el grupo plegado | El mismo `tool_group_<firstId>` con "Collapse" + un `tool_row_<id>` por llamada con su salida (`tool_output_<id>`) |
| 3 | Grupo en curso con spinner | Última llamada del grupo sin `tool_result` | `tool_group_<firstId>` con texto "running" y spinner (Compose `CircularProgressIndicator`, GPUI `spinner_ring`); al llegar el resultado pasa a plegado |
| 4 | Cambio de tipo = grupo nuevo | Bash, Bash, Edit | Dos grupos: `tool_group_<bash1>` ("Bash · 2 calls") + fila suelta `tool_row_<editId>` ("Edit · …") |
| 5 | Llamada suelta = fila normal | Un solo Bash entre textos | `tool_row_<id>` como antes ("Bash · <resumen>", "Show result"/"running"/"Error") sin fila de grupo |
| 6 | Error en una llamada del grupo | Un Bash del grupo con `is_error` | Grupo con insignia "Error" en color error; desplegado, la llamada fallida sale en color error |

## Fuera de alcance
Tarjetitas de herramientas de Potion (tarjeta 3) y mensajes del sistema (tarjeta 4): la agrupación deja `groupKey` como parámetro para que la 3 aparte las suyas sin tocar esto. Permisos y preguntas (`QuestionCard`) siguen sustituyendo a su `tool_use` y no se agrupan.
