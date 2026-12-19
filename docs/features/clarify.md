# Feature: preguntas del agente (clarify nativo)

## Propósito
Cuando un agente necesita decisiones del usuario, la app muestra sus preguntas como un formulario nativo
(no HTML) que se responde de una vez. Cubre dos orígenes:
- `AskUserQuestion` de Claude (1–4 preguntas): antes salía como «Permiso necesario: AskUserQuestion» y no se podía responder.
- La herramienta del hub `clarify` (MCP `potion`, todos los roles): clarify largo sin el tope de 4 preguntas,
  con el mismo formato que la skill `clarify-artifact` (grupos, ★ clave, recomendada, «Otra» con nota, abiertas, decididas).

Decisión: [0041](../decisions/0041-clarify-nativo.md).

## Archivos
- Hub: `hub/src/protocol/questions.ts`, `hub/src/questions/`, `hub/src/store/question-repository.ts`,
  `hub/src/runtime/claude/ask-user-question.ts`, herramienta `clarify` en `hub/src/coordinator/hub-toolset.ts`.
- GPUI: `gpui/src/protocol/questions.rs`, `gpui/src/state/questions_state.rs`, `gpui/src/ui/chat/questions.rs`.
- Kotlin `shared`: `protocol/QuestionSet.kt`, `data/QuestionRepository.kt`.
- Compose (Android y escritorio): `app/ui/.../chat/QuestionCard.kt`, `QuestionBlock.kt`, `QuestionForm.kt`; en `ChatScreen`, `PermissionsScreen` y las insignias (`app/Waiting.kt`).
- Tests: `hub/test/questions.test.ts`, `gpui/src/ui/chat/questions_test.rs`, `app/shared/.../QuestionRepositoryTest.kt`, `app/desktopApp/.../QuestionCardTest.kt`.

## Datos de prueba
- Fixture `protocol/examples/question-sets.json`: un set `clarify` pendiente con 8 preguntas (2 grupos, una clave,
  una múltiple, una abierta, una decidida) y un set `ask` respondido.
- Hub local con Claude real (haiku): `cd hub && SMOKE_PORT=4517 bun scripts/smoke-clarify.ts`; el agente llama a `clarify` con esas 8 preguntas.
  Capturas en `docs/evidence/clarify/`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Pendiente en el chat | Abrir la sesión con un set pendiente | Panel fijo sobre el compositor (`questions_pending_scroll`) con `questions_card_<setId>`, título del set, «Waiting for your answer» / «Esperando tu respuesta» |
| 2 | Grupos | Set con `group` | Etiqueta del grupo en mayúsculas antes de sus preguntas |
| 3 | Recomendada | Pregunta con opción `recommended` | Chip «Recommended» / «Recomendada»; la opción viene marcada |
| 4 | Clave | Pregunta con `key: true` | «★» delante del título |
| 5 | Única / múltiple | `multiple` false / true | Radio (`q_<setId>_<qid>_<optId>`) / casillas |
| 6 | Otra + nota | Toda pregunta con opciones | Última opción «Other» / «Otra» (`…_other`), campo de nota debajo |
| 7 | Abierta | `options: []` | Solo el campo de texto «Your answer» / «Tu respuesta» |
| 8 | Decidida | `decided` | Texto de la decisión, sin controles, chip «Decided» / «Decidida» |
| 9 | Enviar | Botón (web: en el resumen, ver 14–18) `questions_submit_<setId>` «Send answers» / «Enviar respuestas» | Un solo `questions.answer` con todas; la tarjeta pasa a solo lectura |
| 10 | Respondida | Set `answered` | En el sitio del tool_use que la abrió; sin tool_use en la conversación va entre los mensajes por `createdAt`, no al final (al final solo van pendientes): cada pregunta con su respuesta y nota, sin controles; «Answered» / «Respondidas» |
| 11 | Caducada | Set `expired` (sesión detenida o turno cortado en `AskUserQuestion`) | «Expired» / «Caducadas», sin controles. Con `tool_use` en la conversación va en su sitio; sin él va entre los mensajes por `createdAt`, no al final (al final solo van pendientes) |
| 12 | Encontrable | Hay sets pendientes | Insignia «n waiting» / «n esperando» del menú; fila de la sesión: «Waiting for your answer (n)»; página Permisos: sección «Questions waiting» con botón `open_questions_<setId>` |
| 13 | Sesión larga | Sesión con más de 1000 eventos (compactada o reanudada) | Regla de plataforma (Android, escritorio y web 1.2): el cliente pagina `session.history` con `afterSeq` hasta agotar, no una sola página. El set respondido va en el sitio de su `tool_use`; si el tramo cargado no lo trae, entre los mensajes por fecha. El último elemento es el mensaje más reciente; al final solo van pendientes |
| 14 | Por pasos (web) | Set pendiente con 2+ preguntas abiertas | Una sola pregunta a la vez (`questions_current_<setId>_<qid>`), con su etiqueta de grupo encima. Indicador `questions_step_<setId>`: puntos (hasta 10) y «2 of 5» (cuenta solo las abiertas; las decididas no son paso). Botones: `questions_prev_<setId>` «Back» (no en la primera), `questions_skip_<setId>` «Skip», `questions_next_<setId>` «Next» («Review» en la última) |
| 15 | Saltar | «Skip» en una pregunta no clave | Se pueden saltar todas menos las clave (★, `key: true`). Una clave no tiene «Skip» y, mientras no tenga respuesta (opción o nota), «Next»/«Review»/«Send answers» quedan desactivados con el aviso `questions_required_<setId>` «★ questions need an answer before you go on»: tampoco se salta con Next. La saltada queda sin opción marcada y con chip «Skipped»; elegir una opción o escribir nota la deshace. Al agente le llega **sin respuesta**: no va en `questions.answer`; `clarify` devuelve `opcion: null, texto: null` / `opciones: [], textos: []` y `nota: ""` (abierta: `nota: ""`) (`hub/test/questions.test.ts`, «una pregunta saltada en la web…»); en `AskUserQuestion` el SDK recibe `"(sin respuesta)"` con `annotations: { unanswered: "skipped" }` (mismo archivo, «AskUserQuestion → … updatedInput») |
| 16 | Volver atrás | «Back» | Conserva lo elegido, las notas y las saltadas de cada pregunta (un solo formulario para todo el set) |
| 17 | Resumen | «Review» tras la última | «Review your answers»; `questions_summary_<setId>` con todas las preguntas por grupo: la respuesta («→ …» y nota), «You skipped this one» + `q_skipped_<setId>_<qid>`, las decididas con «Decided». Cada abierta con `q_edit_<setId>_<qid>` «Edit»: lleva a su paso y el botón principal pasa a «Back to review» |
| 18 | Enviar por pasos | `questions_submit_<setId>` «Send answers» (solo en el resumen) | Un solo `questions.answer` sin las saltadas ni las decididas. Con una sola pregunta (lo normal en `AskUserQuestion`) no hay indicador ni resumen: «Skip» y «Send answers» van en la misma pregunta (Skip envía sin respuesta) |

