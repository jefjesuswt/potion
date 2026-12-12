# Feature: contexto del agente

> Decisión: `docs/decisions/0051-contexto-del-agente.md`. Lo usan los verificadores (skill `verify-feature`). Los estados se cumplen en Android y GPUI; donde una parte solo aplica a una plataforma, se dice en la fila.

## Propósito

Que el agente sepa qué puede hacer, desde qué cliente le hablan, si el texto es dictado y qué archivos acompañan al mensaje; y que el usuario pueda dictar y adjuntar desde el mismo compositor, con un solo diseño para el «+» y el micrófono, sin que el audio salga de su dispositivo.

## Archivos

- Hub, capacidades: `hub/src/coordinator/tool-groups.ts` (nuevo), `hub/src/coordinator/hub-toolset.ts`, `hub/src/personas/prompt-composer.ts`, `hub/src/sessions/launch-spec.ts`, `hub/src/browser/browser-mcp.ts`.
- Hub, origen: `hub/src/api/presence.ts`, `hub/src/api/ws-server.ts`, `hub/src/sessions/session-service.ts`, `hub/src/sessions/launch-spec.ts`, `hub/src/protocol/client-messages.ts`, `hub/src/protocol/hub-messages.ts` (`welcome`), `hub/src/protocol/session-event.ts`, `hub/src/nodes/node-forwarder.ts`, `hub/src/nodes/node-channel.ts`.
- Hub, adjuntos: `hub/src/attachments/` (nuevo: store, drafts y ruta HTTP), `hub/src/runtime/agent-runtime.ts`, `hub/src/runtime/claude/claude-runtime.ts`, `hub/src/runtime/opencode/opencode-runtime.ts`, `hub/src/runtime/agy/agy-runtime.ts`, `hub/src/protocol/client-messages.ts`, `hub/src/sessions/session-service.ts`.
- Android/Compose: `app/androidApp/.../bridge/DictationBridge.kt` (push-to-talk del puente), `app/ui/.../chat/Composer.kt`, `app/ui/.../chat/VoiceInput.kt` (nuevo), `app/ui/.../chat/AttachmentChips.kt` (nuevo), `app/ui/.../chat/AttachmentsState.kt` (nuevo: borrador y subidas), `app/ui/.../chat/AttachmentPicker.kt` (nuevo: selector nativo por plataforma), `app/ui/.../chat/MessageAttachments.kt` (nuevo), `app/shared/.../client/HubClient.kt`, `app/shared/.../protocol/Requests.kt`, `app/shared/.../protocol/Attachments.kt` (nuevo: tipos, límites y validación), `app/shared/.../data/AttachmentRepository.kt` (nuevo: `POST /attachments`), `app/androidApp/.../voice/SystemVoiceRecognizer.kt` (nuevo: `createOnDeviceSpeechRecognizer`).
- GPUI: `gpui/src/ui/chat/composer.rs`, `gpui/src/ui/chat/voice.rs` (nuevo), `gpui/src/ui/chat/attachments.rs` (nuevo), `gpui/src/client/ws.rs`, `gpui/src/protocol/requests.rs`, `gpui/src/voice/` (nuevo: `cpal` + `whisper-rs`).
- Fixtures: `protocol/examples/turn-context.json` y `protocol/examples/user-message-attachments.json` (nuevos, si el contrato los pide).
- Tests: `hub/test/prompt-composer.test.ts`, `hub/test/turn-context.test.ts`, `hub/test/attachments.test.ts`, `hub/test/node-forwarder.test.ts`, y los tests de vista de cada cliente.

## Datos de prueba

- Una sesión de una persona con rol `worker` (herramientas del hub) y otra con runtime `opencode` (sin herramientas del hub).
- Dos clientes conectados: Android y GPUI; uno en primer plano y el otro en segundo plano.
- Texto dictado: «revisa el feature map» (es) y «check the feature map» (en).
- Archivos: `captura.png` (1,2 MB), `informe.pdf` (3 MB), `notas.md` (4 KB), `datos.txt` (1 MB), `imagen.svg` (rechazada), `paquete.zip` (rechazado), `grande.png` (11 MB, rechazada por el límite de imagen) y `muchos` (9 archivos, rechazado por cantidad).
- Un chat nuevo sin sesión, con `draftId`, para adjuntar antes del `session.start`.
- Una sesión de una persona en su worktree (`~/.potion/worktrees/...`) y otra en un nodo emparejado.
- Un Android API 30 (o sin reconocimiento on-device) y un Android API 31+ con reconocimiento on-device.

## Protocolo

