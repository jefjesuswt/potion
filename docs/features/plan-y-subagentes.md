# Feature: Plan y subagentes

> Decisión: `docs/decisions/0049-plan-y-subagentes.md`. Lo usan los verificadores (skill `verify-feature`). Basado en savvy-progress (MIT).

## Propósito
Ver de un vistazo cómo va un trabajo largo de un agente: su plan (fase y tareas hechas de las planeadas) y los subagentes en los que delega, con qué hace cada uno, cuánto contexto lleva y cuánto tarda.

## Archivos
- Hub: `hub/src/protocol/crew.ts`, `hub/src/crew/` (seguimiento por sesión y herramientas `progress` y `step`), mapeo en `hub/src/runtime/claude/crew-event-mapper.ts`.
- GPUI: barra en `gpui/src/ui/chat/crew_band.rs`; secciones «Progress» y «Subagents» en la pestaña Agent (`gpui/src/ui/panel/agent_crew.rs`).
- Compose: `app/ui/.../crew/CrewBand.kt` y `CrewSheet.kt`.
- Ejemplo del protocolo: `protocol/examples/session-crew.json`.
- Tests: `hub/test/crew.test.ts`, `gpui/src/ui/panel/agent_crew_test.rs`, `app/.../CrewScreensTest.kt`.

## Datos de prueba
`protocol/examples/session-crew.json`: un plan «Dark mode» en fase `delegate`, 2 de 5 tareas hechas, y tres subagentes:
- `t1`, `general-purpose`, «Write theme tests», en marcha, con pasos (2 de 5, «Light/dark toggle»), Sonnet, 68 000 tokens de contexto;
- `t2`, `code-reviewer`, «Review tokens», en marcha, sin pasos;
- `t3`, `general-purpose`, «Map the screens», terminado en 95 s con 41 200 tokens.

## Protocolo
- `session.crew` (petición `{ sessionId }` y aviso) → `{ sessionId, plan, agents }`.
- `plan`: `null` o `{ title, phase, total, done, finished, tasks: [{ title, after }], updatedAt }`. `phase`: `plan`, `design`, `delegate`, `review` o `close`.
- `agents[]`: `{ id, toolUseId?, type, description, status, model?, depth, contextTokens, tokens, toolUses, durationMs, lastTool?, summary?, stepDone?, stepTotal?, stepNote?, startedAt, endedAt? }`. `status`: `running`, `done`, `failed` o `stopped`. Ordenados por `startedAt`.

## Herramientas para el agente
- `progress` (solo el agente principal): cambia lo que se pase y deja lo demás. Límites: título 120, 50 tareas, 20 dependencias por tarea. Desde un subagente responde «ignored: only the main agent reports progress».
- `step` (solo subagentes): `done`, `total` y `note` corta. Desde el agente principal responde «ignored: only subagents report steps».
- El prompt de las personas pide usar `progress` en trabajos de varios pasos y pedir a cada subagente, en su encargo, que informe con `step`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin nada | Sesión sin plan ni subagentes | No hay `crew_band`. En el detalle: «No plan reported» / «No subagents yet» (`crew_plan_empty`, `crew_agents_empty`) |
| 2 | Con plan | El agente llamó a `progress` | `crew_band` encima del compositor: título (`crew_band_title`), fase (`crew_band_phase`, «Delegate»), «2/5 tasks» (`crew_band_count`) y barra de progreso |
| 3 | Con subagentes | Hay subagentes en la sesión | En la barra, el botón «3 agents» (`crew_band_agents`), que abre el detalle. Sin plan, la barra muestra solo «Subagents» y el botón |
| 4 | Detalle del plan | Abrir el detalle | Sección «Progress» (`crew_plan`): título, fase, «2/5 tasks» y la lista de tareas (`crew_task_<n>`, numeradas desde 1) |
| 5 | Subagente con pasos | `t1` | Fila `crew_agent_t1`: mascota trabajando, tipo, descripción, «2/5 · Light/dark toggle», modelo y «34 % context» |
| 6 | Subagente sin pasos | `t2` | Fila `crew_agent_t2`: «Running» y su contexto; si no hay contexto aún, «Starting…» |
| 7 | Terminado | `t3` | Fila `crew_agent_t3`: mascota contenta, «Done · 1 min 35 s · 41.2k tokens». `failed`: «Failed», mascota con error; `stopped`: «Stopped» |
| 8 | Plan terminado | `progress` con `finished: true` | En la barra, «Done» en verde y la barra llena |
| 9 | En vivo | Llega un aviso `session.crew` | La barra y el detalle se actualizan sin recargar |

## Textos
| en | es |
|---|---|
| Progress | Progreso |
| Subagents | Subagentes |
| No plan reported | Sin plan informado |
| No subagents yet | Aún no hay subagentes |
| {done}/{total} tasks | {done}/{total} tareas |
| {n} agents / 1 agent | {n} agentes / 1 agente |
| Plan · Design · Delegate · Review · Close | Plan · Diseño · Delegar · Revisión · Cierre |
| Done | Hecho |
| Running · Starting… · Failed · Stopped | En marcha · Arrancando… · Falló · Detenido |
| {n} % context | {n} % de contexto |
| {n}k tokens | {n}k tokens |

## Fuera de alcance
- Coste por subagente (el hub no tiene precios).
- Persistencia tras reiniciar el hub.
- Subagentes de opencode y agy.
- Animaciones propias por tipo de subagente: se usa la mascota de Potion.
