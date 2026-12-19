# 0056 · Artifacts nativos de los runtimes (Claude Code, opencode y Antigravity)

**Estado:** propuesta · 2026-12-18 (task 53d656b6; revisión tras FAIL de Gum)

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
  escrituras de archivo normales) y la pantalla Artifacts no los lista;
- Antigravity (agy) suele correr en un nodo (laptop, 0046), así que la captura y el
  visor tienen que funcionar aunque el almacén del runtime no esté en el hub principal.

Esta task es solo documentación: se investiga qué produce cada runtime, se decide
cómo capturarlo y se amplía `docs/features/artifacts.md`. El código va en las tasks
de implementación que se proponen en el comentario de la task.

## Investigación (2026-12-18)

Versiones observadas en este equipo: Claude Code `2.1.352` (Agent SDK `0.3.330`),
opencode `2.3.0`, Antigravity en `~/.gemini/antigravity` (el CLI `agy 1.5.17` se probó
en la laptop en 0046; en este PC no está instalado).

| Runtime | Qué produce como «artifact» | Dónde lo deja | ¿Llega por el stream? | Cómo lo capta hoy el adaptador |
|---|---|---|---|---|
| **Claude Code** | Herramienta propia `Artifact` (`action: publish` por defecto; también `list`, `read`, `delete`, `open`, `pin`, `unpin`, `quickstart`). Publica una página HTML/Markdown privada en **claude.ai** a partir de un `file_path`/`files` local y devuelve su URL `https://claude.ai/artifact/...`. Tiene herramientas diferidas `ArtifactComments`, `ArtifactData` y `ArtifactCheck`. Depende de cuenta claude.ai y política de la organización; no está con API key/apiKeyHelper ni con `CLAUDE_CODE_DISABLE_ARTIFACT`. | El HTML/MD de origen y sus recursos (`files`, `root`) están en la máquina del agente (carpeta del proyecto o scratchpad de Claude); la página también queda alojada en claude.ai. El input del tool trae las rutas locales (`file_path`, `files` con `from` y `root`), así que el contenido se puede copiar a Potion. Las actualizaciones (`url` + `files`) pueden mandar solo archivos cambiados; `null` borra un archivo y lo omitido se conserva. Hay fuentes `{artifact, path}` que solo existen en el servidor y no se pueden copiar. | Sí, como un `tool_use` normal (`name: "Artifact"`, input con `action`, `file_path`, `files`, `title`, `url`…) y su `tool_result` con la URL. `SdkEventMapper` ya reenvía todos los `tool_use`/`tool_result`, pero no los interpreta como artifact. | Fila de tool genérica; no lista ni copia nada. |
| **opencode** | Feature experimental `experimental.artifacts` (apagada por defecto: el servidor responde 403 «Artifacts are disabled; set experimental.artifacts in config»). Expone `artifact_create {title, files: mapa de rutas UTF-8, entry?, provider?}` (entry por defecto `index.html`, `index.md` o el único archivo), `artifact_read`, `artifact_update` (mismo `id`/URL, reemplaza archivos) y `artifact_delete`. IDs `art_...`; resultado con `{id, provider, title, entry, url, time}` y texto `Published <title> (<id> via <provider>): <url>`. Proveedor incorporado `local`; se puede enchufar otro. | Proveedor `local`: archivos en `<dir de datos de opencode>/artifacts/<art_id>/` (`~/.local/share/opencode/artifacts/<id>/`), metadatos en su almacén clave-valor bajo `artifact:item:<id>` (con `projectID` y `directory`). La URL la sirve el propio servidor de opencode en `/api/experimental/artifacts/<id>/view/`. El input `files` ya trae el mapa completo UTF-8 en `artifact_create`/`artifact_update`. | Sí: en `opencode run --format json` llega como `tool_use` con `part.tool` = `artifact_create` / `artifact_update` / `artifact_delete` / `artifact_read` y el resultado en `state.output` (el mapeador actual lo deja en un `tool_result` genérico y tira el `state.metadata` estructurado). No hace falta el evento interno `artifact.updated` del servidor. | Fila de tool genérica; descarta id/título/entry/url y no copia nada. |
| **Antigravity (agy)** | Documentos Markdown de la conversación: `task.md` (lista de tareas), `implementation_plan.md`, `walkthrough.md` y otros `.md` propios, cada uno con un `<archivo>.metadata.json` al lado (`artifactType`: `ARTIFACT_TYPE_TASK`, `ARTIFACT_TYPE_IMPLEMENTATION_PLAN`, `ARTIFACT_TYPE_WALKTHROUGH` o `ARTIFACT_TYPE_OTHER`; `summary`, `updatedAt`, a veces `version`). Los walkthrough pueden enlazar capturas con rutas absolutas del brain (`file:///…` o rutas del sistema). Además, capturas `.png`/`.webp`/`.jpg` y **grabaciones de navegador** nativas: `browser_recordings/<conversation-id>/` con frames `.jpg` numerados por timestamp y `metadata.json` con `highlights` (intervalos inicio/fin). En este equipo, solo el Antigravity de escritorio: 101 conversaciones en `~/.gemini/antigravity/brain/<id>/`, 131 `.md` con 134 metadata (46 task, 46 plan, 37 walkthrough, 5 other), 90 imágenes y 9 grabaciones con 14 498 frames. | Escritorio: `~/.gemini/antigravity/brain/<conversation-id>/` y `~/.gemini/antigravity/browser_recordings/<conversation-id>/`. **El runtime real de Potion es el CLI `agy` 1.5.17**, que guarda sus conversaciones en `~/.gemini/antigravity-cli/` (`conversation_summaries.db`, `conversations/<id>.db`, 0046); la ruta exacta de sus artifacts/brain y de sus grabaciones no está verificada en este PC y se fija en la primera task del bloque con un spike real en la laptop (admite override `agyArtifactsRoot`). Hay archivos internos `*.resolved*` y `.system_generated/` que no son artifacts. | No se ha visto un evento de artifact en `agy --output-format stream-json` (fixture `hub/test/fixtures/agy-stream.jsonl`: `init`, `step_update`, `result` con `step_type`/`tool_name`/`tool_input`/`tool_output`). Los artifacts son efecto de escrituras de archivos en el brain de la conversación, cuyo id llega como `conversation_id`. El spike con el CLI real debe confirmar si además emite algún evento. | `AgyEventMapper` mapea texto y tool calls genéricos; nada lee el brain. |

