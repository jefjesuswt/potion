# Feature: Artifacts en la web (galería, visor y mini card en el chat)

> Task J6 (d6146314) y task 53d656b6 (artifacts nativos de runtimes).
> Decisiones 0042 (navegador y artefactos), 0054 (una sola web UI) y 0056 (artifacts de runtimes).

## Propósito
Ver desde la web (móvil, tableta y escritorio) las páginas HTML que publicaron los
agentes con `artifact_publish` y los artifacts nativos que generan los runtimes
(Claude Code, opencode y Antigravity): una galería con vista previa, un visor a
pantalla completa que pasa solo a la versión nueva y una mini card en el chat cuando
un runtime crea o actualiza un artifact. Se llega con el botón de la cabecera de la
portada (móvil) o desde la barra lateral (escritorio), como en Compose.

## Archivos
- `web/src/artifacts/ArtifactsScreen.tsx` — galería (ruta `/gallery`), tasks con insignia `artifact_source` y subtítulo opcional
- `web/src/artifacts/ArtifactViewer.tsx` — visor (ruta `/gallery/view?project=<dir>&name=<nombre>&node=<nodeId?>`, `node` solo si el artifact es de un nodo); `page` en iframe, `markdown`, `image`, `video` y `link` externo
- `web/src/artifacts/artifacts.css`
- `web/src/artifacts/store.ts` — estado: lista, vistas previas, `artifact.changed` y campos `source`/`kind`/`subtitle`
- `web/src/chat/ArtifactCard.tsx` (nuevo) y `web/src/chat/Feed.tsx` — mini card del evento `artifact`
- `web/src/chat/toolView.ts` — oculta la fila cruda de los tools de artifact ya convertidos en mini card
- `web/src/chat/markdown.ts` / `Markdown.tsx` — renderizador reutilizado para artifacts `kind: "markdown"`, con imágenes `![alt](ruta)` resueltas contra el enlace firmado
- `web/src/home/HomeShortcuts.tsx` — botones de la cabecera de la portada (Artifacts; Routines de la J7 va a su lado)
- `web/src/shell/Sidebar.tsx` (`nav_artifacts`) y `web/src/shell/App.tsx` (rutas)
- Hub: `hub/src/artifacts/artifact-store.ts` — manifiesto con `nodeId`, `nodeEpoch`, `source`, `kind`, `subtitle`, `sourceId`, `sourceUrl`; `sourceVersion`/`contentHash`/`nodeVersion`/`nodeEpoch` por versión; raíz física por `(nodeId, projectDir)` (proyecto local o caché de node-artifacts)
- Hub: `hub/src/artifacts/artifact-ingest.ts` (nuevo) — `ArtifactIngestor` común: nombres legibles/estables, dedupe solo contra la última versión, copia versionada, `artifact.changed` y evento de sesión `artifact`
- Hub: `hub/src/artifacts/runtime-artifacts.ts` (nuevo) — interfaz común de captura por runtime
- Hub: `hub/src/runtime/artifacts/` (nuevo): `claude-artifact.ts`, `opencode-artifact.ts`, `agy-artifact.ts` (colector único de brain + grabaciones), `agy-recording.ts` (frames → video con ffmpeg inyectable); `hub/src/runtime/agy/agy-runtime.ts` / `agy-event-mapper.ts` solo disparan el colector con `conversation_id` (raíz de artifacts/brain resuelta por configuración/candidatas y confirmada con el CLI real)
- Hub: `hub/src/runtime/claude/sdk-event-mapper.ts` / `claude-runtime.ts` — pareja `tool_use`/`tool_result` de `Artifact`, copia local de `file_path`/`files`/`root` y fallback a `link`
- Hub: `hub/src/runtime/opencode/opencode-runtime.ts` / `opencode-permissions.ts` — `experimental.artifacts` en `OPENCODE_CONFIG_CONTENT`
- Hub: `hub/src/runtime/opencode/opencode-event-mapper.ts` — conserva id/título/entry/url de `artifact_create`/`artifact_update`
- Hub: `hub/src/nodes/node-artifacts.ts` (nuevo), `hub/src/nodes/node-link.ts`, `hub/src/nodes/node-channel.ts`, `hub/src/protocol/node-channel.ts` — `artifact.pushed` (solo metadatos + `nodeEpoch`), decisión en la oferta (ack `already` si ya aplicado), frames `artifact.chunk` de ≤ 1 MiB byte en base64 con ack por chunk, staging persistente con `nextIndex`, ack final, cola de transferencia separada de los frames interactivos y orden por `(nodeId, nodeEpoch, projectDir, name, nodeVersion)`; ingesta replicada
- Hub: `hub/src/artifacts/artifact-links.ts` — CSP y enlaces firmados para `page`/`markdown`/`image`/`video` (mismo sandbox; sin `allow-same-origin`)
- Hub: `hub/src/protocol/browser.ts` (campos de `Artifact`), `hub/src/protocol/session-event.ts` (evento `artifact`), `hub/src/sessions/runtime-event-bridge.ts`
- La ruta es `/gallery` porque `/artifacts/…` es del hub (enlaces firmados, `static-web.ts` RESERVED)
- Referencia Compose: `app/ui/.../artifacts/{ArtifactsScreen,ArtifactViewer,ArtifactWebView}.kt`, botón en `sessions/MobileHome.kt`
- Tests: `web/src/artifacts/artifacts.test.ts`, `web/e2e/visual-j6.spec.ts`, `web/e2e/artifacts-runtime.spec.ts` (nuevo), `web/e2e/visual/artifacts-runtime-seed.ts` (nuevo), `hub/test/artifacts.test.ts`, `hub/test/runtime-artifacts.test.ts` (nuevo), `hub/test/agy.test.ts` (colector de brain/grabación), `hub/test/nodes.test.ts` o `node-artifacts.test.ts` (push al principal)

