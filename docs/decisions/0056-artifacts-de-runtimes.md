# 0056 · Artifacts nativos de los runtimes (Claude Code, opencode y Antigravity)

**Estado:** propuesta · 2026-12-18 (tarjeta 53d656b6)

## Contexto

Hasta ahora Potion solo conoce los artifacts que un agente publica con la herramienta
`artifact_publish` (0042): copias versionadas de una página HTML en
`<proyecto>/.potion/artifacts/<nombre>/v<N>/`, con galería, visor, enlace firmado,
vista previa y `artifact.changed`.

El usuario quiere ver también los artifacts que generan los propios runtimes
(Claude Code, opencode y agy/Antigravity), no solo los publicados por Potion. Hoy:

- una sesión de persona con Claude recibe las herramientas del hub y puede llamar a
  `artifact_publish`, pero opencode y agy tienen `hubTools: false` (capacidades de su
  `AgentRuntime`) y nunca ven esa herramienta;
- Claude Code, opencode y Antigravity tienen cada uno su noción propia de artifact,
  con formato, almacén y evento de stream distintos;
- el chat pinta sus tool calls como filas genéricas (o, en Antigravity, como
  escrituras de archivo normales) y la pantalla Artifacts no los lista.

Esta tarjeta es solo documentación: se investiga qué produce cada runtime, se decide
cómo capturarlo y se amplía `docs/features/artifacts.md`. El código va en las tareas
de implementación que se proponen en el comentario de la tarjeta.

## Investigación (2026-12-18)

Versiones observadas en este equipo: Claude Code `2.1.352` (Agent SDK `0.3.330`),
opencode `2.3.0`, Antigravity en `~/.gemini/antigravity` (el CLI `agy 1.5.17` se probó
en la laptop en 0046; en este PC no está instalado).

| Runtime | Qué produce como «artifact» | Dónde lo deja | ¿Llega por el stream? | Cómo lo capta hoy el adaptador |
|---|---|---|---|---|
| **Claude Code** | Herramienta propia `Artifact` (`action: publish` por defecto; también `list`, `read`, `delete`, `open`, `pin`, `unpin`, `quickstart`). Publica una página HTML/Markdown privada en **claude.ai** a partir de un `file_path`/`files` local y devuelve su URL `https://claude.ai/artifact/...`. Tiene herramientas diferidas `ArtifactComments`, `ArtifactData` y `ArtifactCheck`. Depende de cuenta claude.ai y política de la organización; no está con API key/apiKeyHelper ni con `CLAUDE_CODE_DISABLE_ARTIFACT`. | No hay carpeta local de artifacts: el HTML/MD de origen es el archivo que el agente escribió con Write/Edit (carpeta del proyecto o scratchpad de Claude); la página publicada vive en claude.ai. | Sí, como un `tool_use` normal (`name: "Artifact"`, input con `action`, `file_path`, `files`, `title`, `url`…) y su `tool_result` con la URL. `SdkEventMapper` ya reenvía todos los `tool_use`/`tool_result`, pero no los interpreta como artifact. | Fila de tool genérica; no lista ni captura nada. |
| **opencode** | Feature experimental `experimental.artifacts` (apagada por defecto: el servidor responde 403 «Artifacts are disabled; set experimental.artifacts in config»). Expone `artifact_create {title, files: mapa de rutas UTF-8, entry?, provider?}` (entry por defecto `index.html`, `index.md` o el único archivo), `artifact_read`, `artifact_update` (mismo `id`/URL, reemplaza archivos) y `artifact_delete`. IDs `art_...`; resultado con `{id, provider, title, entry, url, time}` y texto `Published <title> (<id> via <provider>): <url>`. Proveedor incorporado `local`; se puede enchufar otro. | Proveedor `local`: archivos en `<dir de datos de opencode>/artifacts/<art_id>/` (`~/.local/share/opencode/artifacts/<id>/`), metadatos en su almacén clave-valor bajo `artifact:item:<id>` (con `projectID` y `directory`). La URL la sirve el propio servidor de opencode en `/api/experimental/artifacts/<id>/view/`. | Sí: en `opencode run --format json` llega como `tool_use` con `part.tool` = `artifact_create` / `artifact_update` / `artifact_delete` / `artifact_read` y el resultado en `state.output` (el mapeador actual lo deja en un `tool_result` genérico y tira el `state.metadata` estructurado). No hace falta el evento interno `artifact.updated` del servidor. | Fila de tool genérica; descarta id/título/entry/url y no copia nada. |
| **Antigravity (agy)** | Documentos Markdown de la conversación: `task.md` (lista de tareas), `implementation_plan.md`, `walkthrough.md` y otros `.md` propios, cada uno con un `<archivo>.metadata.json` al lado (`artifactType`: `ARTIFACT_TYPE_TASK`, `ARTIFACT_TYPE_IMPLEMENTATION_PLAN`, `ARTIFACT_TYPE_WALKTHROUGH` o `ARTIFACT_TYPE_OTHER`; `summary`, `updatedAt`, a veces `version`). Además, capturas `.png`/`.webp`/`.jpg` y grabaciones del navegador (secuencia de frames `.jpg` + `metadata.json` con highlights en `browser_recordings/<id>/`). Observado en este equipo: 101 conversaciones en `~/.gemini/antigravity/brain/<id>/`, 131 `.md` con 134 metadata (46 task, 46 plan, 37 walkthrough, 5 other), 90 imágenes; 9 grabaciones con 14 498 frames. | `~/.gemini/antigravity/brain/<conversation-id>/` (Antigravity de escritorio, verificado aquí). El CLI `agy` guarda sus conversaciones en `~/.gemini/antigravity-cli/` (`conversation_summaries.db`, `conversations/<id>.db`, ver 0046); la ruta de sus artifacts (`antigravity-cli/brain/<id>` o el `brain` compartido) hay que confirmarla con el CLI real en la tarea de captura. Hay archivos internos `*.resolved*` y `.system_generated/` que no son artifacts. | No se ha visto un evento de artifact en `agy --output-format stream-json` (fixture `hub/test/fixtures/agy-stream.jsonl`: `init`, `step_update`, `result` con `step_type`/`tool_name`/`tool_input`/`tool_output`). Los artifacts son efecto de escrituras de archivos del agente en el brain de la conversación, cuyo id llega como `conversation_id`. | `AgyEventMapper` mapea texto y tool calls genéricos; nada lee el brain. |

