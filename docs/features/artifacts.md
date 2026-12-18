# Feature: Artifacts en la web (galería, visor y mini card en el chat)

> Tarjeta J6 (d6146314) y tarjeta 53d656b6 (artifacts nativos de runtimes).
> Decisiones 0042 (navegador y artefactos), 0054 (una sola web UI) y 0055 (artifacts de runtimes).

## Propósito
Ver desde la web (móvil, tableta y escritorio) las páginas HTML que publicaron los
agentes con `artifact_publish` y los artifacts nativos que generan los runtimes
(Claude Code, opencode y Antigravity): una galería con vista previa, un visor a
pantalla completa que pasa solo a la versión nueva y una mini card en el chat cuando
un runtime crea o actualiza un artifact. Se llega con el botón de la cabecera de la
portada (móvil) o desde la barra lateral (escritorio), como en Compose.

## Archivos
- `web/src/artifacts/ArtifactsScreen.tsx` — galería (ruta `/gallery`), tarjetas con insignia `artifact_source`
- `web/src/artifacts/ArtifactViewer.tsx` — visor (ruta `/gallery/view?project=<dir>&name=<nombre>`); `page` en iframe, `markdown`, `image` y `link` externo
- `web/src/artifacts/artifacts.css`
- `web/src/artifacts/store.ts` — estado: lista, vistas previas, `artifact.changed` y campos `source`/`kind`
- `web/src/chat/ArtifactCard.tsx` (nuevo) y `web/src/chat/Feed.tsx` — mini card del evento `artifact`
- `web/src/chat/toolView.ts` — oculta la fila cruda de los tools de artifact ya convertidos en mini card
- `web/src/artifacts/useArtifactsLive.ts` — recarga en vivo (sin cambios de contrato)
- `web/src/chat/markdown.ts` / `Markdown.tsx` — renderizador reutilizado para artifacts `kind: "markdown"`
- `web/src/home/HomeShortcuts.tsx` — botones de la cabecera de la portada (Artifacts; Routines de la J7 va a su lado)
- `web/src/shell/Sidebar.tsx` (`nav_artifacts`) y `web/src/shell/App.tsx` (rutas)
- Hub: `hub/src/artifacts/artifact-store.ts` — manifiesto con `source`, `kind`, `sourceId`, `sourceUrl` y `sourceVersion` por versión
- Hub: `hub/src/artifacts/artifact-ingest.ts` (nuevo) — `ArtifactIngestor` común: identidad/nombre estable, dedupe, copia versionada, `artifact.changed` y evento de sesión `artifact`
- Hub: `hub/src/artifacts/runtime-artifacts.ts` (nuevo) — interfaz común de captura por runtime
- Hub: `hub/src/runtime/artifacts/` (nuevo): `claude-artifact.ts`, `opencode-artifact.ts`, `agy-artifact.ts`
- Hub: `hub/src/runtime/claude/sdk-event-mapper.ts` / `claude-runtime.ts` — pareja `tool_use`/`tool_result` de `Artifact` → `link`
- Hub: `hub/src/runtime/opencode/opencode-runtime.ts` / `opencode-permissions.ts` — `experimental.artifacts` en `OPENCODE_CONFIG_CONTENT`
- Hub: `hub/src/runtime/opencode/opencode-event-mapper.ts` — conserva id/título/entry/url de `artifact_create`/`artifact_update`
- Hub: `hub/src/runtime/agy/agy-runtime.ts` / `agy-event-mapper.ts` — dispara el colector al cerrar turno con `conversation_id`
- Hub: `hub/src/artifacts/artifact-links.ts` — CSP y enlaces firmados para `page`/`markdown`/`image` (mismo sandbox; sin `allow-same-origin`)
- Hub: `hub/src/protocol/browser.ts` (campos de `Artifact`), `hub/src/protocol/session-event.ts` (evento `artifact`), `hub/src/sessions/runtime-event-bridge.ts`
- La ruta es `/gallery` porque `/artifacts/…` es del hub (enlaces firmados, `static-web.ts` RESERVED)
- Referencia Compose: `app/ui/.../artifacts/{ArtifactsScreen,ArtifactViewer,ArtifactWebView}.kt`, botón en `sessions/MobileHome.kt`
- Tests: `web/src/artifacts/artifacts.test.ts`, `web/e2e/visual-j6.spec.ts`, `web/e2e/artifacts-runtime.spec.ts` (nuevo), `web/e2e/visual/artifacts-runtime-seed.ts` (nuevo), `hub/test/artifacts.test.ts`, `hub/test/runtime-artifacts.test.ts` (nuevo), `hub/test/agy.test.ts` (colector de brain)