Notas de seguridad: los almacenes de los runtimes se leen siempre en solo lectura (0046);
Potion nunca escribe en `~/.claude`, en el almacén de opencode ni en `~/.gemini`. Los
contenidos de artifacts son no confiables (igual que los de `artifact_publish`).

## Decisión

### 1. Un solo almacén (local y de nodos) y un solo visor

Los artifacts de runtime se **ingieren** en el almacén de artifacts del proyecto
mediante un `ArtifactIngestor` común. El almacén sigue siendo la única fuente de
verdad para galería, visor, enlaces firmados, CSP, vistas previas,
`artifact.changed` y panel del agente; no se sirven carpetas de runtimes en vivo ni
se depende de que su servidor siga arrancado.

- Proyectos locales: `<proyecto>/.potion/artifacts/<nombre>/v<N>/` (lo actual).
- Sesiones de un nodo: el nodo captura en su almacén local, pero **también empuja** el
  artifact al hub principal, que lo guarda en `~/.potion/node-artifacts/<nodeId>/<hash
  del projectDir>/<nombre>/v<N>/`. `ArtifactStore` resuelve la raíz física por
  `(nodeId, projectDir)` (local = proyecto; de nodo = caché del principal), no solo por
  `projectDir`. Así `artifacts.list`, `artifact.link`, `artifact.thumbnail`, el visor y
  el panel funcionan en el principal aunque el nodo esté apagado. (Abajo, §2.4.)

Se amplía el contrato `Artifact` (compatible con manifests viejos):

- `source: "publish" | "claude" | "opencode" | "antigravity"` (ausente = `"publish"`).
- `kind: "page" | "markdown" | "image" | "video" | "link"` (ausente = `"page"`):
  - `page`: HTML que se sirve en el `<iframe sandbox>` del visor (lo actual).
  - `markdown`: documento Markdown (Antigravity y artifacts de opencode/Claude con
    entry `.md`); el visor lo pinta con el renderizador Markdown de la web, con
    imágenes locales por enlace firmado y sin HTML crudo.
  - `image`: captura PNG/WebP/JPEG; el visor la muestra con `<img>` y la task la usa
    como vista previa (enlace firmado).
  - `video`: grabaciones de navegador de Antigravity codificadas a WebM; el visor las
    reproduce con `<video controls>` por enlace firmado (opencode no puede producir
    binarios en su mapa de archivos UTF-8).
  - `link`: artifact alojado fuera de Potion (fallback de Claude o proveedor no local
    de opencode); solo título y `sourceUrl` http(s), sin copia local ni iframe.
