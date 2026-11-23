# 0010 — Fase 1c: app conectada (Compose Multiplatform)

- **Fecha**: 2026-11-22
- **Estado**: aceptado. Criterio cumplido: el dueño probó el interrupt en su Pixel 9; abrir sesión, aprobar un Bash y el steer se probaron en el mismo teléfono por adb.

## Criterio de la fase (SPEC §19)

> Desde el móvil abres una sesión nueva, escribes, haces steer e interrupt, y apruebas un `Bash` con un botón.

Ver "Verificación" al final.

## Estructura (`app/`, proyecto Gradle propio)

| Módulo | Qué hace | Plataformas |
|---|---|---|
| `shared` | Protocolo, cliente del hub y repositorios. Sin Compose. | Android (`com.android.kotlin.multiplatform.library`) + JVM escritorio |
| `ui` | Tema, mascotas y pantallas en Compose Multiplatform | Android + escritorio |
| `androidApp` | `Application` con el grafo, `MainActivity`, token en el Keystore | Android |
| `desktopApp` | `main()`, emparejamiento automático con el hub local, archivos 0600 | Linux |

Versiones: Gradle 9.8.1, AGP 9.4.1, Kotlin 2.4.21, Compose Multiplatform 1.12.2 (última estable), Material 3 1.12.0-alpha03 (la que acompaña a CMP 1.12), Ktor 3.6.1 (motor CIO en las dos plataformas), coroutines 1.11.0, kotlinx.serialization 1.12.0. AGP 9 obliga a separar la app Android del módulo KMP.

## Diseño

### Protocolo (`shared/protocol`)
- Clases `@Serializable` escritas a mano, espejo de los esquemas zod del hub. No se generan desde `protocol/schema`: son pocas, y el contrato lo guarda un test.
- **Test de contrato** (`ProtocolFixturesTest`): decodifica `protocol/examples` en modo estricto (`ignoreUnknownKeys = false`), los mismos fixtures que valida el hub contra zod, y exige un fixture por cada `kind` de evento. En producción, `ProtocolJson` sí ignora campos nuevos: un hub más nuevo no rompe una app vieja.
- `Request<P, R>` une el tipo del mensaje, su payload y su `ack.result` (el espejo de `ClientMessages` + `ClientResponses`).
- `HubMessage` es una jerarquía sellada. Un tipo que la app no conoce (`board.changed`, por ahora) es `Unknown` y se ignora.

### Cliente (`shared/client`)
- `HubSocket` es el borde de transporte (Ktor en producción, uno falso en los tests).
- `HubClient` es una máquina de estados: `NotPaired → Connecting → Connected ⇄ Disconnected`, y `Unauthorized`, que no reintenta.
  - Hace `hello` con el último `seq` visto (`SeqStore`) y reintenta con espera exponencial de 1 a 30 s.
  - Una petición en vuelo falla en cuanto se corta la conexión (`HubUnavailable`), sin esperar al timeout.
- `PendingCalls` correlaciona cada petición con su `ack`/`error` por id. `HubError` lleva el `ErrorCode`.
- Los repositorios dependen de `HubApi` (una interfaz), no de `HubClient`.

### Repositorios (`shared/data`)
Uno por cosa: `PersonaRepository`, `SessionRepository`, `TranscriptRepository`, `PermissionRepository` y `QuotaRepository`. Comparten dos ayudas:
- `onEachConnect`: recarga tras cada reconexión;
- `onMessage`: se suscribe con `UNDISPATCHED` para no perderse el replay.

Detalles:
- **Conversación**: `TranscriptReducer` es puro. Pliega los `text_delta` en un mensaje "escribiendo", empareja `tool_use` con su `tool_result` y descarta los `seq` ya vistos.
  - `TranscriptRepository` carga el historial la primera vez que abres una sesión.
  - Los eventos que llegan mientras carga se guardan en un búfer y se aplican después. Sin el búfer, un evento en directo subiría `lastSeq` y el historial se descartaría entero. Hay un test que lo comprueba (y falla si se quita el búfer).
- **Permisos**: se vacían al recibir `welcome`, porque el hub reenvía los pendientes tras cada `hello`. Así no se quedan colgados los que se resolvieron mientras no estabas.
- **Sesiones**: si llega un estado o un evento de una sesión desconocida (p. ej. un worker que lanzó el coordinador), la lista se vuelve a pedir.
- `PotionGraph` es la raíz de composición. Vive lo que vive el proceso, así que girar la pantalla no corta la conexión. No hay ViewModels: la UI lee `StateFlow`s del grafo.