## Mensajes del hub
- `artifacts.list {projectDir, nodeId?}` → `Artifact[]` de ese proyecto (del principal o del nodo). `Artifact` añade `nodeId?`, `nodeEpoch?`, `source ("publish"|"claude"|"opencode"|"antigravity")`, `kind ("page"|"markdown"|"image"|"video"|"link")`, `subtitle?`, `sourceId?`, `sourceUrl?`; `ArtifactVersion` añade `sourceVersion?`, `contentHash?`, `nodeVersion?` y `nodeEpoch?`. Manifiestos viejos sin campos = `publish`/`page`. La identidad es `(nodeId, projectDir, name)`.
- `artifact.thumbnail {projectDir, name, nodeId?}` → `{version, data}` (PNG en base64) o `null` (sin Chromium, o `markdown`/`video`/`link`; para `image` la web pinta la propia imagen enlazada).
- `artifact.link {projectDir, name, nodeId?}` → `{path}` firmado de la última versión; el visor lo carga en un `<iframe sandbox>` para `page`, lo pide como texto para `markdown`, y lo usa en `<img>`/`<video>`/browser para `image`/`video`. `artifact.open`/`artifact.view` aceptan `nodeId?` para artifacts locales copiados.
- Evento `artifact.changed` (un `Artifact`): sube la task arriba, renueva su vista previa y, si está abierta, el visor carga la versión nueva. También se emite cuando `ArtifactIngestor` copia un artifact de runtime (local o replicado desde un nodo).
- Evento de sesión `artifact` (persistido en el log del **principal**): `{kind:"artifact", action:"published"|"updated", artifact:{nodeId?, projectDir,name,title,subtitle?,latest,source,kind}, toolUseId?}` o `{kind:"artifact", error, source?, toolUseId?}`. Se pinta como mini card en el chat y sobrevive al replay; en un nodo no se emite ni persiste (lo emite el principal al ingerir el push).
- Canal `/node` (interno, no cliente): offer `artifact.pushed` pequeño (solo metadatos: `transferId`, `nodeId`, `nodeEpoch`, lista `files` con ruta/tamaño/sha256 + `nodeVersion`, sin bytes). El principal decide en la oferta: si es la época actual y `nodeVersion ≤ maxNodeVersion` aplicado, responde `artifact.ack {transferId, already:true}` **sin pedir chunks** y el nodo limpia el pendiente (un ack perdido no deja el nodo en bucle); si no, responde `artifact.accept {transferId, nextIndex}`. Los bytes viajan en frames `artifact.chunk` (≤ 1 MiB de bytes en base64, muy por debajo del tope de 16 MB de frame de Bun) con `artifact.chunk.ack` por chunk y ventana pequeña; el staging es persistente por `(nodeId, transferId)` guardando el último índice ack, así un corte reanuda desde `nextIndex` y no se reenvían chunks ya ack. Si falta/caduca el staging o falla el sha256, el principal responde `nextIndex: 0` y el nodo reinicia desde el chunk 0. La cola de chunks es independiente de `node.bus`/`node.result`: los eventos de sesión y permisos se envían primero y se cuelan entre chunks; no se sube `maxPayloadLength`. Una `nodeEpoch` nueva (nodo reinstalado/estado borrado) empieza en `maxNodeVersion=0` para no ignorar los pushes nuevos. El principal valida sesión del nodo, tamaños/sha256/topes (20 MB, 50 MB video), ingiere atómico en `~/.potion/node-artifacts/<nodeId>/<hash projectDir>/`, borra staging, responde ack final (`artifact.ack`) y solo entonces emite `artifact.changed` + `artifact`; reintento de v2 tras v3 recibe ack `already` y v3 entra; A→B→A en el nodo es v3 y entra; el visor y la galería funcionan con el nodo apagado tras sincronizar.
- Los mensajes de cliente ya existentes siguen igual; los de artifacts aceptan `nodeId?` para distinguir el mismo `projectDir` en el principal y en un nodo (o dos nodos).