- `hello { token, lastSeq?, client?: "android" | "desktop" }`.
- `welcome` añade `protocolVersion` y `capabilities?: ("voice" | "attachments")[]`; `hubVersion` se queda por compatibilidad y `potionVersion` es la del producto. La UI usa `capabilities`, no compara versiones.
- `session.start`: `{ ..., source?: "typed" | "voice", attachments?: string[], draftId?, origin?: { client, foreground } }`.
- `session.send`: `{ ..., source?: "typed" | "voice", attachments?: string[], origin?: { client, foreground } }`.
- `session.interrupt`: `{ ..., source?, origin? }`; **no lleva `attachments`** (para adjuntar mientras el agente trabaja se usa `session.send` con `steer` o `queue`).
- `origin` lo calcula el borde desde la conexión; el cliente no lo manda. En un nodo llega por `node.call` y el nodo lo usa tal cual.
- `user_message`: `{ kind, text, mode, source?, origin?, attachments?: [{ id, name, mime, size, kind }] }`.
- `POST /attachments` (multipart, un archivo; `Authorization: Bearer <token>`): `sessionId` o `draftId` (exactamente uno), `projectDir?` con `draftId`. Responde `{ id, draftId?, sessionId?, name, mime, size, kind }`.
- `PROTOCOL_VERSION` 0.38.0. Todos los cambios son aditivos: ver la matriz de compatibilidad de la decisión.

## Mapa de capacidades

El prompt de una sesión con herramientas del hub incluye una sección generada desde el registro, nunca escrita a mano. Orden y etiquetas:

| Grupo | Etiqueta | Herramientas (pista) |
|---|---|---|
| `usuario` | Hablar con el usuario | `clarify` (pregunta y espera), `artifact_publish` (publica una página), `browser` (navegador compartido), `progress` (plan y fase), `step` (pasos del subagente) |
| `coordinar` | Coordinar el trabajo | `board_get` (lee tarjetas), `card_create` (crea), `card_move` (mueve), `card_assign` (asigna), `card_comment` (comenta), `evidence_attach` (adjunta evidencia), `harness_run` (prueba gates), `harness_save` (guarda gates), `card_review` (pide revisión), `verdict_submit` (da veredicto), `sessions_list` (tus sesiones), `session_start` (lanza), `session_send` (habla), `session_status` (estado), `session_stop` (detiene) |
| `equipo` | Equipo | `personas_list` (lista), `persona_get` (lee), `persona_save` (edita), `persona_permissions` (permisos), `eval_run` (evalúa soul), `routines_list` (lista), `routine_save` (crea/edita), `routine_delete` (borra), `routine_run` (lanza) |
| `memoria` | Memoria | `memory_write` (tu MEMORY.md), `user_profile_write` (USER.md) |
| `buscar` | Buscar en la web | `web_search` (busca) |

- Solo aparecen las herramientas de la sesión. Un `worker` ve `board_get` y `harness_run`, pero no `harness_save` ni `session_start`.
- `browser` entra solo si el rol lo tiene; no es una herramienta del hub.
- `progress` y `step` siguen teniendo su sección de comportamiento (`# Progreso y subagentes`).
- Sin herramientas del hub (opencode, agy, sesión suelta) no hay sección.
- Si el catálogo gana una herramienta sin grupo o pista, el test falla: el mapa no se queda atrás.

## Mencionar tarjetas
El prompt de una sesión con herramientas del hub incluye además una línea fija: «Menciona las tarjetas como `card:<id>` (o su id corto de 8 hex) para que el usuario pueda abrirlas desde el chat.» Vale entre backticks de código en línea: la web pinta el chip igual (`chat.md` estados 5–10).

## Compositor compartido

El «+» y el micrófono son el mismo diseño, no dos features pegadas:

- Una sola fila de acciones debajo del texto, a la izquierda: `composer_attach` y `composer_mic`, botones del mismo tamaño y espaciado.
- Los chips de adjuntos (`composer_attachment_<n>`) y el estado de grabación/transcripción ocupan la misma banda encima de la fila; no hay otra hoja ni otro compositor.
- Las reglas de deshabilitado son compartidas: sesión en cola o sin conexión deshabilita los dos; sesión de nodo deshabilita solo el «+» (los adjuntos no cruzan al nodo, la voz sí porque es texto).
- El envío se habilita con texto o con adjuntos; el micrófono no cambia el modo de envío (steer/queue/stop sigue igual).
- Cada botón se muestra si su capacidad está en `welcome.capabilities`: `"voice"` para el micrófono y `"attachments"` para el «+». Con un hub viejo no aparece ninguno.