## Mensajes del hub
- `artifacts.list {projectDir}` → `Artifact[]`, uno por cada `projectDir` de tus sesiones (como Compose). `Artifact` añade `source ("publish"|"claude"|"opencode"|"antigravity")`, `kind ("page"|"markdown"|"image"|"link")`, `sourceId?`, `sourceUrl?`; `ArtifactVersion` añade `sourceVersion?`. Manifiestos viejos sin campos = `publish`/`page`.
- `artifact.thumbnail {projectDir, name}` → `{version, data}` (PNG en base64) o `null` (sin Chromium, o `markdown`/`link`; para `image` la web pinta la propia imagen enlazada).
- `artifact.link {projectDir, name}` → `{path}` firmado de la última versión; el visor lo carga en un `<iframe sandbox>` para `page`, lo pide como texto para `markdown` o lo usa en `<img>`/browser para `image`.
- Evento `artifact.changed` (un `Artifact`): sube la tarjeta arriba, renueva su vista previa y, si está abierta, el visor carga la versión nueva. También se emite cuando `ArtifactIngestor` copia un artifact de runtime.
- Evento de sesión `artifact` (persistido en el log): `{kind:"artifact", action:"published"|"updated", artifact:{projectDir,name,title,latest,source,kind}, toolUseId?}` o `{kind:"artifact", error, source?, toolUseId?}`. Se pinta como mini card en el chat y sobrevive al replay.
- (No hay mensajes nuevos para el usuario: la captura ocurre en el hub; `artifacts.list`/`artifact.*` siguen igual para los clientes.)

## Datos de prueba
`web/e2e/visual-j6.spec.ts` sobre el hub de `compose-hub.ts` (Ada, Kai, Vera, Rex):
un proyecto temporal con una sesión de Kai y dos artefactos escritos en disco con su
vista previa ya hecha (`thumbs/vN.png`), los mismos de `docs/evidence/browser/android-3-galeria.png`:
- «Hola» (`hola`, v4, hace 31 min) y «Demo» (`demo`, v2, hace 2 h), con vista previa.
- El hub arranca sin Chromium: lo que se publica en vivo (v5 de «Hola») no tiene vista previa → «No preview yet» al recargar.

Datos nuevos de runtime en `web/e2e/visual/artifacts-runtime-seed.ts` (y en los fixtures
de `hub/test/runtime-artifacts.test.ts`):
- En el mismo proyecto temporal, conviviendo con `hola` y `demo`:
  - `charts` (origen opencode `oc-art-demo01`), título «Charts», `kind: page`, v2 (v1 y v2, la v2 actualizada), con vista previa PNG.
  - `task` («Task», `kind: markdown`, v2), `implementation-plan` («Implementation plan», `kind: markdown`, v1) y `walkthrough` («Walkthrough», `kind: markdown`, v1), origen `antigravity`, entry `index.md`, sin vista previa.
  - `dashboard-ui` («Dashboard UI», `kind: image`, origen `antigravity`, PNG pequeño) con su propia imagen como vista previa.
  - `claude-release-notes` («Release notes», `kind: link`, origen `claude`, `sourceUrl: https://claude.ai/artifact/abc123`), sin vista previa.
