# 0051 · Contexto del agente: capacidades, cliente de origen, voz y adjuntos

**Estado:** aceptada · 2026-12-05

## Contexto

El agente de Potion sabe poco de su situación:

- El prompt solo lista los nombres de las herramientas del hub (`hub/src/personas/prompt-composer.ts:17`). No dice para qué sirve cada una: el agente tiene que leer treinta descripciones MCP o adivinar. Además, la lista se escribe a mano en el compositor y puede quedarse atrás del registro real.
- `client.presence` solo guarda si la app está en primer plano, para el push (`hub/src/api/presence.ts`). El agente no sabe si le habla Android o el escritorio, ni si el usuario está mirando.
- El dictado no existe. Cuando llegue, el agente tiene que saber que el texto viene de voz y no de teclado; si no, contesta como si le hubieran escrito.
- El «+» del compositor solo avisa de que llegará pronto (decisión 0016). No hay adjuntos, aunque el agente puede leer archivos si se los damos.

Esta es la primera tarjeta de la feature «contexto del agente»: define las cuatro piezas y su contrato. Es solo documentación; el código va en las tarjetas de implementación.

## Decisión

### 1. Mapa de capacidades generado desde el registro

- Cada herramienta del hub declara, junto a su definición (`ToolDef`), un **grupo** y una **pista de una línea**:
  - `group`: uno de `usuario`, `coordinar`, `equipo`, `memoria`, `buscar`.
  - `hint`: frase corta (≤ 6 palabras) que dice para qué sirve, no cómo se llama.
- Los grupos, su orden y su etiqueta viven una sola vez en `hub/src/coordinator/tool-groups.ts`; el prompt no los escribe a mano.
- `HubToolset.forSession` devuelve las herramientas con su grupo y pista (`HubToolInfo`). `composePersonaPrompt` recibe esas capacidades, no una lista de nombres, y dibuja una sección corta:

  ```
  # Herramientas de Potion
  Tienes herramientas del hub (mcp__potion__). Úsalas por lo que sirven:
  - Hablar con el usuario: clarify (pregunta y espera), ...
  - Coordinar el trabajo: ...
  ```

  - Solo aparecen las herramientas que esa sesión tiene (rol + universales `clarify` + `progress`/`step`). Nada de prometer lo que no hay.
  - El navegador (`browser`) no es una herramienta del hub: es un MCP externo. Declara su grupo y pista junto a `hub/src/browser/browser-mcp.ts` y entra en el mapa cuando el rol lo tiene.
  - Los runtimes sin herramientas del hub (opencode, agy) y las sesiones sueltas no reciben la sección, como hoy.
- La sección `# Progreso y subagentes` se queda: el mapa dice que existen `progress`/`step`; esa sección explica cuándo usarlas.
- No hay herramienta `push`: el push es un evento del hub, no una capacidad del agente. El mapa no inventa herramientas; si algún día se añade `notify`, entra en `usuario`.
- Un test comprueba que **toda** herramienta del catálogo tiene grupo y pista, que los grupos son los declarados y que el prompt de un rol solo nombra sus herramientas. Sin esto, el mapa se queda obsoleto en silencio.

**Grupos y pistas (borrador normativo):**

| Grupo | Etiqueta | Herramientas (pista) |
|---|---|---|
| `usuario` | Hablar con el usuario | `clarify` (pregunta y espera), `artifact_publish` (publica una página), `browser` (navegador compartido), `progress` (plan y fase), `step` (pasos del subagente) |
| `coordinar` | Coordinar el trabajo | `board_get` (lee tarjetas), `card_create` (crea), `card_move` (mueve), `card_assign` (asigna), `card_comment` (comenta), `evidence_attach` (adjunta evidencia), `harness_run` (prueba gates), `harness_save` (guarda gates), `card_review` (pide revisión), `verdict_submit` (da veredicto), `sessions_list` (tus sesiones), `session_start` (lanza), `session_send` (habla), `session_status` (estado), `session_stop` (detiene) |
| `equipo` | Equipo | `personas_list` (lista), `persona_get` (lee), `persona_save` (edita), `persona_permissions` (permisos), `eval_run` (evalúa soul), `routines_list` (lista), `routine_save` (crea/edita), `routine_delete` (borra), `routine_run` (lanza) |
| `memoria` | Memoria | `memory_write` (tu MEMORY.md), `user_profile_write` (USER.md) |
| `buscar` | Buscar en la web | `web_search` (busca) |

### 2. Cliente de origen en cada turno