## Datos de prueba
`web/e2e/visual-j6.spec.ts` sobre el hub de `compose-hub.ts` (Ada, Kai, Vera, Rex):
un proyecto temporal con una sesión de Kai y dos artefactos escritos en disco con su
vista previa ya hecha (`thumbs/vN.png`), los mismos de `docs/evidence/browser/android-3-galeria.png`:
- «Hola» (`hola`, v4, hace 31 min) y «Demo» (`demo`, v2, hace 2 h), con vista previa.
- El hub arranca sin Chromium: lo que se publica en vivo (v5 de «Hola») no tiene vista previa → «No preview yet» al recargar.

Datos nuevos de runtime en `web/e2e/visual/artifacts-runtime-seed.ts` (y en los fixtures
de `hub/test/runtime-artifacts.test.ts` y `hub/test/node-artifacts.test.ts`):
- En el mismo proyecto temporal, conviviendo con `hola` y `demo`:
  - `charts` (origen opencode `oc-art-demo01`), título «Charts», `kind: page`, v2 (v1 y v2 actualizada), con vista previa PNG.
  - `task` título «Task: Fix release notes», subtítulo «Markdown checklist for the release»; `implementation-plan` título «Implementation plan: Release flow», subtítulo «Steps to ship the release»; `walkthrough` título «Walkthrough: Release verification», subtítulo «Checks done before release»; los tres origen `antigravity`, `kind: markdown`, entry `index.md`. El `walkthrough.md` enlaza `![](/home/laptop/.gemini/antigravity/brain/conv-agy-1/screenshot.png)`; el seed copia esa imagen a `assets/screenshot.png` y reescribe el enlace.
  - `dashboard-ui` («Dashboard UI», `kind: image`, origen `antigravity`, PNG pequeño) con su propia imagen como vista previa.
  - `browser-recording-conv-agy` título «Browser recording · conv-agy» (regla `browser-recording-<conv8>`, con `conv-agy` los 8 primeros caracteres de `conv-agy-1`, `sourceId` = `<conversation-id>/browser-recordings`), `kind: video`, origen `antigravity`, entry `recording.webm`, sin vista previa (grabación de 3 frames jpg + `metadata.json` con highlights codificada con ffmpeg; test inyecta encoder falso para no depender del binario).
  - `release-notes` («Release notes», `kind: page`, origen `claude`, v2, entry `report.html` + `app.js`, `sourceUrl: https://claude.ai/artifact/abc123`), copiado de un `Artifact` publish local; la v2 actualiza solo `app.js` y conserva `report.html`.
  - `external-notes` («External notes», `kind: link`, origen `opencode` con proveedor no local, `sourceUrl: https://example.invalid/artifacts/external-notes`), sin archivos ni vista previa; la insignia y la mini card dicen `opencode`.