- Sesión semilla con eventos `artifact` persistidos: `Published`/`Updated` para `charts` (v1→v2), `Published` para `task`/`implementation-plan`/`walkthrough` y `claude-release-notes`; y otro caso con `error` de captura para `artifact_capture_error`.
- Fixtures de captura en el hub: stream del SDK con `tool_use` `Artifact` (`publish` y una actualización con `url`) + `tool_result` con URL de claude.ai; JSONL de opencode con `artifact_create`/`artifact_update` (mapa `files`, `entry`, salida con `id`/`url`); brain temporal de Antigravity `~/.gemini/antigravity/brain/conv-agy-1/` con `task.md` + `.metadata.json` (`version` 1→2), `implementation_plan.md`, `walkthrough.md`, `dashboard-ui.png`, un `.resolved` y `.system_generated/` que se deben ignorar, y una carpeta de conversación inexistente.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Botón en la portada | Abrir `/` en el móvil | En la cabecera, entre la lupa y «+»: `home_artifacts` (icono de documento, círculo de 44 px, label «Artifacts»). Mientras se busca no se pinta (como Compose) |
| 2 | Barra lateral | Ventana ≥ 840 px | `nav_artifacts` «Artifacts» (icono de documento) entre «Sessions» y «Settings»; elegido en `/gallery` y en el visor |
| 3 | Cargando | Abrir `/gallery` | `screen_header` «Artifacts» con `screen_back` (solo móvil, vuelve a la portada), «Pages and files your agents made» y `artifacts_loading` «Loading artifacts…» |
| 4 | Galería | Hay artefactos | `artifacts_grid`: una tarjeta `artifact_card:<carpeta>/<nombre>` por artefacto, la versión más nueva primero. Vista previa de 160 px (imagen recortada), título y «vN · <carpeta> · 31 min ago». Una columna en el móvil; varias desde 560 px. Los de runtime llevan además insignia `artifact_source` con su fuente (`opencode`, `Antigravity`, `Claude Code`); los de `artifact_publish` se quedan igual |
| 5 | Sin vista previa | El hub aún no la tiene, no tiene Chromium, o el artifact es `markdown`/`link` | En el hueco de la imagen, «No preview yet» en `muted` (en `image` se pinta la propia imagen) |
| 6 | Vacío | Ningún artefacto | `artifacts_empty` «No artifacts yet» y «Pages and files your agents make show up here.» |
| 7 | Error | Falla la lista | `artifacts_error` «Could not load artifacts. <motivo>» |
| 8 | Visor (página) | Tocar una tarjeta `page` (publicada o de opencode) | `artifact_viewer`: cabecera «<título> · vN» con `screen_back` (vuelve a `/gallery`) y la página en `artifact_screen` (`<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">`, sin `allow-same-origin`) a todo el ancho y alto. Mientras pide el enlace: `artifact_opening` «Opening…» |
| 9 | Versión nueva | El agente publica otra versión con el visor o la galería abiertos | La cabecera pasa a «· vN+1» y el iframe carga la nueva; en la galería la tarjeta sube y cambia «vN»; su vista previa pasa a la nueva cuando el hub la tiene (hasta entonces se queda la anterior, como Compose) |
| 10 | Visor sin artefacto | Enlace a uno que no existe o error del enlace | «Artifact not found.» o el motivo, en `artifact_opening` |
| 11 | Open in browser | Visor de un artefacto local (`page`/`markdown`/`image`) cuyo proyecto tiene una sesión tuya | `artifact_open_in_browser` en la cabecera: lo abre en el navegador compartido (`browser.md`, W9). En `link` externo no sale |
| 12 | Mini card en el chat (creado) | Una sesión de opencode/Claude/Antigravity crea un artifact | `chat_artifact_card_<nombre>` con icono de documento, título «Published an artifact» y detalle «<título> · <fuente>» (`Charts · opencode`, `Task · Antigravity`, `Release notes · Claude Code`); al tocarla abre el visor. No se pinta la fila `tool_call` cruda del tool de artifact exitoso |
| 13 | Mini card en el chat (actualizado) | El runtime actualiza el mismo artifact | `chat_artifact_card_<nombre>` «Updated an artifact» y detalle «<título> · vN · <fuente>»; el visor abierto pasa a la vN nueva; el replay del chat enseña las mismas cards (sin duplicar la versión anterior) |
| 14 | Galería de runtime | Hay artifacts capturados de los tres orígenes | Las tarjetas de runtime conviven con las publicadas, ordenadas por versión más nueva; insignia `artifact_source` visible en la tarjeta y en la cabecera del visor; subtítulo «vN · <carpeta> · <hace…>» |
| 15 | Artifact de opencode | Sesión opencode 2.x con `artifact_create` y luego `artifact_update` del mismo id | `charts` v1 aparece en `artifact_card:<carpeta>/charts` con insignia `opencode` y vista previa de página; la actualización crea v2, sube la tarjeta, emite mini card «Updated an artifact» y el visor la recarga. En opencode 1.x o si la feature no está, no aparece artifact de runtime ni error |
| 16 | Documentos de Antigravity | Al cerrar un turno de agy hay `task.md`/`implementation_plan.md`/`walkthrough.md` con `.metadata.json` en el brain de la conversación | Una card por `.md` con insignia `Antigravity`, sin vista previa («No preview yet»), títulos «Task», «Implementation plan» y «Walkthrough»; mini cards en el chat; al tocar, `artifact_viewer` con cabecera «<título> · vN» y `artifact_markdown` con títulos, listas, código y enlaces renderizados (sin `#`/`**` crudos, sin HTML crudo). Subir `version`/`updatedAt` con contenido nuevo crea vN+1; el mismo contenido no crea versión |
| 17 | Capturas de Antigravity | Hay `.png`/`.webp` sueltas en el brain de la conversación | Cards con insignia `Antigravity`, vista previa la propia imagen y `artifact_viewer` con `artifact_image` (`<img>`); no se listan `.resolved`, `.system_generated/`, `.metadata.json` ni `browser_recordings/` |
| 18 | Artifact externo de Claude Code | Sesión de Claude con `tool_use` `Artifact` (publish) y `tool_result` con URL | Card con insignia «Claude Code», sin vista previa; mini card en el chat «Published an artifact» / «Updated an artifact»; visor `artifact_external` con «This artifact lives on Claude.» y `artifact_open_external` «Open in Claude» que abre `sourceUrl` en pestaña nueva; sin `artifact_open_in_browser`. Si el tool no está o falla, no se crea nada |
| 19 | Error de captura | El artifact nativo no se puede leer/copiar (falta el archivo, >20 MB, proveedor no local sin URL) | Aviso `artifact_capture_error` «Couldn't save the artifact. <motivo>» en el chat; la sesión sigue; la galería no cambia; nada de JSON crudo |
| 20 | Deduplicación y silencio | Se vuelve a escanear el mismo brain o se reciben `artifact_read`/`artifact_delete`/`artifact_create` fallido | No se crean versiones ni cards nuevas para lo mismo; las tools de lectura/borrado no generan mini card; borrar en el runtime no borra la copia de Potion; los tool calls fallidos siguen como error normal |
| 21 | Outputs en el panel del agente | Sesión dueña de un artifact de runtime | En la pestaña Agent, fila `agent_output_<nombre>` con su título y «vN»; al tocarla abre el visor. Los artifacts de otras sesiones no salen |