- `subtitle?: string` — línea corta opcional para distinguir cards con el mismo título
  (en Antigravity, `metadata.summary`; en otros, descripción si la hay).
- `sourceId?: string` (identidad estable en el runtime: URL de Claude, `art_...` de
  opencode, `<conversation-id>/<archivo>` de Antigravity) y `sourceUrl?: string`
  (solo `link`; se valida con `new URL`: `http:` o `https:`, nunca `javascript:`/`file:`/
  `data:`).
- `nodeId?: string` — nodo dueño de la sesión/artifact; ausente = hub principal. Es
  parte de la identidad (`(nodeId, projectDir, name)`): el mismo `projectDir` en el
  principal y en un nodo (o en dos nodos) no colisiona. La raíz física se resuelve por
  esa terna: proyecto local en `.potion/artifacts`; de nodo en
  `~/.potion/node-artifacts/<nodeId>/<hash del projectDir>/`.
- `nodeEpoch?: string` — época/instancia persistente del nodo; cambia si se reinstala
  o se borra su estado. Forma parte de la clave de versiones de nodo
  (`(nodeId, nodeEpoch, projectDir, name, nodeVersion)`): una época nueva empieza en
  `nodeVersion` 1 sin chocar con el histórico del nodo.
- `ArtifactVersion` gana `sourceVersion?: string` (versión/evento del runtime),
  `contentHash?: string` (hash de los archivos de esa versión; ausente en `link`),
  `nodeVersion?: number` (versión local del artifact en el nodo, solo en artifacts de
  nodo; ver §2.4) y `nodeEpoch?: string` (época del nodo que produjo esa versión).

### 2. Ingesta, nombres y versiones

`ArtifactIngestor.ingest({projectDir, nodeId?, sessionId, source, sourceId,
sourceVersion, title, subtitle?, kind, entry, sourceUrl?, files})`:

**Nombres legibles y estables.** El `name` de un artifact nuevo es el slug del título
(o del stem del archivo en Antigravity): minúsculas, ASCII, alfanumérico y guiones,
máx. 63 (`Charts` → `charts`; `Release notes` → `release-notes`; `task.md` → `task`;
`implementation_plan.md` → `implementation-plan`; `walkthrough.md` → `walkthrough`).
Antes de crear uno nuevo se busca por `(nodeId, projectDir, source, sourceId)`; si ya existe, se reutiliza su `name` aunque cambie el título. Si el slug choca con otro artifact (mismo `nodeId`+`projectDir`) de distinto `sourceId`, se añade `-2`, `-3`… Así los nombres de los seeds/tags (`charts`,
`task`, `implementation-plan`, `walkthrough`, `release-notes`) son los reales y no
dependen de hashes internos.

**Versiones comparando solo con la última.** Nunca se busca «si existe en cualquier
versión anterior»:

- Artifacts con archivos: se calcula el hash del conjunto nuevo (rutas + bytes +
  `entry`) y se compara con `contentHash` de la **última** versión. Si es distinto se
  crea `v<N+1>` (aunque `sourceVersion` sea la misma o el contenido vuelva a uno
  antiguo: A→B→A crea v3). Si es idéntico se omite sin evento. `sourceVersion` se
  guarda como metadato, no decide por sí sola.
- Artifacts `link` (sin archivos): no hay contenido que hashear con un enlace
  inestable; cada publicación/actualización exitosa del runtime con un evento nuevo
  crea versión (`sourceVersion` = `toolUseId`/id de evento del runtime; un reintento
  del mismo evento se deduplica). Republicar la misma URL en Claude crea v2 y emite
  «Updated an artifact». `kind` es propiedad del artifact, no de la versión: un
  artifact local (`page`/`markdown`) nunca pasa a `link` (ver §2.1); un `link` puede
  subir a `page`/`markdown` la primera vez que aparecen archivos locales y a partir de
  ahí se queda local.
- `artifact.changed` y el evento de sesión `artifact` se emiten solo si hubo versión
  nueva (o error de captura); si no, silencio. En un **nodo**, `ArtifactIngestor`
  escribe solo el almacén local y encola `artifact.pushed`; **no** emite ni persiste el
  evento de sesión `artifact` (`session.event` viaja al principal por el bus del nodo,
  §2.4): el único evento `artifact` y el único `artifact.changed` para clientes los
  emite el principal después de ingerir el push.