### UI (`ui`)
- **Tema**: los tokens de `design/prototypes/assets/potion.css`, convertidos de oklch a sRGB, con Inter y JetBrains Mono como recursos. Botón primario negro/blanco en píldora y radios de 8 a 28.
- **Mascotas**: port 1:1 de `design/mascots/potion-mascots.js` (paquete `ui/mascot`).
  - El estado de la sesión es el de la mascota.
  - Forma y color salen de `PersonaLooks` mientras `persona.yaml` no tenga `avatar` (DIRECTION §7). Por rol: coordinador → matraz con estrella, worker → círculo, verificador → triángulo, revisor → hexágono. Los nombres de color antiguos (`purple`, `red`…) se traducen a la paleta.
- **Diseño adaptable**:
  - a partir de 840 dp, sidebar de 300 dp más el chat;
  - por debajo, lista de personas y sesiones y, al tocar una, el chat con botón de volver (y el atrás del sistema en Android).
- **Selector de sesión**: solo en la cabecera del chat (decisión del dueño tras la segunda pasada de diseño).
- **Compositor**:
  - con la sesión libre, enviar abre un turno;
  - mientras trabaja, enviar hace steer y "Encolar" espera al final del turno;
  - sin texto, el botón de enviar pasa a detener (interrupt).
- **Tarjeta de permiso**:
  - con `defaultToNo`, lo destacado es Denegar y aprobar pide un segundo toque;
  - con `canRemember`, aparece "Aprobar y no volver a preguntar".
- **Presencia**: Android avisa en `onStart`/`onStop` y escritorio según el foco de la ventana (`client.presence`). Sin primer plano, el hub manda push.

### Emparejamiento y seguridad
- **Android**: URL y token a mano (el QR del SPEC §15 queda pendiente). El token se guarda en `EncryptedSharedPreferences` con una clave AES-256-GCM del Keystore. `ws://` en claro está permitido porque el hub solo escucha en localhost y en Tailscale, que ya cifra.
- **Escritorio**: en el equipo del hub se empareja solo. Lee `$POTION_HOME/token` y el puerto de `config.yaml`, y lo guarda en `~/.config/potion/endpoint.json` con permisos 0600.

## Segunda pasada de UI (feedback del dueño)
- **Chat nuevo como en Claude**:
  - Tocar una persona plegada despliega sus sesiones; tocarla desplegada (o sin sesiones) abre un chat vacío.
  - En ese chat se elige dónde trabajar (`EnvironmentPicker`): sin entorno, una carpeta reciente, explorar carpetas o clonar de GitHub.
  - La sesión se crea en el hub con el primer mensaje. Se quitan "+ Sesión" y el diálogo de nueva sesión.
- **Hub** (protocolo 0.4.0):
  - `session.start` sin `projectDir` es una sesión de solo chatear, en `~/.potion/chats` (persiste);
  - el título sale del primer mensaje, como en Claude;
  - `fs.list` lista solo carpetas y marca los repos git (`FolderBrowser`);
  - `github.repos` y `github.clone` van sobre `gh` (`GithubRepos`), que ya tiene la sesión del usuario: el hub no ve el token;
  - nuevo código de error `unavailable`;
  - `runCommand` pasa a `shared/` y lo usan `WorktreeManager` y `GithubRepos`.
- **Explorador de carpetas** (`FolderBrowserDialog`): se navega por la ruta de arriba o entrando en carpetas, como el diálogo de GTK, con un interruptor para ver las ocultas.
- **"Hub conectado" fuera**: con conexión no se muestra nada. Si se pierde, aparecen la píldora "Hub desconectado" en el sidebar y un aviso encima del chat con "Reintentar ahora" (`HubClient.retryNow`), como el estado 6B del prototipo.
- **Compositor como en el prototipo**:
  - el texto y el botón enviar/detener van en una fila, con la pista "tu mensaje entra en el turno en curso" y "Encolar";
  - el pie va fuera, a la derecha: modelo y anillo de contexto. El contexto es una estimación: `usage` del último turno ÷ número de llamadas, sobre 200k.
  - El selector de esfuerzo y el de modo (auto/plan/manual) llegan cuando el hub sepa cambiarlos en una sesión viva.
- Una sesión detenida se puede seguir escribiendo: el hub la reanuda.
- **Móvil**:
  - el selector de entorno es una hoja inferior con filas grandes (en escritorio, un menú);
  - cada pantalla pinta su fondo detrás de las barras del sistema, para que no asome el de la ventana;
  - en el explorador, "Ocultas" va junto al título y la ruta se desplaza hasta la carpeta actual.