## Test tags (nuevos y conservados)
- Galería/visor: `artifacts_grid`, `artifact_card:<carpeta>/<nombre>`, `artifact_source`, `artifact_viewer`, `artifact_screen`, `artifact_markdown`, `artifact_image`, `artifact_external`, `artifact_open_external`, `artifact_opening`, `artifact_open_in_browser`, `artifacts_empty`, `artifacts_loading`, `artifacts_error`.
- Chat: `chat_artifact_card_<nombre>`, `artifact_capture_error`; las mini cards de Potion siguen con `tool_card`.
- Panel: `agent_output_<nombre>`, `agent_outputs_empty`.

## Textos (en inglés)
| en | Dónde |
|---|---|
| Artifacts · Pages and files your agents made | cabecera/lead de `/gallery` (`ArtifactsScreen`) |
| No artifacts yet · Pages and files your agents make show up here. | vacío (`artifacts_empty`) |
| opencode · Antigravity · Claude Code | insignia `artifact_source` (tarjeta y cabecera del visor) |
| Published an artifact · Updated an artifact | título de `chat_artifact_card_<nombre>` |
| {title} · {source} · {title} · v{version} · {source} | detalle de la mini card (publicado / actualizado) |
| Couldn't save the artifact. {reason} | aviso `artifact_capture_error` en el chat |
| This artifact lives on Claude. | cuerpo de `artifact_external` |
| Open in Claude | botón `artifact_open_external` |
| No preview yet · Opening… · Artifact not found. · Open in browser | textos existentes (visor y tarjetas) |

Evidencia: parejas `artifacts-*` en `docs/visual/comparacion.md` (web en `docs/visual/web/`;
Compose solo tiene `compose/artifacts-light-phone.png`, copia de `docs/evidence/browser/android-3-galeria.png`)
y capturas extra (visor, v5 en vivo, sin vista previa, escritorio, vacío) en
`.potion/runs/d6146314-16fb-49e9-a080-16ddbae0fb4c/`. Las capturas de los estados de
runtime (galería con insignias, mini cards, visor Markdown/imagen/externo, error de
captura) se dejan en `.potion/runs/<tarjeta-de-implementación>/`; las notas de la
investigación de esta tarjeta en `.potion/runs/53d656b6-b85a-40ae-87fd-64f91cb95727/`.

## Fuera de alcance
- Botón Routines y su pantalla: J7.
- El visor del hub con fotogramas (`artifact.view`): la web tiene iframe, no lo necesita.
- Ver versiones viejas de un artifact.
- Reproducir las grabaciones de navegador de Antigravity (secuencia de frames `.jpg` + `metadata.json` con highlights).
- Descargar páginas privadas de claude.ai, sus comentarios o su base de datos (`ArtifactComments`/`ArtifactData`/`ArtifactCheck`): de Claude Code solo se registra el enlace publicado.
- Borrar/marcar obsoletos en Potion cuando el runtime borra su artifact; la copia de Potion se conserva.
- Proveedores remotos/plugins de opencode más allá del proveedor `local` (se registran como `link` si traen URL http(s)).
- Artifacts de conversaciones que nunca pasaron por una sesión de Potion, y reenvío de artifacts por nodos.
