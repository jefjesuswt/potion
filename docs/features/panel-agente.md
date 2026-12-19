# Feature: Panel del agente (pestañas "Agent", "Terminal", "Changes", "Environment" y "Browser")

## Propósito
Un vistazo de la sesión en un solo sitio, como el panel lateral de Claude Code: qué está haciendo el agente, dónde trabaja, cuánto contexto lleva, su plan, lo que ha cambiado, sus comandos, lo que ha publicado y sus MCP. Es también donde se abre y se revisa el plan (docs/features/plan-review.md).

## Archivos
- `gpui/src/ui/panel/agent.rs`: la pestaña (secciones y filas)
- `gpui/src/ui/panel/mod.rs`: `RightPanelTab::Agent`, primera pestaña (`tab_agent`)
- `gpui/src/ui/chat/header.rs`: botón `open_agent_btn` (icono `panel`)
- `gpui/src/ui/shell_agent_actions.rs`: carga «Outputs» y «Connectors» al abrir la sesión y abre un resultado en el visor
- hub: `session.connectors` (petición y evento, `hub/src/protocol/connectors.ts`), sacado del `system/init` del Agent SDK; ejemplo `protocol/examples/session-connectors.json`
- tests: `gpui/src/ui/panel/agent_test.rs`, `hub/test/connectors.test.ts`
- web: `web/src/panel/` (`AgentPanel.tsx` contenedor y pestañas, `AgentTab.tsx`, `AgentThreads.tsx`, `PlanReader.tsx`, `ChangesTab.tsx`, `TerminalTab.tsx`, `EnvironmentTab.tsx`, `RepoHealthSection.tsx`, `usePanelData.ts`, `useHubLoad.ts`, `diff.ts`), la pestaña Browser en `web/src/browser/`, botón en `web/src/chat/ChatHeader.tsx`; tests `web/src/panel/panel.test.tsx`, `environment.test.tsx`, `web/src/browser/browser.test.tsx`, e2e `web/e2e/panel.spec.ts`, `visual-panel.spec.ts`, `environment.spec.ts`, `visual-environment.spec.ts`, `browser.spec.ts` y `visual-browser.spec.ts`
- Compose (referencia visual): `app/ui/.../panel/` (`PanelContent.kt`, `AgentScreenView.kt`, `EnvironmentView.kt`, `DiffView.kt`)

## Datos de prueba
- Una sesión de Kai en `/home/user/potion`, rama `feat/readme`, 52 000 tokens de contexto, el plan de `protocol/examples/plan-reviews.json`, 2 archivos cambiados (+41 −3) y un comando en marcha.
- Artefactos de `protocol/examples/artifacts.json` (`demo` publicado por la sesión, `landing` por nadie) y los conectores de `protocol/examples/session-connectors.json`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin sesión | Panel abierto sin sesión activa | "Open a session to see what its agent is doing." |
| 2 | Resumen | `open_agent_btn` en la cabecera del chat | Secciones "Now" (estado de la sesión y su último mensaje), "Environment" (carpeta, rama, modelo y modo), "Context" ("26 %"), "Plan", "Changes" ("+41 −3", "2 files"), "Commands" ("1 running") |
| 3 | Sin plan | Sesión sin plan | En "Plan": "No plan yet" |
| 4 | Con plan | La sesión presentó un plan | En "Plan": título, estado y "v2 · 2 comments"; `agent_plan_row` lo abre en el mismo panel |
| 5 | Ir a cambios / tareas (clientes congelados 0054) | `agent_changes_row`, `agent_tasks_row` | Cambia a la pestaña Changes o Terminal; en la web el acceso a comandos es W9 (`agent_commands_row`) |
| 6 | Sin resultados ni conectores | Sesión que no ha publicado nada y aún no ha arrancado | "Outputs": "No outputs yet" (`agent_outputs_empty`); "Connectors": "Listed when the session starts" (`agent_connectors_empty`) |
| 7 | Con resultados | La sesión publicó artefactos (`artifact_publish`) | Una fila por artefacto de esa sesión (`agent_output_<nombre>`) con su título y "v2"; los de otras sesiones no salen. Al pulsarla se abre en el visor de artefactos |
| 8 | Con conectores | La sesión arrancó y su runtime anunció sus MCP | Una fila por servidor (`agent_connector_<nombre>`) con su estado: "Connected" (verde), "Needs sign-in" (ámbar), "Failed" (rojo), "Connecting…", "Off"; un estado desconocido se muestra tal cual |

## Estados en la web (tarjeta 1e37b64d)
Los estados 2–4 y 6–8 de arriba valen también en la web, con los mismos textos y test tags, salvo lo que dice esta tabla. El estado 1 no existe: en la web el panel solo se abre desde un chat. Los clientes congelados (Android/GPUI, 0054) conservan textos y tags anteriores (`Tasks`, `agent_tasks_row`); con el protocolo 0.46 sin alias se quedan sin comandos en segundo plano.