Notas de seguridad: los almacenes de los runtimes se leen siempre en solo lectura (0046);
Potion nunca escribe en `~/.claude`, en el almacén de opencode ni en `~/.gemini`. Los
contenidos de artifacts son no confiables (igual que los de `artifact_publish`).

## Decisión

### 1. Un solo almacén y un solo visor

Los artifacts de runtime se **ingieren** en el almacén de artifacts del proyecto
(`.potion/artifacts/<nombre>/v<N>/`) mediante un `ArtifactIngestor` común. El almacén
sigue siendo la única fuente de verdad para galería, visor, enlaces firmados, CSP,
vistas previas, `artifact.changed` y panel del agente; no se sirven carpetas de
runtimes en vivo ni se depende de que su servidor siga arrancado. Ventajas: las
copias sobreviven a que el runtime limpie su almacén, funciona sin red, y reutiliza
toda la seguridad y canalización existentes (`ArtifactStore`, `ArtifactLinks`,
`ArtifactThumbnails`, `artifact.changed`).

Se amplía el contrato `Artifact` (compatible con manifests viejos):

- `source: "publish" | "claude" | "opencode" | "antigravity"` (ausente en manifests
  viejos = `"publish"`).
- `kind: "page" | "markdown" | "image" | "link"` (ausente = `"page"`):
  - `page`: HTML que se sirve en el `<iframe sandbox>` del visor (lo actual).
  - `markdown`: documento Markdown (Antigravity y artifacts de opencode con entry `.md`);
    el visor lo pinta con el renderizador Markdown de la web (sin HTML crudo).
  - `image`: captura PNG/WebP/JPEG; el visor la muestra con `<img>` y la tarjeta la usa
    como vista previa (enlace firmado).
  - `link`: artifact alojado fuera de Potion (Claude Code → claude.ai); solo título y
    `sourceUrl` (https), sin copia local ni iframe.
