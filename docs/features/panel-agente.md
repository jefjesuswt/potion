# Feature: Panel del agente (pestaña "Agent" del panel derecho)

## Propósito
Un vistazo de la sesión en un solo sitio, como el panel lateral de Claude Code: qué está haciendo el agente, dónde trabaja, cuánto contexto lleva, su plan, lo que ha cambiado y sus tareas. Es también donde se abre y se revisa el plan (docs/features/plan-review.md).

## Archivos
- `gpui/src/ui/panel/agent.rs`: la pestaña (secciones y filas)
- `gpui/src/ui/panel/mod.rs`: `RightPanelTab::Agent`, primera pestaña (`tab_agent`)
- `gpui/src/ui/chat/header.rs`: botón `open_agent_btn` (icono `panel`)
- tests: `gpui/src/ui/panel/agent_test.rs`

## Datos de prueba
- Una sesión de Kai en `/home/user/potion`, rama `feat/readme`, 52 000 tokens de contexto, el plan de `protocol/examples/plan-reviews.json`, 2 archivos cambiados (+41 −3) y una tarea en marcha.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin sesión | Panel abierto sin sesión activa | "Open a session to see what its agent is doing." |
| 2 | Resumen | `open_agent_btn` en la cabecera del chat | Secciones "Now" (estado de la sesión y su último mensaje), "Environment" (carpeta, rama, modelo y modo), "Context" ("26 %"), "Plan", "Changes" ("+41 −3", "2 files"), "Tasks" ("1 running") |
| 3 | Sin plan | Sesión sin plan | En "Plan": "No plan yet" |
| 4 | Con plan | La sesión presentó un plan | En "Plan": título, estado y "v2 · 2 comments"; `agent_plan_row` lo abre en el mismo panel |
| 5 | Ir a cambios / tareas | `agent_changes_row`, `agent_tasks_row` | Cambia a la pestaña Changes o Terminal |

## Fuera de alcance
- "Outputs" (artefactos) y "Connectors" (MCP de la sesión): el hub aún no los expone en esta rama; los artefactos llegan con la rama del visor de artefactos.