- Sesión semilla con eventos `artifact` persistidos: `Published`/`Updated` para `charts` (v1→v2), `Published` para `task`/`implementation-plan`/`walkthrough`/`dashboard-ui`/`browser-recording-conv-agy` y `release-notes`, y otro caso con `error` de captura para `artifact_capture_error`; una actualización A→B→A en fixture de hub comprueba v3.
- Fixtures de captura en el hub:
  - Claude: stream del SDK con `tool_use` `Artifact` (`publish`, `file_path: "report.html"`, `files: {"app.js": "app.js"}`) + `tool_result` URL claude.ai; actualización con `url` + `files` parcial; actualización mixta local + `{artifact, path}`; actualización solo `{artifact, path}` sobre un artifact local (mantiene la copia y no crea versión); primer publish sin archivos locales copiables que cae a `link`.
  - opencode: JSONL con `artifact_create`/`artifact_update` (mapa `files` UTF-8, `entry`, salida con `id`/`url`) para proveedor `local` (solo page/markdown) y otro proveedor con URL http(s); `artifact_read`/`artifact_delete` no generan artifact; opencode 1.x sin captura.
  - Antigravity: raíz temporal inyectada (`agyArtifactsRoots`) con `brain/conv-agy-1/task.md` + `.metadata.json` (`version` 1→2), `implementation_plan.md`, `walkthrough.md` con imagen absoluta dentro de la raíz y otra fuera, `dashboard-ui.png`, `browser_recordings/conv-agy-1/` con 3 `.jpg` y `metadata.json`; `*.resolved`, `.system_generated/` y una conversación inexistente que se ignoran. Test de que no se escribe nada en la raíz.
  - Nodo: `artifact.pushed` (metadatos sin bytes, con `nodeEpoch`) + `artifact.chunk`/`artifact.chunk.ack` desde un nodo (`nodeId: "node-laptop"`) con sesión de ese nodo y el mismo `projectDir`/carpeta que un proyecto local para probar la no colisión; chunk máximo ≤ 1 MiB de bytes y frames < 16 MB (config de prueba con chunk diminuto para trocear un archivo simulado > tope; ningún frame supera el límite); mientras dura la transferencia, eventos de sesión/permisos del nodo llegan y se procesan entre chunks (la cola de transferencia no bloquea `node.bus`); corte a mitad conserva staging y al reconectar la oferta recibe `nextIndex = último ack + 1` y no reenvía chunks ya ack; staging perdido/limpieza responde `nextIndex: 0` y reinicia desde 0; **ack perdido tras ingerir: al reconectar el reintento de la oferta recibe `artifact.ack {already:true}` sin subir chunks y la v3 entra**; push v2→v3 + reintento v2 después de v3 (ack already, no crea v4); A→B→A en nodo entra como v3; época nueva (`nodeEpoch` distinto) con `nodeVersion: 1` no se ignora; ack final limpia pendiente; el principal persiste un solo evento `artifact` y el visor/enlace funciona con el nodo desconectado; la sesión de otro nodo se rechaza.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Botón en la portada | Abrir `/` en el móvil | En la cabecera, entre la lupa y «+»: `home_artifacts` (icono de documento, círculo de 44 px, label «Artifacts»). Mientras se busca no se pinta (como Compose) |