Datos: los de `web/e2e/visual/panel-seed.ts`, sobre un repo git real: sesión de Kai con 52 000 tokens, un plan con dos versiones, archivos modificados y uno nuevo, un artefacto publicado, y seis hilos de tres agentes.

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| W1 | Abrir | `open_agent_btn` («Agent panel») en la cabecera de cualquier chat | Por debajo de 1100 px, hoja inferior `agent_panel_sheet` (85 % del alto, tope de 640 px de ancho) con título «Kai's session». Desde 1100 px, columna derecha `agent_panel` de 400 px con el chat al lado; el botón queda marcado |
| W2 | Cerrar | `kit_sheet_close`, tocar fuera o Escape en la hoja; `agent_panel_close` o el mismo botón de la cabecera en la columna | El panel desaparece y el chat recupera el ancho |
| W3 | Pestañas | `panel_tab_agent`, `panel_tab_terminal`, `panel_tab_changes`, `panel_tab_environment`, `panel_tab_browser` | Icono y texto, como `PanelTab` de Compose y en su orden (Agent, Terminal, Changes, Environment, Browser). Las cinco caben en 360 px sin cortar el texto y cada una mide al menos 44 px de alto. Los estados de Terminal están en `terminal-y-tareas.md` y los de Browser, en `browser.md` |
| W4 | Now | Pestaña Agent | `agent_now`: mascota, «Kai · Ready», el último mensaje en un máximo de 3 líneas y, mientras trabaja, la herramienta en curso en mono. En cola: «Starts when a slot frees up» |
| W5 | Hilos de agentes | El chat lanzó sesiones de agente (`parentSessionId`) | Sección «Agent threads»: una fila `agent_thread_<sesión>` **por agente**, con su hilo más reciente: mascota, título, «Rex · Working» y hora («5 min ago»); la más reciente primero. Tocarla abre ese hilo (`thread_view`). Los hilos que no salen se cuentan en `agent_threads_more` «{n} more», que abre `/agent-sessions`. Sin hilos, la sección no sale |
| W6 | Contexto sin medir | Ningún turno terminado | «Measured when the first turn ends», sin barra |
| W7 | Leer el plan | `agent_plan_row` | `plan_reader`: atrás `plan_back`, título, estado y la última versión en markdown, en la misma pestaña. Solo lectura: comentar, editar y aprobar son de `plan-review.md` |
| W8 | Resumen de cambios | `agent_changes_row` | «2 files» y «+41 −3»; abre la pestaña Changes. Sin cambios: «No uncommitted changes»; sin repo: «Not a git repository» |
| W9 | Comandos | Sección «Commands» | `agent_commands_row` «1 running» o «None running»; abre la pestaña Terminal |
| W10 | Changes | `panel_tab_changes` | «Branch · feat/readme» y «2 files»; una fila `change_row` por archivo: nombre en mono, carpeta debajo, «new» si git aún no lo sigue, +/− en color. Se recarga al abrir el panel y al acabar cada turno |
| W11 | Diff | Tocar un archivo | Se despliega `file_diff` sin la cabecera de git: añadidas en verde, quitadas en rojo, `@@` en azul y scroll horizontal propio. Otro toque lo cierra; solo hay uno abierto. Binario: «No textual changes (binary or mode change).» |
| W12 | Changes vacío o con error | Sin cambios, sin repo, cargando o hub con error | «No uncommitted changes.», «This folder isn't a git repository, so there's nothing to compare.», «Loading changes…», «Couldn't load the changes.» con `changes_retry` «Retry» |
| W13 | Ir a Environment | `agent_env_folder`, `agent_env_branch`, `agent_env_model` en la sección «Environment» de la pestaña Agent | Abre la pestaña Environment |
| W14 | Environment | `panel_tab_environment` | Como `EnvironmentView` de Compose. «Environment»: Folder (nombre y ruta en mono), Branch y Model («Haiku 5.5 · Medium · Manual»); «Repo health» (`salud-del-repo.md`); «Context», la misma de la pestaña Agent; «Kai's memory» con «2 notes» y una tarjeta `memory_note` por nota (título y para qué sirve); «Background sessions» con **todas** las sesiones que lanzó (`env_session_<sesión>`), que abren su hilo |
| W15 | Environment vacío | Sesión sin hilos, persona sin notas, carpeta sin git o chat sin carpeta | «No notes yet. Kai saves what it learns in its MEMORY.md.», «This session hasn't started any others.», Branch «Not a git repository»; sin carpeta, «No environment» y ni Branch ni «Repo health» |
| W16 | Memoria cargando o con error | Al abrir, o el hub falla | «Loading…»; «Couldn't load the notes.» con `memory_retry` «Retry» |

## Notas
- Los conectores viven en la memoria del hub: tras reiniciarlo, una sesión los vuelve a tener al arrancar otra vez. Solo los anuncia Claude (opencode y agy no tienen `system/init`), así que en sus sesiones la sección se queda en el estado 6.
- En sesiones de un nodo, `session.connectors` se reenvía al nodo al abrir la sesión; el aviso en vivo no cruza todavía.
- Compose no tiene esta pestaña tal cual: reparte lo mismo entre «Agent screen» y «Environment», en una hoja inferior en el móvil. La web la usa como referencia de estilo.
