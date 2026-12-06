# 0008 — Fase 3: coordinador, roles y herramientas MCP

- **Fecha**: 2026-11-22
- **Estado**: aceptado
- **Incluye**: el bloque C de la auditoría (docs/decisions/0006)

## Criterio de la fase (SPEC §19)

> El coordinador lanza 2 workers en worktrees, le cambias la tarea a uno a través del coordinador, y nada llega a "Verificado" sin un PASS ajeno.

Verificado con Claude real (`hub/scripts/smoke-phase3.ts`, todo en haiku), 7 de 7:
- la coordinadora lanzó 2 sesiones hijas;
- cada una en su propio worktree;
- el worker 1 hizo su tarea;
- el worker 2 recibió la tarea nueva **a través de la coordinadora** y la hizo;
- la coordinadora recibió los avisos de sus hijos;
- el repo original siguió limpio.

La parte del "PASS ajeno" se cubre con tests (abajo).

## Diseño

### Bloque C de la auditoría
- **Despacho único con actor**:
  - `Router.dispatch(type, payload, ctx)`, donde `ctx.actor` sale de **la conexión**, nunca del payload.
  - La app usa `HUMAN_CONTEXT`. Las herramientas MCP usan la sesión dueña: `{ kind: "session", sessionId, personaId }`.
  - Los handlers del tablero ya no fijan el actor al humano.
- **Eventos de dominio** en el bus: `session.turn_ended { sessionId, outcome, lastText }` y `verdict.submitted { card, verdict }`.
  - El push ya no reconstruye "veredicto nuevo" con una heurística de 2 s.
  - El broadcaster solo reenvía a la app los eventos del protocolo.
- **Consumidores con efectos diferidos**: `bus.on(type, handler, { deferred: true })` entrega el evento al terminar la transición en curso. Lo usan el push y el aviso al coordinador.

### Roles (`roles/*.yaml`, con override en `~/.potion/roles/`)

Cada rol tiene:
- `contract`: va al system prompt;
- `hubTools`: las herramientas del hub que puede usar;
- `denyTools`: herramientas de Claude Code prohibidas.

Los cuatro base:

| Rol | Herramientas del hub | Prohibido |
|---|---|---|
| coordinador | personas, sesiones (lanzar, hablar, estado, detener), tablero salvo veredictos | `Edit`, `Write`, `NotebookEdit` |
| worker | ver tablero, comentar, adjuntar evidencia, mover tarjeta | — |
| verificador | lo del worker + `verdict_submit` | `Edit`, `NotebookEdit` |
| revisor | ver tablero, comentar, `verdict_submit` | `Edit`, `Write`, `NotebookEdit` |

Un rol desconocido o inválido no da herramientas del hub (falla cerrado).

### Herramientas MCP "potion" (`HubToolset`)
- Son **adaptadores sobre los comandos del Router**: misma validación, mismas reglas del tablero y mismo contrato de respuesta. Los esquemas se reutilizan desde `ClientMessages` donde coinciden.
- Herramientas: `personas_list`, `sessions_list`, `session_start` (`brief` ≤ 4000 caracteres, `worktree`), `session_send` (`steer | queue | interrupt`), `session_status`, `session_stop`, `board_get`, `card_create`, `card_move`, `card_assign`, `card_comment`, `evidence_attach`, `verdict_submit`.
- Devuelven **tarjetas resumidas** (id, título, estado, motivo de bloqueo, owner), no el documento entero: ahorra tokens.
- El puerto `AgentRuntime` las recibe como `HubTool` neutral. `ClaudeRuntime` las monta como servidor MCP en proceso (`createSdkMcpServer`, `alwaysLoad`) y las auto-aprueba en `allowedTools`.

### Sesiones hijas, worktrees y aviso
- `parentSessionId` en las sesiones (migración 3, protocolo). Una sesión **solo controla a las sesiones que lanzó**: con cualquier otra, `forbidden`. Un agente nunca dirige tus sesiones ni las de otro coordinador.
- `WorktreeManager`: un `git worktree` por worker en `~/.potion/worktrees/<repo>-<id>`, rama `potion/<id>`, **fuera del repo**.
- `CoordinatorNotifier`: cuando un hijo termina un turno o falla, avisa a la madre con un mensaje corto (estado + último texto, ≤ 600 caracteres) en modo `queue`. Solo lo hace si la madre está viva: no se reanuda un coordinador detenido solo para avisarle.
- `LaunchSpecBuilder`: arma el spec del runtime a partir de la persona, el rol, sus herramientas y su prompt. `SessionService` ya no sabe de prompts.

## Verificación

- `bun test`: 106 tests (8 nuevos de la fase 3).
- Test de mutación de cada guardrail nuevo, los 6 detectados:
  - solo controla a sus hijas;
  - las herramientas se filtran por rol;
  - el actor es la sesión dueña;
  - no se reanuda a un coordinador detenido;
  - la hija queda registrada con su madre;
  - se aplican las prohibiciones del rol.
- "Nada llega a verificado sin PASS ajeno", por la vía MCP:
  - el worker no tiene `verdict_submit`, y su `card_move → verified` da `needs_pass`;
  - la verificadora sí verifica;
  - el PASS de una owner queda registrado pero no verifica;
  - el coordinador no puede marcar `done` (`needs_human`).

## A tener en cuenta

- **Coste**: cada fin de turno de un hijo abre un turno del coordinador (en producción, opus). Con workers que responden mucho, eso suma. Si se nota en la cuota, la siguiente palanca es agrupar avisos o avisar solo al cerrar la tarjeta.
- **Aviso del SDK**: las herramientas en `allowedTools` (las de la persona y las del hub) se auto-aprueban sin pasar por `canUseTool`, y el SDK lo avisa por consola. Es lo que queremos en ambos casos.
- **Pendiente para la fase 4**: `AgentSpec` neutral, `RuntimeRegistry` y el adaptador de opencode para el revisor.

## Enmienda: menos ruido al coordinador (tarjeta 97b2ddb4, vueltas 2-3)
- `CoordinatorNotifier` ya no avisa de sesiones con `startedBy` review, arena, debate o routine: su turno no es trabajo del coordinador.
- La tarjeta avisa al pasar a `verified` o `blocked` mediante el evento de dominio `card.status_changed`, que emite `BoardService` con el estado anterior (sin memoria en el notifier: un reinicio no pierde transiciones; un comentario, evidencia o reasignación posterior no reavisa). Aviso con topic `verdict`, no `child_turn`. El `board.changed` del protocolo no cambia.
- 3 FAIL seguidos del mismo owner escalan con 1 aviso (motivo recortado a 200). Cada veredicto guarda su `ownerSessionId` (campo opcional, compatible) y la racha se calcula de los veredictos: un PASS, un BLOCKED, reasignar o un reinicio reinician bien la cuenta.
- El revisor sigue sin hablar con el worker por chat: el único canal es el veredicto (verdict-feedback). Sin canal nuevo.
- Tests: `hub/test/coordinator-notifier.test.ts` (rojo real contra la vuelta anterior, verde después).