| 2 | Barra lateral | Ventana ≥ 840 px | `nav_artifacts` «Artifacts» (icono de documento) entre «Sessions» y «Settings»; elegido en `/gallery` y en el visor |
| 3 | Cargando | Abrir `/gallery` | `screen_header` «Artifacts» con `screen_back` (solo móvil, vuelve a la portada), «Pages and files your agents made» y `artifacts_loading` «Loading artifacts…» |
| 4 | Galería | Hay artefactos | `artifacts_grid`: una task `artifact_card:<carpeta>/<nombre>` por artefacto local (y `artifact_card:<nodeId>/<carpeta>/<nombre>` si es de un nodo), la versión más nueva primero. Vista previa de 160 px (imagen recortada), título, subtítulo `artifact_subtitle` si el artifact tiene `subtitle`, y «vN · <carpeta> · 31 min ago». Una columna en el móvil; varias desde 560 px. Los de runtime llevan además insignia `artifact_source` con su fuente (`opencode`, `Antigravity`, `Claude Code`); los de `artifact_publish` se quedan igual |
| 5 | Sin vista previa | El hub aún no la tiene, no tiene Chromium, o el artifact es `markdown`/`video`/`link` | En el hueco de la imagen, «No preview yet» en `muted` (en `image` se pinta la propia imagen) |
| 6 | Vacío | Ningún artefacto | `artifacts_empty` «No artifacts yet» y «Pages and files your agents make show up here.» |
| 7 | Error | Falla la lista | `artifacts_error` «Could not load artifacts. <motivo>» |
| 8 | Visor (página) | Tocar una task `page` (publicada, de opencode o de Claude con archivos locales) | `artifact_viewer`: cabecera «<título> · vN» con `screen_back` (vuelve a `/gallery`) y la página en `artifact_screen` (`<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">`, sin `allow-same-origin`) a todo el ancho y alto. Mientras pide el enlace: `artifact_opening` «Opening…» |
| 9 | Versión nueva | El agente publica otra versión con el visor o la galería abiertos | La cabecera pasa a «· vN+1» y el iframe carga la nueva; en la galería la task sube y cambia «vN»; su vista previa pasa a la nueva cuando el hub la tiene (hasta entonces se queda la anterior, como Compose) |
| 10 | Visor sin artefacto | Enlace a uno que no existe o error del enlace | «Artifact not found.» o el motivo, en `artifact_opening` |
| 11 | Open in browser | Visor de un artefacto local (`page`/`markdown`/`image`/`video`) cuyo proyecto tiene una sesión tuya | `artifact_open_in_browser` en la cabecera: lo abre en el navegador compartido (`browser.md`, W9). En `link` externo no sale |
| 12 | Mini card en el chat (creado) | Una sesión de opencode/Claude/Antigravity crea un artifact | `chat_artifact_card_<nombre>` con icono de documento, título «Published an artifact» y detalle «<título> · <fuente>» (`Charts · opencode`, `Task: Fix release notes · Antigravity`, `Release notes · Claude Code`); al tocarla abre el visor. No se pinta la fila `tool_call` cruda del tool de artifact exitoso |
| 13 | Mini card en el chat (actualizado) | El runtime actualiza el mismo artifact (contenido distinto o, en `link`, un evento nuevo del runtime) | `chat_artifact_card_<nombre>` «Updated an artifact» y detalle «<título> · vN · <fuente>»; el visor abierto pasa a la vN nueva; el replay del chat enseña las mismas cards. Republicar el mismo enlace en Claude crea v2; un contenido A→B→A crea v3; el contenido idéntico no crea versión ni card |
| 14 | Galería de runtime | Hay artifacts capturados de los tres orígenes | Las tasks de runtime conviven con las publicadas, ordenadas por versión más nueva; insignia `artifact_source` visible en la task y en la cabecera del visor; subtítulo si existe; subtítulo de task «vN · <carpeta> · <hace…>»; varias conversaciones con Task/Implementation plan muestran títulos/subtítulos distintos |
| 15 | Artifact de opencode | Sesión opencode 2.x con `artifact_create` y luego `artifact_update` del mismo id | `charts` v1 aparece en `artifact_card:<carpeta>/charts` con insignia `opencode` y vista previa de página; la actualización crea v2, sube la task, emite mini card «Updated an artifact» y el visor la recarga. Con proveedor no local con URL http(s) se registra `link` genérico (estado 20). En opencode 1.x o si la feature no está, no aparece artifact de runtime ni error |
| 16 | Documentos de Antigravity | Al cerrar un turno de agy hay `task.md`/`implementation_plan.md`/`walkthrough.md` con `.metadata.json` en la raíz del brain de la conversación | Una card por `.md` con insignia `Antigravity`, sin vista previa («No preview yet»), título del primer encabezado (`Task: Fix release notes`, `Implementation plan: Release flow`, `Walkthrough: Release verification`), subtítulo del `metadata.summary`, mini cards en el chat; al tocar, `artifact_viewer` con cabecera «<título> · vN» y `artifact_markdown` con títulos, listas, código y enlaces renderizados (sin `#`/`**` crudos, sin HTML crudo). Los assets enlazados desde el Markdown se copian a `assets/`, el enlace se reescribe y la imagen se ve (`artifact_markdown_image`) aunque el enlace original apuntara a la ruta absoluta del brain; una imagen fuera de la raíz no se copia. `version`/`updatedAt` o contenido nuevo crea vN+1; el mismo contenido no crea versión |
| 17 | Capturas de Antigravity | Hay `.png`/`.webp`/`.jpg` sueltas en la raíz del brain de la conversación | Cards con insignia `Antigravity`, subtítulo con conversación si hace falta, vista previa la propia imagen y `artifact_viewer` con `artifact_image` (`<img>`); no se listan `.resolved`, `.system_generated/`, `.metadata.json` ni frames de grabaciones |
| 18 | Grabación de navegador | La conversación tiene `browser_recordings/<id>/` con frames `.jpg` y `metadata.json` con highlights | Card `artifact_card:<carpeta>/browser-recording-<conv8>` (p. ej. `artifact_card:demo-app/browser-recording-conv-agy`, nombre determinista `browser-recording-<conv8>`), insignia `Antigravity`, sin vista previa («No preview yet»), título «Browser recording · <conv8>»; mini card en el chat; visor `artifact_viewer` con `artifact_video` (`<video controls>` sobre `recording.webm` firmado) que reproduce la grabación. Si ffmpeg falla/no está o supera 50 MB: `artifact_capture_error` y no se pinta card rota |
| 19 | Artifact local de Claude Code | Sesión Claude con `tool_use` `Artifact` (publish/update) con `file_path`/`files` locales legibles | La página/recursos se copian al almacén de Potion: card con insignia «Claude Code», `kind: page`/`markdown`, mini card en el chat, visor `artifact_screen` o `artifact_markdown` con el contenido en Potion; una actualización con `files` parcial conserva la página y los recursos no tocados y crea v2; una actualización mixta copia los locales y conserva de la versión anterior los `{artifact, path}`/ilegibles que ya existían; una actualización solo con `{artifact, path}` o ilegibles sobre un artifact local no crea versión ni card y **no** lo pasa a `link` (se conserva la copia); `sourceUrl` de claude.ai queda como referencia |
| 20 | Enlace externo genérico | Primer publish de Claude `Artifact` sin archivos locales copiables, o proveedor no local de opencode con URL http(s) | Card con insignia de su fuente, sin vista previa; visor `artifact_external` con «This artifact is hosted outside Potion.» y `artifact_open_external` «Open externally» que abre la URL validada en pestaña nueva; sin `artifact_open_in_browser`. `javascript:`/`file:`/`data:` se rechazan como `link` (aviso de captura si no hay otra forma) |
| 21 | Error de captura | El artifact nativo no se puede leer/copiar (falta el archivo, supera 20 MB / 50 MB video, ffmpeg falla, URL inválida) | Aviso `artifact_capture_error` «Couldn't save the artifact. <motivo>» en el chat; la sesión sigue; la galería no cambia; nada de JSON crudo |
| 22 | Deduplicación y silencio | Se vuelve a escanear el mismo brain, se reintenta un push o se reciben `artifact_read`/`artifact_delete`/`artifact_create` fallido | No se crean versiones ni cards nuevas para lo mismo; las tools de lectura/borrado no generan mini card; borrar en el runtime no borra la copia de Potion; los tool calls fallidos siguen como error normal; un `sourceVersion` igual con contenido distinto no se pierde (se versiona) |
| 23 | Artifact desde un nodo | Sesión de agy/opencode en un nodo (`node-laptop`) captura un artifact (incluida una grabación de 30 MB), aunque comparta `projectDir`/carpeta con uno local | El nodo manda `artifact.pushed` (metadatos) y luego `artifact.chunk` ≤ 1 MiB con ack por chunk; ningún frame supera 16 MB (no salta el 1009) y los `session.event`/permisos del nodo se procesan entre chunks; el principal decide en la oferta: si ya aplicó esa `nodeVersion` responde ack `already` sin pedir chunks (ack perdido no hace bucle) y la v3 siguiente entra; si no, acepta desde `nextIndex` del staging persistente (corte a mitad reanuda sin reenviar acks; staging perdido reinicia en 0); un `nodeEpoch` nuevo vuelve a empezar versiones; el principal ingiere en su caché y emite **una sola** mini card `chat_artifact_card_node-laptop/<nombre>` y `artifact.changed` (el nodo no emite el evento de sesión); card `artifact_card:node-laptop/<carpeta>/<nombre>` distinta de la local; visor (`artifact_screen`/`artifact_markdown`/`artifact_image`/`artifact_video`) con `node` en la ruta funciona con el nodo apagado después de sincronizar; reintento de v2 tras v3 recibe ack already y no crea v4 ni card; A→B→A del nodo es v3 y entra; ack final limpia pendientes |
| 24 | Outputs en el panel del agente | Sesión dueña de un artifact de runtime | En la pestaña Agent, fila `agent_output_<nombre>` con su título y «vN»; al tocarla abre el visor. Los artifacts de otras sesiones no salen |