## Comportamiento del hub
- `session.history` devuelve los eventos más viejos primero (`ORDER BY seq LIMIT`): con `limit = 1000`
  y sin `afterSeq` solo llegan los 1000 primeros. En sesiones largas eso deja fuera el `tool_use`
  del clarify y su tarjeta huérfana cae al final (tarjeta b6920bec).

## Comportamiento del hub
- `AskUserQuestion` (Claude): `canUseTool` lo intercepta y abre un set `ask`. Al responder, el SDK recibe
  `updatedInput = { questions, answers: { [pregunta]: "etiqueta, etiqueta" | nota }, annotations: { [pregunta]: { notes } } }`.
- `clarify`: la herramienta bloquea hasta la respuesta y devuelve `{ "<id>": { "opcion", "texto", "nota" } }` (o `"opciones", "textos"` si es múltiple; el texto acompaña al id para que el agente no adivine)
  (`"otra"` cuando eligió Otra: la respuesta es la nota).
- Persistencia: tabla `question_sets`. Reiniciar la app no pierde nada (`questions.list`). Si el hub se reinicia,
  los `ask` pendientes caducan (el proceso del SDK ya no existe) y los `clarify` pendientes siguen: al responderlos,
  las respuestas le llegan a la sesión como mensaje (y la reanudan).
- Mientras hay preguntas pendientes, la sesión está en `waiting_permission` (esperándote).
- Push: con la app en segundo plano, un set pendiente avisa «<Persona> has a question for you» o «… has N questions for you», y abre la sesión. En modo `full` lleva el título. Se retira al responderlo o cuando caduca.

## Evidencia web por pasos (tarea a1321e77)
`web/e2e/clarify-steps.spec.ts`: set de 5 abiertas + 1 decidida en el chat, teléfono claro y oscuro; capturas y vídeo en `.potion/runs/a1321e77-6d70-4e30-b638-8ffcc0b70b27/`.

## Fuera de alcance
- Descartar un set sin responder y las vistas previas (`preview`) de las opciones de `AskUserQuestion`.

## Prueba a mano en GPUI (2026-11-27)
Con `SMOKE_PORT=4517 bun scripts/smoke-clarify.ts` (Claude haiku real) y GPUI contra ese hub, se respondió con clics: Q1 «Solo permisos» y Q2 Android + Escritorio. Luego scroll hasta «Send answers» y enviar. La herramienta devolvió `{"Q1":{"opcion":"b"},"Q2":{"opciones":["a","b"]},…}` y la tarjeta quedó «Answered» (`docs/evidence/clarify/gpui-manual-*.png`). Antes de este arreglo el panel de preguntas pendientes no hacía scroll y «Send answers» quedaba fuera de alcance.