### 2.1 Captura Claude Code (copia local + fallback a enlace)

- Engancha en el puente del SDK la pareja `tool_use` (`name: "Artifact"`, `action`
  ausente o `publish`) + `tool_result` exitoso (si el tool falla o no está, no se crea
  nada; la fila de error normal se queda).
- Con `file_path` / `files` locales: resuelve las rutas relativas a `root` o al
  `projectDir` de la sesión (se admiten rutas dentro del proyecto o del scratchpad de
  Claude), copia la página y sus recursos al almacén de Potion como `page`/`markdown`
  (según la extensión de la entrada), y guarda `sourceUrl` (URL de claude.ai) como
  referencia. En actualizaciones (`url` + `files`), aplica el mapa sobre la versión
  anterior copiada: archivos nuevos/reemplazados, `null` elimina, lo omitido se
  conserva; si falta la página pero se actualizan assets, se conserva la entrada
  anterior.
- Si el tool publica **por primera vez** sin archivos locales copiables (p. ej.
  `type_url` sin `file_path`, o solo referencias `{artifact, path}` del servidor) o la
  página no se puede leer, se registra un `link` con la URL de claude.ai (texto
  genérico de externo); nunca se descarga de claude.ai.
- Actualizaciones sobre un artifact local ya copiado (`page`/`markdown`): **nunca se
  degrada a `link` ni se pierde la copia**. Se copian los archivos locales legibles
  que traiga la actualización (mezcla local + rutas del servidor: se copian los
  locales; por cada ruta `{artifact, path}` o ilegible se conserva el archivo de la
  versión anterior si existía, y si no existía se ignora esa ruta). Si la
  actualización no trae ningún cambio local aplicable (solo `{artifact, path}` o
  ilegibles), no se crea versión ni se emite «Updated»: se mantiene la última copia
  local (se puede actualizar `sourceUrl` si viene). Si un archivo de la página deja de
  poder leerse y no había copia previa, entonces sí es un error de captura, no un
  downgrade.
- Limitación documentada: la copia local es HTML/Markdown estático; las capacidades
  de runtime de claude.ai (`window.claude.*`, base de datos, conectores) no funcionan en
  Potion; para eso está el enlace si existe.
- Para artifacts **`link`** (sin copia local), un publish nuevo a la misma URL crea la
  versión siguiente (`Updated`); una URL nueva crea otro artifact. En artifacts con
  copia local, la versión sigue la regla de §2 (hash contra la última versión): un
  publish con contenido idéntico no crea versión.
- Si el artifact es **`link`** y llega una actualización con archivos parciales sin
  página de entrada copiable (no hay copia anterior que conservar): sigue siendo
  `link` (se actualiza `sourceUrl`/título si cambian, sin versión de contenido); no es
  un error de captura mientras haya URL válida. Si no hay URL válida, entonces sí es
  `artifact_capture_error`. Si trae una entrada legible, el `link` sube a
  `page`/`markdown` (regla de `kind` de §2).

### 2.2 Captura opencode (2.x)

- El runtime pasa `experimental.artifacts: true` en `OPENCODE_CONFIG_CONTENT` para sus
  sesiones (fusionado con las reglas `agents` de denies; añade `--standalone` cuando
  haga falta para que respete el env, como ya hace con denies; sin tocar
  `~/.config/opencode`). En opencode 1.x no existe la feature: no hay captura y no se
  avisa de error.
- `OpencodeEventMapper` conserva el resultado estructurado de
  `artifact_create`/`artifact_update` (id, provider, title, entry, url; hoy se pierde
  al quedarse solo con `state.output`). Con proveedor `local` se copian los archivos
  de `input.files` (mapa UTF-8) al almacén (`kind` según `entry`: `.html`/`.htm` →
  `page`, `.md` → `markdown`; opencode no puede publicar binarios como video en ese
  mapa); `artifact_update` con el mismo id crea versión nueva si el contenido cambia.
  Con otro proveedor se registra como `link` genérico si la URL es http(s) válida.
- Los tool calls `artifact_create`/`artifact_update` exitosos se sustituyen en el chat
  por la mini card de artifact (sin fila genérica duplicada, por `toolUseId`); los
  fallos de captura emiten `artifact_capture_error`.

### 2.3 Captura Antigravity (agy)