- `sourceId?: string` (identidad estable en el runtime: URL de Claude, `art_...` de
  opencode, `<conversation-id>/<archivo>` de Antigravity) y `sourceUrl?: string`
  (solo `link`; se valida que sea `https://claude.ai/...`).
- `ArtifactVersion` gana `sourceVersion?: string` (versión/metadata del runtime) para
  no duplicar versiones al re-escanear.

`ArtifactIngestor.ingest({projectDir, sessionId, source, sourceId, sourceVersion,
title, kind, entry, sourceUrl, files})`:

- deriva un `name` estable y válido (`ArtifactName`) de `source` + `sourceId`
  (`oc-<id>`, `agy-<conv8>-<stem>`, `claude-<slug>-<hash8>`);
- si ya existe la misma `sourceVersion` o el mismo hash de contenido, no crea versión
  ni emite evento (idempotente);
- si no, crea la siguiente `v<N>` copiando los archivos al almacén (tope actual de
  20 MB por versión) y emite `artifact.changed`;
- si hay `sessionId`, registra un evento de sesión `artifact` (abajo).

`artifact_publish` no cambia: sigue siendo `source: "publish"`, `kind: "page"` y su
mini card actual «Published a page». Los artifacts de runtime conviven con él en la
misma galería, ordenados por la versión más nueva.

### 2. Captura por runtime

Interfaz común en el hub (`RuntimeArtifactCapture` o equivalente, inyectada por
runtime): recibe el id de sesión, `projectDir`, el id de conversación del runtime y
los eventos de herramienta necesarios; llama a `ArtifactIngestor` y devuelve el
resultado. Implementaciones:

- **opencode (2.x):**
  - El runtime pasa `experimental.artifacts: true` en `OPENCODE_CONFIG_CONTENT` para
    sus sesiones (fusionado con las reglas `agents` que ya manda para denies; sin
    tocar `~/.config/opencode`). Si opencode usa el servicio de fondo, se añade
    `--standalone` cuando haga falta para que respete el env (ya es el patrón de los
    denies). En opencode 1.x no existe la feature: no hay captura y no se avisa de
    error.
  - `OpencodeEventMapper` conserva el nombre del tool y el resultado estructurado de
    `artifact_create`/`artifact_update` (id, provider, title, entry, url; hoy se
    pierde al quedarse solo con `state.output`). Con proveedor `local` se copian los
    archivos del mapa `input.files` al almacén de Potion (`kind` según la extensión
    de `entry`: `.html`/`.htm` → `page`, `.md` → `markdown`; imágenes si aparecen no
    son artifacts de página). `artifact_update` con el mismo id crea versión nueva.
    Con otro proveedor se registra como `link` si la URL es http(s).
  - Los tool calls `artifact_create`/`artifact_update` exitosos se sustituyen en el
    chat por la mini card de artifact (sin fila genérica duplicada).
- **Antigravity (agy):**
  - Al terminar cada turno (y al abrir/continuar una sesión con `conversation_id`),
    un colector lee **en solo lectura** la carpeta de la conversación: primero
    `~/.gemini/antigravity-cli/brain/<conversation-id>/` y como alternativa
    `~/.gemini/antigravity/brain/<conversation-id>/` (ruta de escritorio verificada;
    la del CLI se confirma en la tarea con `agy 1.5.17`). La raíz es inyectable para
    tests.
  - Importa los `.md` que tienen `.metadata.json` al lado: título según
    `artifactType` (`Task`, `Implementation plan`, `Walkthrough`; `OTHER` = nombre
    del archivo legible), `kind: "markdown"`, `entry: "index.md"`,
    `sourceVersion` = `version` o `updatedAt`; copia el `.md` tal cual. También
    importa las imágenes sueltas de la carpeta (`png`/`jpg`/`jpeg`/`webp`, `kind:
    "image"`, título = nombre legible sin timestamp) si son nuevas o cambiaron.
    Ignora `*.resolved*`, `*.metadata.json` como artifact, `.system_generated/` y
    `browser_recordings/` (las grabaciones son una secuencia de frames con
    `metadata.json`, fuera de esta versión).
  - Los cambios se agrupan por turno: un `task.md` reescrito 20 veces en el mismo
    turno produce una sola versión/card en Potion. Un `metadata.version`/`updatedAt`
    o contenido igual no crea versión ni card.
