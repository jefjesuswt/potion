# Feature: Panel del agente (pestaña "Agent" del panel derecho)

## Propósito
Un vistazo de la sesión en un solo sitio, como el panel lateral de Claude Code: qué está haciendo el agente, dónde trabaja, cuánto contexto lleva, su plan, lo que ha cambiado, sus tareas, lo que ha publicado y sus MCP. Es también donde se abre y se revisa el plan (docs/features/plan-review.md).

## Archivos
- `gpui/src/ui/panel/agent.rs`: la pestaña (secciones y filas)
- `gpui/src/ui/panel/mod.rs`: `RightPanelTab::Agent`, primera pestaña (`tab_agent`)
- `gpui/src/ui/chat/header.rs`: botón `open_agent_btn` (icono `panel`)
- `gpui/src/ui/shell_agent_actions.rs`: carga «Outputs» y «Connectors» al abrir la sesión y abre un resultado en el visor
- hub: `session.connectors` (petición y evento, `hub/src/protocol/connectors.ts`), sacado del `system/init` del Agent SDK; ejemplo `protocol/examples/session-connectors.json`
- tests: `gpui/src/ui/panel/agent_test.rs`, `hub/test/connectors.test.ts`

## Datos de prueba
- Una sesión de Kai en `/home/user/potion`, rama `feat/readme`, 52 000 tokens de contexto, el plan de `protocol/examples/plan-reviews.json`, 2 archivos cambiados (+41 −3) y una tarea en marcha.
- Artefactos de `protocol/examples/artifacts.json` (`demo` publicado por la sesión, `landing` por nadie) y los conectores de `protocol/examples/session-connectors.json`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin sesión | Panel abierto sin sesión activa | "Open a session to see what its agent is doing." |
| 2 | Resumen | `open_agent_btn` en la cabecera del chat | Secciones "Now" (estado de la sesión y su último mensaje), "Environment" (carpeta, rama, modelo y modo), "Context" ("26 %"), "Plan", "Changes" ("+41 −3", "2 files"), "Tasks" ("1 running") |
| 3 | Sin plan | Sesión sin plan | En "Plan": "No plan yet" |
| 4 | Con plan | La sesión presentó un plan | En "Plan": título, estado y "v2 · 2 comments"; `agent_plan_row` lo abre en el mismo panel |
| 5 | Ir a cambios / tareas | `agent_changes_row`, `agent_tasks_row` | Cambia a la pestaña Changes o Terminal |
| 6 | Sin resultados ni conectores | Sesión que no ha publicado nada y aún no ha arrancado | "Outputs": "No outputs yet" (`agent_outputs_empty`); "Connectors": "Listed when the session starts" (`agent_connectors_empty`) |
| 7 | Con resultados | La sesión publicó artefactos (`artifact_publish`) | Una fila por artefacto de esa sesión (`agent_output_<nombre>`) con su título y "v2"; los de otras sesiones no salen. Al pulsarla se abre en el visor de artefactos |
| 8 | Con conectores | La sesión arrancó y su runtime anunció sus MCP | Una fila por servidor (`agent_connector_<nombre>`) con su estado: "Connected" (verde), "Needs sign-in" (ámbar), "Failed" (rojo), "Connecting…", "Off"; un estado desconocido se muestra tal cual |

## Notas
- Los conectores viven en la memoria del hub: tras reiniciarlo, una sesión los vuelve a tener al arrancar otra vez. Solo los anuncia Claude (opencode y agy no tienen `system/init`), así que en sus sesiones la sección se queda en el estado 6.
- En sesiones de un nodo, `session.connectors` se reenvía al nodo al abrir la sesión; el aviso en vivo no cruza todavía.
- Android no tiene panel del agente: no hay pantalla que igualar.