- **Primero un spike con el CLI real** (`agy 1.5.17` en la laptop) que ejecuta un turno
  con `--output-format stream-json`, crea un plan/task/walkthrough, una captura y usa
  el navegador, y fija la ruta exacta del brain y de `browser_recordings` del CLI. El
  colector no asume `~/.gemini/antigravity/brain` de escritorio: usa un resolvedor de
  raíces (`agyArtifactsRoots` / config override, y candidatas
  `~/.gemini/antigravity-cli/...`, `~/.gemini/antigravity/...`, inyectable en tests).
  Se lee en solo lectura.
- Documentos Markdown: al cerrar cada turno (y al abrir/continuar una conversación con
  `conversation_id`) importa los `.md` que tienen `.metadata.json` al lado:
  - `title` = primer encabezado `# …` del Markdown si existe; si no, etiqueta del
    `artifactType` (`Task`, `Implementation plan`, `Walkthrough`; `OTHER` = nombre
    legible) + id corto de conversación. `subtitle` = `metadata.summary` recortado a
    una línea. Así N cards de conversaciones distintas no son «Task» idénticas.
  - `kind: "markdown"`, `entry: "index.md"`, `sourceVersion` = `version` o `updatedAt`
    (solo metadato; el dedupe lo manda el hash del contenido según §2).
  - Copia las imágenes/enlaces locales referenciados desde el Markdown (rutas relativas,
    `file://` o absolutas dentro de la raíz del brain de esa conversación) a
    `assets/<archivo>` en la carpeta de la versión y reescribe el Markdown a rutas
    relativas para que el visor las muestre por `artifact.link`; si una referencia no
    existe o sale de la raíz, se deja como texto/alt sin ruta rota.
  - Agrupa cambios por turno: un `task.md` reescrito 20 veces en el mismo turno produce
    una sola versión/card. Ignora `*.resolved*`, `.system_generated/` y
    `.metadata.json` como artifact.
- Capturas sueltas (`.png`/`.jpg`/`.jpeg`/`.webp` directamente en la carpeta de la
  conversación): `kind: "image"`, título del nombre legible sin timestamp, `subtitle`
  = id corto de conversación si hace falta; mismo dedupe.
- Grabaciones de navegador: en la carpeta de grabaciones de la conversación
  (`browser_recordings/<conversation-id>/` en escritorio; ruta del CLI confirmada por
  el spike) hay frames `.jpg` y `metadata.json` con `highlights`. Se codifican a
  `recording.webm` con `ffmpeg` (el binario se inyecta en tests; si no está o falla,
  `artifact_capture_error`), respetando un tope de 50 MB para video; se registra un
  artifact con `name` determinista `browser-recording-<conv8>` (los 8 primeros
  caracteres del id de conversación, p. ej. `browser-recording-conv-agy`), `sourceId`
  = `<conversation-id>/browser-recordings`, `kind: "video"`, `entry:
  "recording.webm"`, título «Browser recording · <conv8>», `sourceVersion` por hash de
  frames+metadata. El visor lo reproduce con `<video controls>`.
- El colector también funciona cuando agy corre en un nodo (§2.4).

### 2.4 Nodos: el artifact viaja al principal

En sesiones de nodo, el runtime y su brain están en el nodo (laptop), pero quienes
miran el chat/galería/visor son los clientes del hub principal:

- El nodo captura en su almacén local (versión `vN` por artifact, con `nodeId`), pero
  **no** emite el `SessionEvent` `artifact` ni `artifact.changed` para clientes: no
  habría que duplicar la mini card (el `session.event` del nodo se reenvía por el bus
  del nodo, §2; si el nodo emitiera el evento `artifact` llegaría al principal antes de
  que exista la copia). En su lugar encola un **offer** `artifact.pushed` pequeño
  (solo metadatos, sin archivos): `{transferId, nodeId, nodeEpoch, projectDir,
  sessionId, source, sourceId, title, subtitle?, kind, entry, sourceUrl?, nodeVersion:
  N, files: [{path, size, sha256}]}`. `nodeEpoch` es un id persistente del nodo que
  cambia si se reinstala o borra su estado (así un `nodeVersion` que vuelve a 1 no se
  confunde con el histórico).