- **Claude Code:**
  - Se engancha en el puente de eventos del SDK: pareja `tool_use` (`name: "Artifact"`,
    `action` ausente o `publish`, con `url` si es actualización) con su `tool_result`.
    Si el tool_use no es `Artifact` o el resultado es error, no se hace nada (la fila
    de error normal se queda).
  - En éxito se extrae la URL `https://claude.ai/artifact/...` del resultado y el
    título de `title` o del basename de `file_path`. Se registra un artifact
    **`kind: "link"`**, `source: "claude"`, `sourceId` = URL normalizada,
    `sourceUrl` = URL. No se descarga ni se copia la página de claude.ai (es privada,
    puede usar capacidades de runtime de claude.ai y requiere la sesión del usuario).
    Un publish nuevo a la misma URL crea la versión siguiente (`Updated`); una URL
    nueva crea otro artifact.
  - Si el tool `Artifact` no está disponible en la sesión (API key, organización sin
    artifacts, `CLAUDE_CODE_DISABLE_ARTIFACT`), no se captura nada: no hay error, la
    sesión sigue. La tarea de implementación lo prueba con un stream del SDK grabado
    y, si se puede, con una sesión real.

### 3. Chat: evento `artifact` y mini card

`SessionEvent` gana un tipo persistido `artifact`:

```ts
{ kind: "artifact", action: "published" | "updated",
  artifact: { projectDir, name, title, latest, source, kind },
  toolUseId?: string }
// o, si la captura falla tras un tool exitoso:
{ kind: "artifact", error: string, source?: Source, toolUseId?: string }
```

Se emite desde `ArtifactIngestor` cuando hay sesión (y se guarda en el log, así que
el replay del chat enseña lo mismo). La web dibuja:

- éxito: mini card `chat_artifact_card_<nombre>` (estilo `tool_card`, icono de
  documento, clicable → visor del artifact); título «Published an artifact» en la
  primera versión o «Updated an artifact» al actualizar; detalle
  «<título> · <fuente>» o «<título> · vN · <fuente>».
- error: aviso `artifact_capture_error` «Couldn't save the artifact. <motivo>»
  (la sesión no se corta).
- para Claude/opencode, si el evento trae `toolUseId`, la web oculta la fila
  `tool_call` cruda de ese tool de artifact para no duplicar ruido; si el tool falló
  antes de ingerir, la fila normal de error se queda.

Los artifacts de runtime que no vienen de un tool call (Antigravity) también salen
como mini card en el chat cuando el colector los ingiere al cerrar el turno.

### 4. Galería y visor

- La galería sigue en `/gallery` con `artifact_card:<carpeta>/<nombre>`. Las tarjetas
  de runtime llevan además una insignia `artifact_source` con su fuente
  (`opencode`, `Antigravity`, `Claude Code`); las publicadas con `artifact_publish`
  se quedan como están. El subtítulo sigue `vN · <carpeta> · <hace…>`.
- Vista previa: HTML (`page`) = captura Chromium actual; `image` = la propia imagen
  por enlace firmado; `markdown` y `link` = «No preview yet».
- Visor (`artifact_viewer`), por `kind`:
  - `page`: el `<iframe sandbox>` actual (`artifact_screen`).
  - `markdown`: `artifact_markdown` con el renderizador Markdown de la web (se
    reutiliza `web/src/chat/markdown.ts`/`Markdown.tsx`; enlaces fuera con
    `rel=noreferrer`, sin HTML crudo), sin iframe.
  - `image`: `artifact_image` con `<img>` apuntando al enlace firmado.
  - `link`: `artifact_external` con «This artifact lives on Claude.» y botón
    `artifact_open_external` «Open in Claude» que abre `sourceUrl` en pestaña nueva
    (no se enmarca claude.ai ni se usa `artifact_open_in_browser`).