## Test tags (nuevos y conservados)
- Galería/visor: `artifacts_grid`, `artifact_card:<carpeta>/<nombre>` (local) y `artifact_card:<nodeId>/<carpeta>/<nombre>` (nodo), `artifact_source`, `artifact_subtitle`, `artifact_viewer`, `artifact_screen`, `artifact_markdown`, `artifact_markdown_image`, `artifact_image`, `artifact_video`, `artifact_external`, `artifact_open_external`, `artifact_opening`, `artifact_open_in_browser`, `artifacts_empty`, `artifacts_loading`, `artifacts_error`.
- Chat: `chat_artifact_card_<nombre>` (local) y `chat_artifact_card_<nodeId>/<nombre>` (nodo), `artifact_capture_error`; las mini cards de Potion siguen con `tool_card`.
- Panel: `agent_output_<nombre>`, `agent_outputs_empty`.

## Textos (en inglés)
| en | Dónde |
|---|---|
| Artifacts · Pages and files your agents made | cabecera/lead de `/gallery` (`ArtifactsScreen`) |
| No artifacts yet · Pages and files your agents make show up here. | vacío (`artifacts_empty`) |
| opencode · Antigravity · Claude Code | insignia `artifact_source` (task y cabecera del visor) |
| Published an artifact · Updated an artifact | título de `chat_artifact_card_<nombre>` |
| {title} · {source} · {title} · v{version} · {source} | detalle de la mini card (publicado / actualizado) |
| Couldn't save the artifact. {reason} | aviso `artifact_capture_error` en el chat |
| This artifact is hosted outside Potion. | cuerpo de `artifact_external` (genérico, cualquier fuente) |
| Open externally | botón `artifact_open_external` |
| Browser recording · {conversation8} | título del artifact de grabación de Antigravity |
| No preview yet · Opening… · Artifact not found. · Open in browser | textos existentes (visor y tasks) |