## Estados esperados

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Mapa del rol | Sesión de un `worker` con herramientas del hub | En el prompt: `# Herramientas de Potion` y solo los grupos que el worker tiene de verdad (`Hablar con el usuario`, `Coordinar el trabajo`, `Memoria`, `Buscar en la web`; `Equipo` no aparece porque el worker no tiene herramientas de ese grupo); solo las herramientas del worker. `—; test de hub` |
| 2 | Sin herramientas | Sesión `opencode`, `agy` o suelta | El prompt no contiene `# Herramientas de Potion`. `—; test de hub` |
| 3 | Registro completo | Añadir una herramienta al catálogo sin grupo o sin pista | El test de hub falla diciendo cuál falta. `—; test de hub` |
| 4 | Navegador en el mapa | Un rol con `browser` y otro sin él | Con navegador, `browser (navegador compartido)` dentro de `Hablar con el usuario`; sin él, no aparece. `—; test de hub` |
| 5 | Origen Android | `hello { client: "android" }` y enviar un mensaje en primer plano | El runtime recibe el texto empezando por `[desde: Android, en primer plano]`; el evento `user_message.text` sigue siendo el texto original. `—; test de hub` |
| 6 | Origen escritorio en segundo plano | `hello { client: "desktop" }`, `client.presence { foreground: false }` y enviar | El runtime recibe `[desde: Escritorio, en segundo plano]`. `—; test de hub` |
| 7 | Cliente viejo | `hello` sin `client` y enviar | No hay línea de origen; el texto llega tal cual. `—; test de hub` |
| 8 | Origen en cola | Sesión encolada por capacidad y mensaje con `client` | Al arrancar, el primer turno lleva la línea de origen que tenía el mensaje. `—; test de hub` |
| 9 | Origen en nodo | Sesión en un nodo y mensaje desde Android | El principal calcula `origin` y lo manda en `node.call`; el nodo lo usa tal cual y añade la línea una sola vez; el principal no la duplica. `—; test de hub` |
| 10 | Compositor con «+» y micrófono | `welcome.capabilities` incluye `voice` y `attachments` | `composer_attach` y `composer_mic` en la misma fila, con el mismo tamaño y espaciado; chips y estado de voz en la misma banda. |
| 11 | Permiso denegado (Android 31+) | Pulsar `composer_mic` y negar `RECORD_AUDIO` | `voice_permission_denied`: «Microphone permission is needed» y `voice_open_settings` («Open settings»); no se graba ni se envía audio. |
| 12 | Grabando | Mantener pulsado `composer_mic` | `voice_recording` con el tiempo o la onda; al soltar se detiene la captura. |
| 13 | Transcribiendo | Soltar tras hablar | `voice_transcribing`; al terminar, el texto aparece en el compositor en la posición del cursor. |
| 14 | Dictado enviado | Enviar el texto dictado | `session.send` con `source: "voice"`; el runtime recibe la línea con `· dictado`; el mensaje del usuario muestra `message_dictated` (icono de micrófono). `—; UI + test de hub` |
| 15 | Voz no disponible | Android < 31 o `isOnDeviceRecognitionAvailable` false; GPUI sin micrófono o con el modelo fallando | `voice_unavailable` con el motivo y «Reintentar»; no se inicia la captura y no se envía audio a ninguna parte. |
| 16 | Modelo de voz (GPUI) | Primer uso del micrófono en escritorio | `voice_model_download` con progreso; al terminar, el micrófono queda listo. Si falla la descarga, `voice_unavailable` con reintento. Solo GPUI. |
| 17 | Adjuntar | Pulsar `composer_attach` | Se abre el selector nativo de archivos; se pueden elegir varios. |
| 18 | Chips de adjuntos | Elegir `captura.png`, `informe.pdf` y `notas.md` | `composer_attachment_0`, `_1` y `_2` con nombre, tamaño e icono; la imagen con miniatura; cada chip con `composer_attachment_<n>_remove`. |
| 19 | Subiendo | Elegir un archivo grande | `attach_uploading_<n>` con progreso; el envío espera a que todas las subidas terminen. |
| 20 | Error de subida | Cortar la red o forzar un 500 en la subida | `attach_error_<n>` con «Reintentar»; el envío sigue bloqueado hasta reintentar o quitar el chip. |
| 21 | Enviar con adjuntos | Escribir «mira esto» y adjuntar `captura.png` | `session.send` lleva los ids; el transcript muestra `message_attachment_0` con el nombre; el agente recibe el bloque de imagen (Claude) o la ruta (opencode/agy). `—; UI + test de hub` |
| 22 | Límites | Elegir 9 archivos, o más de 40 MB en total, o una imagen de 11 MB | `attach_limit` con el límite concreto («Máximo 8 archivos, 40 MB por mensaje» o «Máximo 10 MB por imagen»); no se sube nada. |
| 23 | Tipo no admitido | Elegir `imagen.svg` o `paquete.zip` | `attach_unsupported` con «Tipo de archivo no admitido»; no se sube. |
| 24 | Sesión de nodo | Abrir una sesión que corre en un nodo, o crear una con `nodeId` y adjuntos | `composer_attach` desactivado con `attach_node_unsupported`; el hub rechaza la subida con `sessionId` de un nodo y rechaza `session.start`/`session.send` con `attachments` y `nodeId`. `—; UI + test de hub` |
| 25 | Hub viejo | Conectar con un hub que no manda `capabilities` | `composer_mic` y `composer_attach` no aparecen; el resto del compositor sigue igual. |
| 26 | Replay | Reiniciar la app y abrir el historial de un mensaje con adjuntos y dictado | El mensaje conserva `message_dictated` y los chips `message_attachment_<n>`; sin miniatura si ya no está el archivo local. |
| 27 | Solo adjuntos | No escribir texto y adjuntar `notas.md` | El botón de enviar está activo; el mensaje se envía con el archivo y sin texto. |
| 28 | Acciones deshabilitadas | Sesión en cola o cliente sin conexión; después una sesión de nodo | `composer_attach` y `composer_mic` deshabilitados a la vez; el resto del compositor mantiene su estado. En la sesión de nodo solo se deshabilita el «+» (estado 24). |
| 29 | Chat nuevo con adjuntos | Elegir `captura.png` antes de crear la sesión, con `draftId`; enviar el primer mensaje | La subida va con `draftId`; `session.start` lleva `draftId` y los ids; el hub mueve los archivos al cwd de la sesión y el transcript muestra `message_attachment_0`. `—; UI + test de hub` |
| 30 | Sesión en worktree | Adjuntar `notas.md` a una sesión de una persona en su worktree | El archivo queda en `<worktree>/.potion/attachments/<sessionId>/`; el agente lo recibe con ruta absoluta y lo lee sin `additionalDirectories`. `—; test de hub` |
| 31 | Interrupt sin adjuntos | Intentar mandar `attachments` en `session.interrupt` | El contrato no declara `attachments`; la app manda `session.interrupt` sin archivos y, si quiere adjuntar, usa `session.send` con `steer` o `queue`. `—; test de hub` |

