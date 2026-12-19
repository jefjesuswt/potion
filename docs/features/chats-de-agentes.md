# Feature: Chats tuyos y sesiones de agentes

> Lo usan los verificadores (skill `verify-feature`). Los estados 1–7 los cumple la web única (0054) con «Agent sessions»; Android (Compose) y GPUI quedan congelados por 0054 y conservan sus nombres, textos y test tags anteriores (`Agent tasks`, `agent_tasks*`, `agent_task_row_<id>`); el estado 8 (anotar), solo la web.

## Propósito
Las sesiones que abre un agente (el coordinador con un worker, un revisor) o el propio hub (revisiones, arenas, debates, rutinas) llenaban tu lista de chats como si fueran tuyas. Tu lista enseña solo las que abriste tú; las demás son **sesiones de agentes**: se ven aparte, se pueden abrir y se les puede escribir (steer) igual que siempre.

## Archivos
- Hub: `SessionSummary.startedBy` (`hub/src/protocol/hub-messages.ts`), columna `sessions.started_by`; quien lanza la sesión lo indica (`card-review.ts`, `arena-service.ts`, `debate-*.ts`, `routine-service.ts`; una sesión que lanza otra es `agent`). Test: `hub/test/session-starter.test.ts`.
- Fixture: `protocol/examples/sessions.json` (`startedBy`).
- Web (0057 T1): `web/src/sessions/AgentSessions.tsx`, ruta `/agent-sessions` (con redirección de `/tasks`), `agent_sessions*` y `agent_session_row_<id>`; `isAgentSession`.
- Clientes congelados (0054): Android y GPUI conservan sus nombres, textos y test tags anteriores; no se verifican como web.

## Modelo
- `startedBy`: `you` | `agent` | `review` | `arena` | `debate` | `routine`. Si falta (hub antiguo): `agent` si tiene `parentSessionId`, si no `you`.
- **Tus chats** = `startedBy == you`. Es lo único que sale en la portada del móvil, en el sidebar del escritorio y en los grupos por persona.
- **Sesiones de agentes** = el resto. Una fila fija al principio de tu lista, «Agent sessions», con cuántas están ocupadas ahora («2 running»: trabajando, arrancando o esperando un permiso), abre la lista de sesiones:
  - Ordenadas: primero las que esperan algo de ti (permiso o pregunta), luego las que trabajan, luego el resto por `updatedAt`.
  - Cada fila: mascota y nombre de la persona, título, estado, y de dónde viene: «from Pat» (el nombre de la persona de la sesión padre), «Review», «Arena», «Debate» o «Routine».
  - Arriba, chips de persona (`agent_sessions_persona`): el de una persona enseña sus sesiones **y las que lanzó**. Así ves las conversaciones de Pat con otros agentes o lo que hizo Largo.
  - El selector de environment también las filtra.
- Abrir una sesión abre su chat normal: se lee, se puede escribir (steer) y se puede parar. También se llega desde la fila de aviso del chat humano (`agent_notice_row` en `mensajes-del-sistema.md`): toca la fila y se abre este mismo hilo.
- Nada se pierde de vista: los permisos y preguntas de una sesión siguen saliendo en Permissions y en los avisos; la tarjeta del tablero sigue abriendo la sesión de su worker (nodo Build) y el panel del agente del coordinador sigue enseñando a sus subagentes.
- Los chats sueltos (`kind: loose`) no cambian.