- **Los archivos no van en un frame de bus.** El WebSocket de Bun corta con 1009 los
  frames de más de 16 MB por defecto (`maxPayloadLength`), y un video de 50 MB en
  base64 son ~67 MB; además un frame gigante bloquearía `session.event`, permisos y
  resultados mientras se transmite. El nodo manda los bytes en frames nuevos
  `artifact.chunk` por el mismo `/node`, cada uno con ≤ 1 MiB de bytes en base64
  (≈1.34 MiB de frame, muy lejos de 16 MB), con `{transferId, index, data}`. El
  principal responde `artifact.chunk.ack {transferId, index}` por chunk; el nodo
  mantiene una ventana pequeña (1–4 chunks) y una **cola de transferencia separada**
  de los frames interactivos: `node.bus`/`node.result` se envían siempre primero y la
  cola de chunks solo avanza cuando no hay frames interactivos pendientes / el socket
  está ocioso, así que los eventos de sesión y permisos se cuelan entre chunk y chunk.
  No se sube `maxPayloadLength`: el tope de frame no cambia.
- **El principal decide en la oferta, antes de pedir chunks.** Valida que `sessionId`
  pertenece a ese nodo (y sigue existiendo en el principal), que `files`/topes cuadran
  (20 MB normal, 50 MB video) y que la oferta es válida. Si la validación falla,
  contesta **`artifact.reject {transferId, reason}`**, que es terminal: el nodo marca
  ese pendiente como fallido, lo saca de la cola y sigue con el siguiente artifact
  (si la sesión sigue existiendo en el principal, este puede emitir
  `artifact_capture_error`; si la sesión se borró/archivó, solo rechaza). Un rechazo
  nunca bloquea a los pendientes posteriores. Si el `nodeEpoch` es el actual y
  `nodeVersion ≤ maxNodeVersion` aplicado para `(nodeId, nodeEpoch, projectDir,
  name)`, contesta `artifact.ack {transferId, already: true}` sin transferir nada y el
  nodo limpia el pendiente (ack perdido: el reintento se resuelve en la oferta y la vN
  siguiente entra). Si pasa el filtro, responde `artifact.accept {transferId,
  nextIndex}` y el nodo empieza a mandar chunks desde `nextIndex`.
- **Serialización por artifact y revalidación al completar.** El nodo envía las
  ofertas de un mismo artifact en orden y **espera el ack/reject final de la vN antes
  de ofrecer la vN+1** (no las manda en paralelo). Aun así, al completar la
  transferencia el principal vuelve a comprobar que `nodeVersion > maxNodeVersion`
  aplicado; si mientras tanto ya entró una versión mayor, responde `artifact.ack
  {transferId, already: true}`, borra el staging y no ingiere ni emite card.
- **Transferencia y staging persistente.** El principal escribe los chunks en un
  staging persistente por `(nodeId, transferId)` guardando el mayor índice recibido;
  si llega un corte a mitad, el staging y sus acks se conservan. Al reconectar, el
  nodo re-ofrece la misma versión (`transferId` estable para la versión pendiente) y el
  principal responde `nextIndex = último chunk ack + 1`; el nodo continúa desde ahí sin
  reenviar lo ya ack. Si el staging ya no existe (limpieza o TTL de **24 h** sin
  actividad) o falla el sha256 del conjunto, el principal responde `nextIndex: 0`,
  borra el staging y el nodo reinicia desde el chunk 0 (los acks del intento viejo
  dejan de valer). Cada versión admite como máximo **2 reinicios desde 0**; si vuelve
  a fallar el sha256/la transferencia, el principal responde `artifact.reject
  {transferId, reason}`, el nodo descarta el pendiente y no reintenta en bucle (y el
  principal puede emitir `artifact_capture_error` si la sesión existe). Al completar y
  verificar tamaño/sha256, el principal ingiere atómico en
  `~/.potion/node-artifacts/<nodeId>/<hash projectDir>/`, borra el staging y **recién
  entonces** emite `artifact.changed` y el `SessionEvent` `artifact`, que persiste en
  su propio `EventRepository` (el replay y la mini card salen una sola vez y siempre
  con el artifact ya disponible para el visor). El nodo no persiste ese evento de
  sesión.
- **Orden e idempotencia**: la clave de push es `(nodeId, nodeEpoch, projectDir, name,
  nodeVersion)` — el `vN` monótono del nodo (el `name` es estable por `sourceId`, §2).
  El principal guarda por artifact la última clave/`nodeVersion` aplicada para ese
  `nodeEpoch`; acepta solo `nodeVersion > maxNodeVersion` de la época actual (una
  época nueva empieza en 0 y no se compara con la anterior) y asigna su siguiente
  versión local guardando `nodeVersion` y `nodeEpoch` en `ArtifactVersion`. Un
  reintento de v2 después de aplicar v3 se responde con `artifact.ack {already: true}`
  en la oferta (no crea v4 ni otra card, no sube chunks); A→B→A en el nodo es v3 > v2
  y sí entra aunque el hash A se hubiera visto en v1 (no se deduplica por hash
  histórico). Tras ingerir, el principal manda un ack final `artifact.ack {transferId}`
  y el nodo limpia el pendiente; si el nodo está desconectado cuando captura, guarda
  el artifact en su store y reenvía los pendientes en orden al reconectar (si no hay
  ack, reintenta la oferta; un reject también saca el pendiente de la cola; el orden
  por `nodeVersion` y el ack `already` evitan duplicados y bucles).