## Textos

| en | es |
|---|---|
| Attach | Adjuntar |
| Microphone | Micrófono |
| Recording… | Grabando… |
| Transcribing… | Transcribiendo… |
| Remove | Quitar |
| Retry | Reintentar |
| Dictated | Dictado |
| Attachments | Adjuntos |
| Max 8 files, 40 MB per message | Máximo 8 archivos, 40 MB por mensaje |
| Microphone permission is needed | Permiso de micrófono necesario |
| Max 10 MB per image | Máximo 10 MB por imagen |
| Max 20 MB per PDF | Máximo 20 MB por PDF |
| Max 2 MB per text file | Máximo 2 MB por archivo de texto |
| Unsupported file type | Tipo de archivo no admitido |
| Microphone permission needed | Permiso de micrófono necesario |
| Voice unavailable on this device | Dictado no disponible en este dispositivo |
| On-device speech recognition isn't available | El reconocimiento en el dispositivo no está disponible |
| Downloading voice model… | Descargando modelo de voz… |
| Voice model download failed | No se pudo descargar el modelo de voz |
| Attachments aren't available on remote nodes | Los adjuntos no están disponibles en nodos remotos |

Las etiquetas del mapa de capacidades van en español dentro del prompt del agente; no son texto de interfaz y no se traducen.

## Fuera de alcance

- Enseñar el origen en el transcript (badge «Android»/«Escritorio»): el hub lo guarda, la UI no lo pinta.
- Adjuntos en sesiones de nodo; visor o descarga de adjuntos; miniaturas tras reiniciar la app.
- Adjuntos en `session.interrupt`: para adjuntar mientras el agente trabaja se usa `session.send` con `steer` o `queue`.
- Dictado en Android < 12 o en dispositivos sin reconocimiento on-device: se avisa y no se captura.
- Voz en streaming (transcripción mientras se habla) en GPUI: push-to-talk y transcripción al soltar.
- Elegir idioma a mano, vocabulario, puntuación o corrección; audio como mensaje (el hub nunca recibe audio).
- Limpieza automática de adjuntos de sesiones (los drafts sí se limpian a las 24 h); política de retención.
- `notify`/push como herramienta del agente (hoy el push es un evento, no una herramienta).