- El `hello` gana un campo opcional `client: "android" | "desktop"`. La app lo manda al conectar (no hace falta un mensaje nuevo); `client.presence` sigue igual, solo primer plano.
- `Presence` guarda por conexión `{ foreground, client? }`. El **borde** (el ws-server que atiende al cliente) calcula `origin: { client, foreground }`. `origin` no es un campo de cliente: si un cliente lo manda en el payload, el borde lo sobrescribe con el de su conexión. Se mantiene `foreground` porque el hub ya lo sabe y porque un mensaje encolado puede salir en segundo plano; al escribir, el emisor casi siempre está en primer plano, así que la parte útil de la línea es el cliente, no el estado.
- Si la sesión vive en un nodo, el principal reenvía el payload con el `origin` ya calculado por el **canal autenticado de nodos** (`node.call`). El nodo no tiene una conexión de cliente para esa petición: su `node.call` despacha con el payload y **confía** en ese `origin`; no lo recalcula ni lo descarta. Si el nodo atendiera una conexión de cliente propia, su borde lo recalcularía igual. Un `origin` que mande un cliente por `/ws` no llega al nodo: el borde lo reemplaza antes.
- El hub dueño de la sesión (el principal si la sesión es suya; el nodo si es del nodo) antepone al texto que recibe el runtime una línea de contexto:
  - `[desde: Android, en primer plano]`
  - `[desde: Escritorio, en segundo plano]`
  - con dictado: `[desde: Android, en primer plano · dictado]`
- El texto original se guarda tal cual en el evento `user_message`; la línea solo va al prompt del turno. El evento gana `origin?` (para historial y depuración) y `source?` (voz).
- Sin `hello.client` (cliente viejo o herramienta interna como `questions`), no hay línea. No se inventa «desconocido».
- Lo que viaja en el payload es `origin`; cada hub dueño compone la línea. El principal no la compone si la sesión es del nodo, para no duplicarla.

### 3. Voz transcrita en el dispositivo

- **Nada de audio por el protocolo.** El hub no recibe ni guarda audio; solo texto. La transcripción ocurre en el cliente.
- El compositor gana un botón de micrófono (`composer_mic`) con pulsar-y-hablar: se mantiene pulsado, se habla, se suelta; el texto final se inserta en el compositor. Sirve igual en Android y GPUI.
- `session.start`/`session.send`/`session.interrupt` ganan `source?: "typed" | "voice"` (por defecto `typed`). Con `voice`, el hub añade `[dictado]` a la línea de contexto y el evento `user_message` lo marca; el transcript muestra un icono de micrófono en el mensaje (`message_dictated`). El hub no juzga la calidad de la transcripción: solo marca el origen.
- **Android (API 31+):** `SpeechRecognizer.createOnDeviceSpeechRecognizer(context)`, solo tras comprobar `SpeechRecognizer.isOnDeviceRecognitionAvailable(context)`. Ese constructor **fuerza** el reconocimiento en el dispositivo; no hay fallback a la nube. `EXTRA_PREFER_OFFLINE` no basta: es una preferencia y el reconocedor de Google puede usar la red. Permiso `RECORD_AUDIO`. Si la API es < 31 o no hay reconocimiento on-device, se avisa (`voice_unavailable`) y **no se inicia la captura**; el usuario escribe. Si niega el permiso, `voice_permission_denied` con un acceso a Ajustes. Resultados parciales en el compositor; el texto final se inserta donde estaba el cursor.
- **GPUI en Linux (propuesta, a validar en su tarjeta):** *(superada por 0054: no hay cliente GPUI; el dictado de escritorio es un comando nativo Tauri que invoca whisper.cpp, mismo modelo y misma privacidad)*
  - Captura con `cpal` a 16 kHz mono (ALSA/PipeWire). Push-to-talk evita VAD y recorte de frases.
  - Transcripción local con `whisper.cpp` vía `whisper-rs`. Modelo multilingüe cuantizado por defecto (`ggml-base-q5_1.bin`, ~57 MB), descargado la primera vez con URL fija y SHA256 a `~/.potion/models/whisper/`; el usuario puede elegir `small` en Ajustes. CPU; ~1–2 s por 10 s de audio en un portátil moderno.
  - Si no hay micrófono, el modelo no está y no se puede descargar, o falla la transcripción: `voice_unavailable` con el motivo y reintento. El audio se descarta al terminar; no se escribe a disco ni sale de la máquina.
  - Alternativas descartadas: Web Speech API (GPUI no tiene webview), reconocimiento del escritorio (Linux no tiene API estándar), Vosk (válido, pero whisper.cpp da mejor precisión multilingüe con bindings Rust simples), nube (prohibido por la decisión del usuario).
- La app muestra cada botón si su capacidad está en `welcome.capabilities` (`"voice"` para el micrófono, `"attachments"` para el «+»); no compara la versión del producto con la del protocolo. `protocolVersion` es la del protocolo y `potionVersion` la del producto. Un hub viejo no manda `capabilities` y no aparece ninguno.