## Datos de prueba
- `protocol/examples/sessions.json`: «Ada · plan fase 2» y «Kai · bug del carrito» son tuyas; «Kai · pantalla de login», «Vera · verificar login» y «Kai · esperando hueco» las lanzó Ada (`agent`).
- Para el estado 4, una sesión más `startedBy: review` («Review: Pantalla de login», persona Vera, `idle`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Tu lista | Abrir la app | Solo «Ada · plan fase 2» y «Kai · bug del carrito»; arriba la fila `agent_sessions` «Agent sessions» con «1 running» (Kai · pantalla de login) |
| 2 | Sesiones | Tocar `agent_sessions` | Lista `agent_sessions_list` en `/agent-sessions` con las sesiones de Ada, cada una con «from Ada» |
| 3 | Por persona | Chip «Vera» (`agent_sessions_persona`) | Solo «Vera · verificar login» (con el chip «Ada», las 3 que lanzó) |
| 4 | Del hub | Con la revisión del dato de prueba | Sale con «Review» y no en tu lista |
| 5 | Abrir | Tocar una sesión | Una sesión con padre abre su hilo (`thread_view`): cabecera con el título y «Ada · Stopped · from Kai · carpeta», la píldora `thread_parent` «Thread with {chat padre}», los mensajes `thread_message` (lo que pidió quien la lanzó a la derecha con su nombre —si su sesión ya no está, el origen: «Review», «Arena», «Debate», «Routine» o «Agent»—; lo que responde el agente a la izquierda; un veredicto enseña los hallazgos y, debajo, la tarjeta `verdict_card`) y, si está parada, `session_stopped_note` «{nombre}'s session stopped». Abajo, el compositor (`thread_send_hint` «Write to {nombre}…») manda con `thread_send_btn` («Send») como steer (`thread_steer_msg`), que interrumpe al agente. Una sesión sin padre (p. ej. una revisión del hub) abre su chat normal (`chat.md` estados 11–21): se lee todo y el compositor del chat (`composer_text` / `composer_send`; parada, se ve normal y el mensaje la reanuda) manda el mensaje como burbuja en el feed |
| 6 | Sin sesiones | Todas las sesiones son tuyas | No hay fila `agent_sessions` |
| 7 | Hub antiguo | Sin `startedBy` | Las que tienen `parentSessionId` son sesiones de agente; el resto, tuyas |
| 8 | Anotar (pendiente hub) | Pulsar «Annotate» (`thread_note_btn`) en el hilo abierto (en `ThreadView`, botón junto a «Send» bajo el compositor; en la pantalla de chat de una sesión, opción «Annotate» del menú «⋯» `chat_more`; en tus propios chats no sale) | Requiere el cambio de hub de `notes.md` (propuesta 3): sin él, `thread_note_na` («Annotating needs the hub change (see notes)») en vez de guardar. Con él: composer de nota (`thread_note_hint` «Añade una nota…»); al guardar sale en el hilo (`thread_note_<id>` con tu texto y la hora): la ve el agente, no interrumpe y la lee en su próximo turno. «Mandar mensaje» es el steer del estado 5 (interrumpe) |

## Web (J4, como AgentTasksScreen.kt de Compose congelado)
- Lista `agent_sessions_list`: cabecera «Agent sessions» con atrás; píldoras «All» (`agent_sessions_filter_all`) y una por persona (`agent_sessions_persona`) en el orden de la lista de personas; filas `agent_session_row_<id>` con la mascota (44), título, hora corta («5 min ago») y «Persona · Estado · origen» (Ready, Working, Stopped…; «Waiting for you» en ámbar si espera permiso). Sin sesiones: cabecera y `agent_sessions_empty` «No agent sessions». `/tasks` redirige a `/agent-sessions`.
- Pareja visual: `docs/visual/comparacion.md` (J4, `agent-tasks-*`); el hilo va como evidencia extra (Compose no tiene captura).

## Textos
| en | es |
|---|---|
| Agent sessions | Sesiones de agentes |
| {n} running | {n} trabajando |
| from {name} | de {name} |
| Review · Arena · Debate · Routine | Revisión · Arena · Debate · Rutina |
| Write to {name}… | Escribe a {nombre}… |
| Add a note… | Añade una nota… |
| Annotate | Anotar |
| Send | Mandar |
| Annotating needs the hub change (see notes) | Anotar necesita el cambio de hub (ver notas) |

## Fuera de alcance
- Cómo se ven los mensajes automáticos de Potion dentro del chat (siguiente feature).
- Que el revisor hable directamente con el worker (siguiente feature).
- Agrupar llamadas a herramientas en el chat.
