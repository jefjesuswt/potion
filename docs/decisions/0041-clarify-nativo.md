# 0041 — Preguntas del agente como formulario nativo (`AskUserQuestion` y `clarify`)

- **Fecha**: 2026-11-25
- **Estado**: aceptado

## Contexto
El runtime de Claude mandaba toda herramienta por el flujo genérico de permisos (`canUseTool` → `askPermission`):
`AskUserQuestion` aparecía como «Permiso necesario» y no se podía contestar. Además, muchos clarify no caben en
las 4 preguntas de `AskUserQuestion`. En Claude Code el usuario usa la skill `clarify-artifact` (página HTML con la
base del artifact); Potion tiene su propia UI, así que el equivalente es un formulario nativo.

## Decisión
- **Un solo modelo, `QuestionSet`** (`hub/src/protocol/questions.ts`) para los dos orígenes (`source: "ask" | "clarify"`).
  Campos en inglés como el resto del protocolo; la entrada de la herramienta `clarify` usa las claves en español de la
  skill (`grupo`, `titulo`, `contexto`, `clave`, `opciones[{id, texto, detalle, recomendada}]`, `multiple`, `decidida`)
  para que el agente reutilice el mismo JSON.
- **`QuestionBroker`** (`hub/src/questions/`), análogo a `PermissionBroker`: abre el set, lo persiste, publica
  `questions.changed` y espera la respuesta. Respuestas validadas (opciones existentes, una sola si no es múltiple,
  `other` con nota).
- **`AskUserQuestion`**: `ClaudeRuntime` lo intercepta antes de pedir permiso (`RuntimeCallbacks.askQuestions`) y
  devuelve `{behavior: "allow", updatedInput: {questions, answers, annotations}}`, como documenta el Agent SDK
  (claves = texto de la pregunta, valores = etiquetas separadas por «, », la nota en `annotations[...].notes`).
  Las etiquetas terminadas en «(Recommended)» se marcan como recomendadas.
- **Herramienta `clarify`** en `HubToolset`, para todos los roles (`LaunchSpecBuilder` la añade siempre). Bloquea hasta
  la respuesta y devuelve `{id: {opcion, texto, nota}}` (o `opciones, textos` si es múltiple). Recibe la señal de cancelación de MCP y el id del
  tool_use (`_meta["claudecode/toolUseId"]`), con el que la app coloca la tarjeta en su sitio del chat.
- **Persistencia** en `question_sets` (migración 9). Al arrancar el hub, los `ask` pendientes caducan (su proceso ya no
  existe); los `clarify` siguen pendientes y, si se responden sin nadie esperando, la respuesta entra a la sesión como
  mensaje en cola (que la reanuda). Así un clarify largo sobrevive a un reinicio.
- **Estado de la sesión**: se reutiliza `waiting_permission` («te está esperando») en vez de un estado nuevo, para no
  romper clientes.
- **Protocolo 0.25.0**: `questions.list {sessionId?, status?}`, `questions.answer {setId, answers}` y el evento
  `questions.changed`.
- **Clientes**: GPUI pinta el set como tarjeta en el chat (reemplaza la fila del tool_use), con resumen en la barra
  lateral y en Permisos. Kotlin `shared` tiene modelo y repositorio; la pantalla de Android queda pendiente.

## Alternativas descartadas
- Reutilizar `permission.requested` con un campo extra: mezcla dos flujos con respuestas distintas.
- Un evento nuevo de `SessionEvent`: obligaría a todos los clientes a entender un `kind` nuevo del log.

## Verificación
- `hub/test/questions.test.ts` (broker, mapeo de `AskUserQuestion`, herramienta `clarify`, persistencia y reinicio).
- `gpui/src/ui/chat/questions_test.rs` y fixture `protocol/examples/question-sets.json` en hub, GPUI y Kotlin.
- Captura de GPUI con un clarify real de 8 preguntas contra un hub local, respondido de punta a punta.