### 4. Adjuntos desde el compositor

- **Qué se acepta:**

| Tipo | Formatos | Límite por archivo |
|---|---|---|
| Imagen | PNG, JPEG, WebP, GIF | 10 MB |
| PDF | PDF | 20 MB |
| Texto/código | texto UTF-8 (extensiones de texto y código) | 2 MB |
| Por mensaje | — | 8 archivos, 40 MB en total |

  - Se rechazan SVG (puede llevar scripts), binarios, ejecutables, archivos comprimidos y tipos desconocidos (`attach_unsupported`). La app valida antes de subir; el hub valida otra vez.
  - El límite total y el número de archivos evitan llenar el contexto y el disco.
- **Transporte:** `POST /attachments` (multipart, un archivo por petición) con `Authorization: Bearer <token>`, el mismo token del WebSocket. No va por el WS: un base64 en un mensaje JSON engorda un 33 % y bloquea el canal de eventos. La petición lleva **`sessionId` o `draftId`** (exactamente uno) y, con `draftId`, opcionalmente `projectDir`. Responde `{ id, draftId?, sessionId?, name, mime, size, kind }`.
  - **Sesión existente:** `sessionId`; el hub valida que la sesión existe y no está en un nodo, y deriva la carpeta del **registro de la sesión**, nunca de un `projectDir` del cliente. Guarda en `<record.projectDir>/.potion/attachments/<sessionId>/<id>.<ext>` y `<id>.json`. Si la sesión corre en un worktree, `record.projectDir` es el worktree y la ruta queda dentro de su cwd.
  - **Chat nuevo (sin sesión):** `draftId` (UUID que crea el compositor al abrirse) y, si el usuario eligió carpeta, `projectDir`. El hub guarda en `<projectDir>/.potion/attachments/drafts/<draftId>/` o, sin carpeta, en `~/.potion/attachments/drafts/<draftId>/`. `session.start` lleva `attachments: string[]` y `draftId`; el hub valida que los ids son de ese draft, crea la sesión y **mueve** los archivos a `<record.projectDir>/.potion/attachments/<sessionId>/` antes de lanzar el runtime. Así el cwd real manda y «No environment» también funciona.
  - **Limpieza:** los drafts sin usar se borran a las 24 h (al arrancar el hub o al crear otro draft). Las sesiones no se limpian en esta entrega.
  - Un `id` es un UUID; el nombre se sanea (basename, sin `..`, sin caracteres de control) y el archivo se crea sin seguir enlaces (`wx`). La ruta se sirve solo al agente; el cliente no la necesita.
  - Se sube al elegir el archivo, con progreso; el envío espera a que terminen las subidas. Un fallo deja el chip con `attach_error_<n>` y reintento.
- **Envío:** `session.start`/`session.send` ganan `attachments?: string[]` (ids de subida); `session.start` además `draftId?`. El hub los resuelve contra la sesión (o contra el draft y los mueve) y rechaza ids ajenos o inexistentes antes de arrancar el turno. **`session.interrupt` no lleva adjuntos:** es «para y di esto»; para adjuntar mientras el agente trabaja se usa `session.send` con `steer` o `queue`. El evento `user_message` gana `attachments?: { id, name, mime, size, kind }[]`.
- **Cwd:** el agente recibe una ruta absoluta dentro de su cwd real (`record.projectDir`, que en una persona con worktree es el worktree), así que `Read` la alcanza sin `additionalDirectories`. No se guarda en la carpeta de la tarjeta ni en la del proyecto si la sesión vive en otro sitio.
- **Cómo lo recibe el agente:**
  - **Claude:** las imágenes van como bloques de imagen (`{ type: "image", source: { type: "base64", ... } }`); el texto/código ≤ 64 KB va como bloque de texto con una cabecera; PDF y texto mayor van como ruta absoluta con una nota `[adjunto: <ruta>]` para que el agente los lea con `Read`. El texto del usuario va primero.
  - **opencode y agy:** no hay bloques; se añaden líneas `[adjunto: <ruta>]` al mensaje. El agente lee la ruta con sus herramientas. Si su modelo no lee imágenes, lo dirá; no se finge que las ve.
  - La interfaz habla de «archivos adjuntos», no de «imágenes»: un PDF o un `.ts` son ciudadanos de primera.