- `artifacts.list`, `artifact.link`, `artifact.thumbnail` y `artifact.open`/`view`
  aceptan `nodeId?` además de `projectDir`/`name`; `Artifact` lleva `nodeId?`. La
  identidad es `(nodeId, projectDir, name)`, así el mismo `projectDir` en el principal y
  en un nodo (o en dos nodos) no colisiona; la raíz física y los `key`/tags de cliente
  incluyen el nodo (`artifact_card:<nodeId>/<carpeta>/<nombre>` cuando hay nodo,
  `artifact_card:<carpeta>/<nombre>` en local). El `projectDir` del artifact es el del
  nodo y la task/galería lo muestra con su carpeta y nodo como hoy.
- Los artifacts `publish` de nodos no existen hoy (el hubTools no está en sesiones de
  nodo); esta vía cubre los de runtime.

### 3. Chat: evento `artifact` y mini card

`SessionEvent` gana un tipo persistido `artifact`:

```ts
{ kind: "artifact", action: "published" | "updated",
  artifact: { nodeId?, projectDir, name, title, subtitle?, latest, source, kind },
  toolUseId?: string }
// o, si la captura falla tras un tool exitoso:
{ kind: "artifact", error: string, source?: Source, toolUseId?: string }
```

Se emite desde `ArtifactIngestor` cuando hay sesión en el hub principal (y se guarda
en el log del principal, así que el replay del chat enseña lo mismo); en un nodo no se
emite: lo emite el principal al ingerir `artifact.pushed` (§2.4). La web dibuja:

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

- La galería sigue en `/gallery` con `artifact_card:<carpeta>/<nombre>` (en artifacts de
  nodo, `artifact_card:<nodeId>/<carpeta>/<nombre>` para no chocar). Las tasks
  de runtime llevan además una insignia `artifact_source` con su fuente
  (`opencode`, `Antigravity`, `Claude Code`); las publicadas con `artifact_publish`
  se quedan como están. El subtítulo sigue «vN · <carpeta> · <hace…>» y, si el
  artifact tiene `subtitle`, se muestra bajo el título.
- Vista previa: HTML (`page`) = captura Chromium actual; `image` = la propia imagen
  por enlace firmado; `markdown`, `video` y `link` = «No preview yet» (salvo que en el
  futuro se genere poster; no en esta task).
- Visor (`artifact_viewer`), por `kind`:
  - `page`: el `<iframe sandbox>` actual (`artifact_screen`).
  - `markdown`: `artifact_markdown` con el renderizador Markdown de la web, ampliado
    con imágenes `![alt](ruta)` resueltas contra el enlace firmado del artifact (para
    los assets copiados de Antigravity); enlaces fuera con `rel=noreferrer`, sin HTML
    crudo, sin iframe.
  - `image`: `artifact_image` con `<img>` apuntando al enlace firmado.
  - `video`: `artifact_video` con `<video controls>` apuntando al enlace firmado
    (el route del hub ya sirve `Range` vía respuesta de archivo).
  - `link`: `artifact_external` genérico con «This artifact is hosted outside Potion.»
    y botón `artifact_open_external` «Open externally» que abre `sourceUrl` (validada
    http(s)) en pestaña nueva; sirve igual para Claude que para un proveedor no local
    de opencode. Sin `artifact_open_in_browser`.
- `artifact.link` sirve `page`/`markdown`/`image`/`video` con la misma firma y CSP (los
  archivos copiados dentro de `v<N>`; `markdown` con `text/markdown; charset=utf-8`,
  imágenes/video con su `Content-Type`). `artifact.open`/`artifact.view` siguen para
  artifacts locales (incluidos los copiados de un nodo, con `nodeId?`);
  `artifact.thumbnail` devuelve `null` para `markdown`/`video`/`link` (y para `image`
  la web usa el enlace).