- `artifact.link` sirve `page`/`markdown`/`image` con la misma firma y CSP (los
  archivos copiados dentro de `v<N>`; `markdown` con `text/markdown; charset=utf-8`,
  `image` con su `Content-Type`). `artifact.open`/`artifact.view` siguen para
  artifacts locales; `artifact.thumbnail` devuelve `null` para `markdown`/`link`
  (y para `image` la web usa el enlace).
- El panel del agente («Outputs») ya filtra por `sessionId` en las versiones; los
  artifacts ingeridos con `sessionId` aparecen solos (`agent_output_<nombre>`), sin
  cambios de contrato.
- La cabecera del visor y la tarjeta muestran la insignia de fuente; los textos de
  UI y test tags están en `docs/features/artifacts.md`.

### 5. Seguridad

- Copiar solo desde raíces reconocidas: el mapa `files` del tool de opencode, la
  carpeta `brain/<conversation-id>/` de Antigravity (archivos regulares, sin seguir
  enlaces fuera de la raíz). Límite actual de 20 MB por versión; rechazar rutas con
  `..` o absolutas.
- Los artifacts siguen siendo contenido no confiable: HTML en iframe sandbox sin
  `allow-same-origin`, `connect-src 'none'`, `form-action 'none'` y
  `frame-ancestors 'self'` (lo que ya hace `ArtifactLinks`); Markdown sin HTML crudo;
  `sourceUrl` de `link` debe ser `https://claude.ai/...` (o http(s) de proveedor
  opencode) y nunca se carga en iframe.
- Nunca se escribe en los almacenes de los runtimes. Claude no se descarga de
  claude.ai ni se reenvían credenciales.

## Consecuencias

- Protocolo y almacén ganan campos opcionales retrocompatibles (`source`, `kind`,
  `sourceId`, `sourceUrl`, `ArtifactVersion.sourceVersion`) y un `SessionEvent` nuevo
  `artifact`; los clientes viejos ignoran el evento nuevo y ven los artifacts de
  runtime como artifacts normales en `artifacts.list` (con `kind` desconocido caen a
  `page`/no preview; los textos nuevos son de la web).
- Los artifacts de opencode dependen de `experimental.artifacts`; Potion lo activa
  para sus sesiones de opencode 2.x sin tocar la configuración del usuario. En 1.x
  no hay artifacts nativos y no se rompe nada.
- Los artifacts de Antigravity se leen de su brain (solo lectura); si el CLI guarda
  el brain en otra ruta, se añade al resolver de rutas. Las grabaciones de navegador
  (frames) quedan fuera.
- Los artifacts de Claude Code son enlaces a claude.ai, no copias locales; si el
  tool `Artifact` no está ofrecido, no aparecen (el agente siempre puede publicar una
  página con `artifact_publish` en sesiones de persona que lo tengan).
- Riesgo de ruido en la galería por muchas imágenes de Antigravity o versiones de
  `task.md`: se agrupa por turno y se deduplica por `sourceVersion`/hash; los
  `artifact_publish` siguen con su flujo actual.
- Tests: fixtures nuevos de stream de Claude/opencode, brain temporal de Antigravity
  y seed de la web; se actualizan los textos de galería vacía/cabecera si cambian.
- En sesiones de nodo, la captura corre donde corre el runtime; la lista/eventos de
  artifacts a través de nodos queda para cuando se repliquen artifacts por el canal.

## Fuera de esta versión

- Reproducir en Potion las grabaciones de navegador de Antigravity (secuencia de
  frames `.jpg` + `metadata.json` con highlights): es un player aparte.
- Borrar o marcar obsoletos en Potion cuando el runtime borra un artifact
  (`artifact_delete` de opencode, borrado de archivos del brain); la copia de Potion
  se conserva.
- Descargar las páginas privadas de claude.ai o sincronizar sus comentarios/datos
  (`ArtifactComments`, `ArtifactData`, `ArtifactCheck`); de Claude solo se registra el
  enlace publicado.
- Proveedores remotos/plugins de opencode más allá de `local` (se registran como
  `link` si traen URL http(s)).
- Ver versiones viejas de un artifact (sigue fuera desde 0042) y artifacts de
  conversaciones que nunca pasaron por una sesión de Potion.
