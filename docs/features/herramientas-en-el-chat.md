# Feature: herramientas en el chat

## Propósito
Juntar las llamadas seguidas a herramientas del mismo tipo en una sola fila desplegable, como Claude Code. Menos ruido en el chat y el spinner a la vista mientras la última sigue corriendo.

## Archivos
- `app/shared/src/commonMain/kotlin/dev/potion/shared/transcript/ToolGroups.kt` — agrupación pura (`groupTools`, `ToolGroup`) + `toolKindOf` y `readableSummary`
- `app/shared/src/commonTest/kotlin/dev/potion/shared/ToolGroupsTest.kt` — tests espejo
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/TranscriptItems.kt` — `ToolRow` (suelta) + `ToolGroupRow` (grupo), icono por tipo con el color del estado
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatScreen.kt` — el feed agrupa antes de pintar
- `gpui/src/state/tool_groups.rs` — agrupación pura (`group_tools`, `GroupedItem`, `ToolGroup`) + `kind_of` y `readable_summary`
- `gpui/src/state/transcript_test.rs` — tests espejo
- `gpui/src/ui/chat/tool_rows.rs` — `render_tool_row` + `render_tool_group` (icono por tipo con el color del estado)
- `gpui/src/ui/chat/feed.rs` — el feed agrupa antes de pintar
- tests: `…/ToolGroupsTest.kt`, `transcript_test.rs`, `send_modes_test.rs` (grupo plegado/desplegado)

## Tipo → icono
`toolKindOf(name)` / `kind_of(name)` (pura y extensible: la tarjeta de Potion (8ea9925d) registrará los suyos sin tocar esto):

| Tipo (`name`) | Icono Compose | Icono GPUI | Ejemplo |
|---|---|---|---|
| `Bash` | `Terminal` | `terminal` | shell, comandos |
| `Edit`, `Write`, `MultiEdit`, `NotebookEdit` | `Edit` | `edit` | ediciones |
| `Read` | `File` | `file` | lecturas |
| `Grep`, `Glob` | `Search` | `search` | búsquedas |
| `mcp__*` | `Plug` | `plug` | cualquier MCP |
| `Task` | `Brain` | `brain` | subagentes |
| otro | `Layers` | `layers` | genérico |

El icono va teñido con el color del estado (tokens del tema, nada a mano): en curso → `info`, ok → `ok`, error → `err`. En la cabecera del grupo manda el peor estado (error > en curso > ok); si el grupo está en curso sale el spinner (`CircularProgressIndicator` / `spinner_ring`) en `info`, como antes.

## Sin JSON crudo
`readableSummary(summary)` / `readable_summary(summary)`: si el resumen es un objeto JSON (`{"projectDir": …}` de los MCP), enseña hasta 2 pares `clave: valor` (60 caracteres); si el hub lo truncó a mitad (`{"projectDir": "/tmp/p", "lim…`, ni siquiera JSON válido), enseña los pares completos que cupieron (`projectDir: /tmp/p`) y `…` si no cupo ninguno; si no, el resumen tal cual (el hub ya lo manda como `Bash · ls`). El `name` no se toca aquí.

## Textos
Insignias y desplegables por `tr()` en GPUI (en Compose van en inglés a la espera de app multilenguaje): `running`, `OK`, `Error`, `Show result`, `Collapse`. El `name` del tipo (`Bash`, `Edit`…) no se traduce.

## Datos de prueba
- Sesión con transcripción sembrada desde el hub (`tool_use` / `tool_result`):
  - 3× `Bash` seguidos (`cargo test`, `cargo lint`, `cargo build`) → 1 grupo.
  - `Bash`, `Bash`, `Edit` → 2 grupos (2 Bash + 1 Edit suelto).
  - `Bash`, texto del agente ("mirando…"), `Bash` → 2 filas sueltas (el texto corta).
  - `Bash` con resultado + `Bash` sin resultado → grupo en curso (spinner).
  - `Bash` con `is_error` en una llamada → grupo con insignia de error.
  - `mcp__potion__board_get` con resumen truncado `{"projectDir": "/tmp/p", "lim` → fila legible sin `{`.
- En Android: sembrar por WS contra el hub aislado del skill; en GPUI: `ChatHarness` con `TranscriptItem::Tool`.
- Para los estados 7-9: una `mcp__potion__board_get` con resumen `{"projectDir": "/tmp/p", "limit": 5}` + una `Task` y una `Edit`, todas con resultado.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Grupo plegado | 3 Bash seguidos | `tool_group_<firstId>` con texto "Bash · 3 calls", insignia "Show result"/"Collapse"; los `tool_row_<id>` hijos no se ven |
| 2 | Grupo desplegado | Tocar el grupo plegado | El mismo `tool_group_<firstId>` con "Collapse" + un `tool_row_<id>` por llamada con su salida (`tool_output_<id>`) |
| 3 | Grupo en curso con spinner | Última llamada del grupo sin `tool_result` | `tool_group_<firstId>` con texto "running" y spinner (Compose `CircularProgressIndicator`, GPUI `spinner_ring`); al llegar el resultado pasa a plegado |
| 4 | Cambio de tipo = grupo nuevo | Bash, Bash, Edit | Dos grupos: `tool_group_<bash1>` ("Bash · 2 calls") + fila suelta `tool_row_<editId>` ("Edit · …") |
| 5 | Llamada suelta = fila normal | Un solo Bash entre textos | `tool_row_<id>` con "Bash · <resumen>", insignia "OK"/"Show result"/"running"/"Error" (por `tr()` en GPUI) sin fila de grupo |
| 6 | Error en una llamada del grupo | Un Bash del grupo con `is_error` | Grupo con insignia "Error" en color error; desplegado, la llamada fallida sale en color error |
| 7 | Icono por tipo | Bash + Edit + Read + Grep + `mcp__potion__board_get` + Task, cada uno suelto | Cada `tool_row_<id>` lleva `tool_icon_<id>` con el icono de la tabla (terminal, edit, file, search, plug, brain); la cabecera lleva `tool_group_icon_<firstId>` con el icono de su tipo |
| 8 | Color por estado | Una ok, una en curso y una con error | Icono y texto teñidos con el token: `info` en curso, `ok`, `err`; la cabecera del grupo usa el peor (una con error tiñe de `err` hasta el spinner y el "running") |
| 9 | Nada de JSON crudo | `mcp__potion__board_get` con resumen `{"projectDir": …}` | La fila enseña `mcp__potion__board_get · projectDir: …, …` y ningún `tool_row_*` contiene `{` en su texto |
| 10 | JSON truncado por el hub | `mcp__potion__board_get` con resumen `{"projectDir": "/tmp/p", "lim` | La fila enseña los pares completos (`projectDir: /tmp/p`); si no cupo ninguno, `…`. Nunca sale `{` crudo |

## Fuera de alcance
Tarjetitas de herramientas de Potion (tarjeta 3) y mensajes del sistema (tarjeta 4): la agrupación deja `groupKey` como parámetro para que la 3 aparte las suyas sin tocar esto. Permisos y preguntas (`QuestionCard`) siguen sustituyendo a su `tool_use` y no se agrupan.
