# Feature: Chats tuyos y tareas de agentes

> Lo usan los verificadores (skill `verify-feature`). Los estados 1–7 los cumplen la web única (0054), Android (Compose) y el escritorio (GPUI); el estado 8 (anotar), solo la web (nativos congelados por 0054).

## Propósito
Las sesiones que abre un agente (el coordinador con un worker, un revisor) o el propio hub (revisiones, arenas, debates, rutinas) llenaban tu lista de chats como si fueran tuyas. Tu lista enseña solo las que abriste tú; las demás son **tareas de agentes**: se ven aparte, se pueden abrir y se les puede escribir (steer) igual que siempre.

## Archivos
- Hub: `SessionSummary.startedBy` (`hub/src/protocol/hub-messages.ts`), columna `sessions.started_by`; quien lanza la sesión lo indica (`card-review.ts`, `arena-service.ts`, `debate-*.ts`, `routine-service.ts`; una sesión que lanza otra es `agent`). Test: `hub/test/session-starter.test.ts`.
- Fixture: `protocol/examples/sessions.json` (`startedBy`).
- Android: portada (`MobileHome.kt`) y la lista nueva de tareas de agentes.
- GPUI: sidebar (`ui/sidebar.rs`) y la lista nueva de tareas de agentes.

## Modelo
- `startedBy`: `you` | `agent` | `review` | `arena` | `debate` | `routine`. Si falta (hub antiguo): `agent` si tiene `parentSessionId`, si no `you`.
- **Tus chats** = `startedBy == you`. Es lo único que sale en la portada del móvil, en el sidebar del escritorio y en los grupos por persona.
- **Tareas de agentes** = el resto. Una fila fija al principio de tu lista, «Agent tasks», con cuántas están ocupadas ahora («2 running»: trabajando, arrancando o esperando un permiso), abre la lista de tareas:
  - Ordenadas: primero las que esperan algo de ti (permiso o pregunta), luego las que trabajan, luego el resto por `updatedAt`.
  - Cada fila: mascota y nombre de la persona, título, estado, y de dónde viene: «from Pat» (el nombre de la persona de la sesión padre), «Review», «Arena», «Debate» o «Routine».
  - Arriba, chips de persona (`agent_tasks_persona`; en GPUI `("agent_tasks_persona", i)`): el de una persona enseña sus tareas **y las que lanzó**. Así ves las conversaciones de Pat con otros agentes o lo que hizo Largo.
  - El selector de environment también las filtra.
- Abrir una tarea abre su chat normal: se lee, se puede escribir (steer) y se puede parar. También se llega desde la fila de aviso del chat humano (`agent_notice_row` en `mensajes-del-sistema.md`): toca la fila y se abre este mismo hilo.
- Nada se pierde de vista: los permisos y preguntas de una tarea siguen saliendo en Permissions y en los avisos; la tarjeta del tablero sigue abriendo la sesión de su worker (nodo Build) y el panel del agente del coordinador sigue enseñando a sus subagentes.
- Los chats sueltos (`kind: loose`) no cambian.

## Datos de prueba
- `protocol/examples/sessions.json`: «Ada · plan fase 2» y «Kai · bug del carrito» son tuyas; «Kai · pantalla de login», «Vera · verificar login» y «Kai · esperando hueco» las lanzó Ada (`agent`).
- Para el estado 4, una sesión más `startedBy: review` («Review: Pantalla de login», persona Vera, `idle`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Tu lista | Abrir la app | Solo «Ada · plan fase 2» y «Kai · bug del carrito»; arriba la fila `agent_tasks` «Agent tasks» con «1 running» (Kai · pantalla de login) |
| 2 | Tareas | Tocar `agent_tasks` | Lista `agent_tasks_list` con las 3 de Ada, cada una con «from Ada» |
| 3 | Por persona | Chip «Vera» (`agent_tasks_persona`) | Solo «Vera · verificar login» (con el chip «Ada», las 3 que lanzó) |
| 4 | Del hub | Con la revisión del dato de prueba | Sale con «Review» y no en tu lista |
| 5 | Abrir | Tocar una tarea | Se abre su chat: se lee todo y se manda un mensaje como steer, que interrumpe al agente. En el hilo agente↔agente (tarea con padre, `ThreadView`): compositor `thread_send_hint` «Escribe a {nombre}…», `thread_send_btn` («Mandar») y eco `thread_steer_msg`. En una tarea sin padre (p. ej. una revisión del hub), que abre la pantalla de chat (`chat.md` estados 11–21): el compositor del chat (`composer_text` / `composer_send`; parada, «Message to resume the session…») y tu mensaje sale como burbuja en el feed |
| 6 | Sin tareas | Todas las sesiones son tuyas | No hay fila `agent_tasks` |
| 7 | Hub antiguo | Sin `startedBy` | Las que tienen `parentSessionId` son tareas; el resto, tuyas |
| 8 | Anotar (pendiente hub) | Pulsar «Anotar» (`thread_note_btn`) en el hilo abierto (en `ThreadView`, botón; en la pantalla de chat de una tarea, opción «Annotate» del menú «⋯» `chat_more`; en tus propios chats no sale) | Requiere el cambio de hub de `notes.md` (propuesta 3): sin él, `thread_note_na` («Anotar necesita el cambio de hub (ver notas)») en vez de guardar. Con él: composer de nota (`thread_note_hint` «Añade una nota…»); al guardar sale en el hilo (`thread_note_<id>` con tu texto y la hora): la ve el agente, no interrumpe y la lee en su próximo turno. «Mandar mensaje» es el steer del estado 5 (interrumpe) |

## Textos
| en | es |
|---|---|
| Agent tasks | Tareas de agentes |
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