## Idioma
La interfaz va en inglés, porque es el idioma de los aparatos del dueño: las pantallas de la app y los textos del hub que llegan a ella (errores, avisos, push). El código, los comentarios y la documentación siguen en español. Los prompts que leen los agentes no cambian.

## Pendiente
- Ajustes: tema dinámico de Material You en Android (opcional; el acento por defecto sigue neutro, DIRECTION §4) y el estado del hub, que ya no se muestra en la interfaz.
- QR de emparejamiento (el hub lo muestra y la app lo escanea).
- Panel derecho (pantalla del agente, diff, terminal, Entorno), tablero, crear persona, evidencia y estados de los prototipos. La capa de datos ya está preparada para eso.
- `avatar { shape, color }` en `persona.yaml` y en el protocolo (DIRECTION §7).
- Mensajes `board.*` en la app.

## Verificación
- **Tests** (39 en la app y 126 en el hub, todos en verde):
  - `shared`: contrato con los fixtures, reductor, `HubClient` con un hub falso (`hello` con token y `lastSeq`, errores con código, token rechazado sin reintento, petición en vuelo que falla al cortarse y reconexión con el `seq` nuevo) y repositorios.
  - `ui`: URL del hub, orden y estado de las personas, paleta, coste; catálogo y tiempos de las mascotas.
  - `desktopApp`: descubrimiento del hub local y archivo 0600.
  - Se comprobó por mutación que el test del búfer de la conversación falla si se quita el búfer.
- **De punta a punta con la UI real** (`app/scripts/e2e-desktop.sh`): un hub real con Claude haiku y la app de escritorio dentro de un test de Compose, pulsando como una persona.
  - Abre una sesión nueva con un primer mensaje.
  - Llega la tarjeta de permiso de `touch … && ls` y se aprueba con el botón.
  - Un steer durante un turno cambia la respuesta.
  - "Detener" interrumpe a mitad de turno.
  - Capturas en `docs/evidence/fase-1c/` (más `mascotas-compose.png`, el port de las mascotas: 16 formas × 7 estados). Cuesta unos 5 céntimos por ejecución.
- **Android**: el APK de depuración compila (17 MB).
  - Primera prueba en el Pixel 9 del dueño: el interrupt a mano; abrir sesión, aprobar un Bash y el steer, por adb. Capturas `movil-panel`, `movil-permiso` y `movil-steer`.
  - **Segunda prueba (2026-11-23)**, con la app de 0014–0016, en el mismo Pixel 9 por adb inalámbrico. El hub corría en el PC y el teléfono lo alcanzaba por `adb reverse` en `127.0.0.1`. Recorrido: emparejar con URL y token, chat nuevo con Kai (haiku, modo Manual), aprobar `touch potion-movil-2.txt && ls` con el botón, hacer steer a mitad de un relato (empezó con Ilse y terminó con Miso, la gata) e interrumpir un ensayo a mitad de frase. Capturas `movil-v2-1-inicio` a `movil-v2-9-ajustes`.
  - **Lo que encontró**: la app se cerraba al crear la primera sesión si otra persona no tenía ninguna. `PersonaGroup.build` ordenaba con `?: 0` (Int) frente a `updatedAt` (Long) y lanzaba `ClassCastException`. También afectaba al escritorio, pero ninguna prueba tenía ese caso. Corregido, con un test de regresión que falla sin el arreglo.

### Lo que encontró la prueba real
- **Fallo del hub, corregido**: un steer que llega durante una respuesta de solo texto, el SDK lo atiende en un turno nuevo después del `turn_end`, sin avisar. El hub dejaba la sesión en `idle` mientras el agente trabajaba, y la app no ofrecía "detener". Ahora cualquier actividad (`text_delta`, `text`, `tool_use`) con la sesión en `idle` la devuelve a `running` (señal `activity`). Tiene un test en `hub/test/hub.test.ts`.
- **Claude Code aprueba solo los comandos de solo lectura** como `echo`, sin pasar por `canUseTool`. Para probar la tarjeta de permiso hace falta un comando que escriba.
- Al interrumpir, el `text` final llega con otro `messageId` que sus deltas. El reductor lo empareja con el mensaje que se estaba escribiendo, para no mostrarlo dos veces.
- Un bucle de frames infinito (`withFrameMillis`) impide que un test de Compose llegue a estar en reposo. Las mascotas usan `withInfiniteAnimationFrameMillis`, que los tests pausan.