- El panel del agente («Outputs») ya filtra por `sessionId` en las versiones; los
  artifacts ingeridos con `sessionId` aparecen solos (`agent_output_<nombre>`), sin
  cambios de contrato.
- La cabecera del visor y la task muestran la insignia de fuente; los textos de
  UI y test tags están en `docs/features/artifacts.md`.

### 5. Seguridad

- Copiar solo desde raíces reconocidas: las rutas locales declaradas por el tool
  `Artifact` dentro del proyecto/scratchpad de la sesión; el mapa `files` de opencode;
  la carpeta `brain/<conversation-id>/` y `browser_recordings/<conversation-id>/` de
  Antigravity (archivos regulares, sin seguir enlaces fuera de la raíz); validación de
  `..` y rutas absolutas. Límite de 20 MB por versión (50 MB para video). Los pushes de
  nodo se validan igual y solo para sesiones de ese nodo.
- Los artifacts siguen siendo contenido no confiable: HTML en iframe sandbox sin
  `allow-same-origin`, `connect-src 'none'`, `form-action 'none'` y
  `frame-ancestors 'self'` (lo que ya hace `ArtifactLinks`); Markdown sin HTML crudo;
  `sourceUrl` de `link` validada http(s) y nunca se carga en iframe; `ffmpeg` se
  invoca por argv sin shell.
- Nunca se escribe en los almacenes de los runtimes. Claude no se descarga de
  claude.ai ni se reenvían credenciales.

## Consecuencias

- Protocolo y almacén ganan campos opcionales retrocompatibles (`nodeId`, `nodeEpoch`,
  `source`, `kind`, `subtitle`, `sourceId`, `sourceUrl`,
  `ArtifactVersion.sourceVersion/contentHash/nodeVersion/nodeEpoch`) y un
  `SessionEvent` nuevo `artifact`; `artifacts.list` y `artifact.*` aceptan `nodeId?`; los clientes viejos ignoran el evento nuevo y ven
  los artifacts de runtime como artifacts normales en `artifacts.list` (y los de nodo
  solo si lo pasan; un cliente viejo no los pide).
- Los artifacts de runtime se ven en Potion sin depender del runtime: Claude copia su
  HTML/MD local (limitación: sin capacidades de servidor de claude.ai), opencode copia
  `input.files` del proveedor local, Antigravity copia documentos/imágenes y codifica
  grabaciones, y los nodos empujan la copia al principal.
- El dedupe compara solo con la última versión: A→B→A versiona, contenido nuevo con la
  misma `sourceVersion` no se pierde, y los `link` versionan por evento del runtime.
- Los nombres son legibles (`charts`, `task`, `release-notes`) y estables por
  `sourceId`; los títulos de Antigravity salen del primer encabezado + resumen.
- Riesgo de ruido en galería por muchas imágenes/versiones de `task.md`: se agrupa por
  turno y se deduplica; los `artifact_publish` siguen con su flujo actual.
- Tests: fixtures nuevos de stream de Claude/opencode, brain temporal de Antigravity
  (con imágenes enlazadas y grabación), push de nodo y seed web; se actualizan los
  textos de galería vacía/cabecera.
- En sesiones de nodo el visor funciona con el nodo apagado una vez sincronizado; la
  sincronización de artifacts existentes anteriores al cambio no se backfillea. Los
  tags de artifacts de nodo llevan `nodeId` para no chocar con el mismo nombre/ruta
  local (`artifact_card:<nodeId>/<carpeta>/<nombre>`); los locales conservan
  `artifact_card:<carpeta>/<nombre>`.

## Fuera de esta versión

- Reproductor interactivo con highlights de las grabaciones de Antigravity: se
  convierte la grabación a video y se reproduce lineal con `<video>`; los `highlights`
  se guardan como metadato, no se navegan.
- Borrar o marcar obsoletos en Potion cuando el runtime borra un artifact
  (`artifact_delete` de opencode, borrado de archivos del brain); la copia de Potion
  se conserva.
- Descargar las páginas privadas de claude.ai o sincronizar sus comentarios/datos
  (`ArtifactComments`, `ArtifactData`, `ArtifactCheck`); de Claude se copia el origen
  local y se guarda la URL como referencia.
- Proveedores remotos/plugins de opencode más allá de `local` (se registran como `link`
  si traen URL http(s)).
- Ver versiones viejas de un artifact (sigue fuera desde 0042) y artifacts de
  conversaciones que nunca pasaron por una sesión de Potion.