Evidencia: parejas `artifacts-*` en `docs/visual/comparacion.md` (web en `docs/visual/web/`;
Compose solo tiene `compose/artifacts-light-phone.png`, copia de `docs/evidence/browser/android-3-galeria.png`)
y capturas extra (visor, v5 en vivo, sin vista previa, escritorio, vacío) en
`.potion/runs/d6146314-16fb-49e9-a080-16ddbae0fb4c/`. Las capturas de los estados de
runtime (galería con insignias/subtítulos, mini cards, visor Markdown con imagen,
imagen, grabación/video, enlace externo, error de captura, artifact desde nodo) se dejan
en `.potion/runs/<task-de-implementación>/`; las notas de la investigación de esta task
en `.potion/runs/53d656b6-b85a-40ae-87fd-64f91cb95727/`.

## Fuera de alcance
- Botón Routines y su pantalla: J7.
- El visor del hub con fotogramas (`artifact.view`): la web tiene iframe, no lo necesita.
- Ver versiones viejas de un artifact.
- Navegar los `highlights` de las grabaciones de Antigravity (el video se reproduce lineal; los highlights se guardan como metadato).
- Descargar páginas privadas de claude.ai, sus comentarios o su base de datos (`ArtifactComments`/`ArtifactData`/`ArtifactCheck`): de Claude Code se copia el origen local y se guarda la URL como referencia.
- Borrar/marcar obsoletos en Potion cuando el runtime borra su artifact; la copia de Potion se conserva.
- Proveedores remotos/plugins de opencode más allá del proveedor `local` (se registran como `link` si traen URL http(s)).
- Artifacts de conversaciones que nunca pasaron por una sesión de Potion, y backfill de artifacts de nodos anteriores a este cambio.