- **Transcript:** el mensaje del usuario muestra chips (`message_attachment_<n>`) con nombre y tamaño; las imágenes, miniatura si el cliente aún tiene el archivo local. Tras un replay, chip con icono. No hay visor ni descarga en esta entrega.
- **Nodos:** los adjuntos solo existen en sesiones que corren en la máquina a la que el cliente sube (el hub principal). En una sesión de un nodo, el «+» se desactiva con `attach_node_unsupported`; el hub rechaza la subida con `sessionId` de una sesión de nodo y rechaza `session.start`/`session.send` con `attachments` y `nodeId` (el archivo tendría que estar en el nodo). La voz sí funciona en nodos porque solo manda texto. Mover archivos a un nodo queda para otra tarjeta.
- **Un solo compositor para «+» y micrófono.** Los dos viven en la misma fila de acciones, a la izquierda del texto: mismo botón de 32 px, mismo espaciado y las mismas reglas de deshabilitado (sesión en cola, sin conexión). El «+» abre el selector; el micrófono empieza el dictado. Los chips de adjuntos y el estado de grabación ocupan la misma banda encima de la fila: no hay dos compositores, dos hojas ni dos estados paralelos. El botón de enviar se habilita con texto o con adjuntos. Cada botón se oculta si su capacidad no está en `welcome.capabilities`; con un hub viejo no aparece ninguno.

### 5. Protocolo y compatibilidad

- `PROTOCOL_VERSION` sube a **0.38.0**. Cambios, todos aditivos:
  - `hello { token, lastSeq?, client? }`.
  - `welcome` gana `protocolVersion` y `capabilities?: ("voice" | "attachments")[]`; `hubVersion` se queda por compatibilidad (hoy lleva `PROTOCOL_VERSION`, pero el nombre engaña) y `potionVersion` es la versión del producto.
  - `session.start`: `source?`, `attachments?`, `draftId?`, `origin?`.
  - `session.send`: `source?`, `attachments?`, `origin?`.
  - `session.interrupt`: `source?`, `origin?`; **sin `attachments`**.
  - `user_message`: `source?`, `origin?`, `attachments?`.
  - Ruta HTTP `POST /attachments` con `sessionId` o `draftId`, y `projectDir?` con `draftId`.
- **Cliente viejo con hub nuevo:** no manda `client`, `source`, `attachments` ni `draftId`; todo sigue como hoy (sin línea de origen, sin marca de dictado, sin adjuntos). El hub no falla por campos ausentes.
- **Cliente nuevo con hub viejo:** el `client` extra en `hello` lo ignora el hub (zod descarta claves desconocidas). Como el `welcome` viejo no trae `capabilities`, el cliente oculta micrófono y «+»; no compara versiones. No se rompe nada.
- **Nodo viejo con principal nuevo:** el principal reenvía `origin` en el `node.call`; un nodo viejo lo ignora y no añade la línea (degradación, no error). Un nodo nuevo con principal viejo no recibe `origin`; no añade nada.
- Los esquemas zod, `bun run schema`, `protocol/schema/*.json` y los fixtures se actualizan en las tarjetas de implementación; esta decisión define el contrato, no los archivos generados.
- SPEC §14 se actualiza cuando aterrice el código; aquí queda el detalle.

## Consecuencias

- El prompt crece unas cinco líneas, acotadas a las herramientas de la sesión; un test impide que el mapa se desincronice.
- El origen es una etiqueta que el cliente declara, no una identidad autenticada: sirve para que el agente adapte el tono, no para seguridad.
- La voz añade una dependencia de audio y un modelo de ~57 MB en GPUI; en Android solo está en API 31+ con reconocimiento on-device (no hay fallback a la nube). Nada de audio sale del dispositivo.
- Los adjuntos ocupan disco bajo el cwd real de la sesión (worktree incluido); los drafts se limpian a las 24 h y las sesiones no. Las sesiones de nodo no los soportan. Las imágenes a opencode/agy son una ruta, no un bloque: si el modelo no lee imágenes, no las verá.
- El emisor casi siempre está en primer plano; `foreground` es secundario en la línea de origen. Lo que de verdad cambia el contexto es el cliente (Android/Escritorio) y si es dictado.
- Los clientes viejos siguen funcionando; las funciones nuevas aparecen solo con hub y cliente nuevos.

## Fuera de esta versión

- Enseñar el origen en el transcript (badge «Android»/«Escritorio»). El hub lo guarda; la UI no lo pinta.
- Adjuntos en sesiones de nodo; visor o descarga de adjuntos; miniaturas tras reiniciar la app.
- Adjuntos en `session.interrupt`: para adjuntar mientras el agente trabaja se usa `session.send` con `steer` o `queue`.
- Dictado en Android < 12 o en dispositivos sin reconocimiento on-device: se avisa y no se captura.
- Voz en streaming (transcripción mientras se habla) en GPUI: push-to-talk y transcripción al soltar.
- Elegir idioma a mano, vocabulario, puntuación o corrección; audio como mensaje (el hub nunca recibe audio).
- Limpieza automática de adjuntos y política de retención.
- `notify`/push como herramienta del agente (hoy el push es un evento, no una herramienta).
