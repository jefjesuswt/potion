# Changelog

Todos los cambios que notan los usuarios de Potion. Formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/), versiones [SemVer](https://semver.org/lang/es/).

- La versión de Potion vive en `VERSION` y se cambia con `bun scripts/version.ts set X.Y.Z` (hub, GPUI, Android y escritorio a la vez).
- El protocolo hub ↔ clientes tiene su propia versión (`hub/src/protocol`), y solo sube cuando cambia el protocolo.
- Cada PR que cambia código añade su línea en «Unreleased». `invariants` lo comprueba frente a `main`.
- Para sacar una versión: `bun scripts/release.ts prepare` (PR y merge del CHANGELOG), luego `bun scripts/release.ts publish` desde `main`. Compila en local, crea la tag `vX.Y.Z` y sube el paquete a GitHub Releases.

## [Unreleased]

### Added
- **La app Android ya carga la web única en su WebView (Web 1.5, 0054).** Con el token del emparejamiento en el Keystore, el puente expone notificaciones locales, selector de archivos con `POST /attachments` y enlaces `potion://`; los avisos abren la sesión o la tarjeta en la ruta web. El servicio en primer plano y sus canales no cambian, y al volver a la app tanto la conexión nativa como la de la web se reintentan sin esperar el backoff. Ajustes → Notifications tiene en la web las mismas filas A1–A7 del mapa (activar, permiso, batería y prueba) a través del puente. El «+» usa el selector nativo del puente (con los mismos límites y avisos del mapa) y devuelve nombre/tamaño para los chips; la WebView conserva ruta y borrador al girar o cambiar de tema. Ajustes → Notifications vuelve a leer el estado al regresar de los ajustes de Android, del permiso o del diálogo de batería. El dictado push-to-talk queda en su propia tarjeta; aquí el micrófono avisa si no hay puente de voz. Las pantallas nativas quedan solo para el primer emparejamiento.
- **Potion de escritorio con Tauri (Web 1.6, dev).** Una ventana de 1280×820 arranca con un bootstrap local que espera al hub y, si está caído, lo levanta (`hubCommand` o `potion-hub`) y espera su token; cuando el hub responde carga su web. El puente mínimo expone `presence`, `links` y `store`: el token viaja al bootstrap, `get_token` devuelve el actual con comprobación de origen, y solo lo que empareja el usuario se guarda por origen en `~/.config/potion/web-tokens.json` (`0600`). `on_navigation` no deja salir de ese origen. `--potion-home`/`--url`/`--token` como en GPUI, y `tauri/scripts/install-desktop.sh` deja la entrada `.desktop`. Dictado, notificaciones nativas y selector de archivos siguen en Fase 4.2.
- **El hub sirve la web única (Web 0.2, 0054).** `GET /` e `index.html` sirven `web/dist`, `/assets/*` con caché larga, y cualquier otro GET no reservado cae en `index.html` (SPA: `/board`, `/session/<id>`, `/card/<id>`), con `Content-Security-Policy` y sin tocar `/ws` ni las rutas API. Sin `dist` compilado responde 503 («Web UI not built…») y el resto del hub sigue vivo; con `POTION_WEB_DEV=1` proxya a Vite (`:5173`). El despliegue compila e instala `web/dist` junto al binario (`potion-web-dist`, con `.prev` en rollback).
- **«Message the worker» desde la tarjeta en curso.** El detalle de una tarjeta en curso con owner y sesión viva trae un campo para escribirle al worker sin abrir su chat: entra en su turno (`session.send` en modo `steer`). Sin owner, con la sesión parada o fuera de curso no sale el campo. Android y escritorio.
- **Archivar tarjetas bloqueadas o en backlog (descartar).** El hub ya no solo archiva done: `card.archive` acepta también blocked y backlog, con `reason` opcional, y `unarchive` devuelve la tarjeta a su estado anterior. En Archived las no-done se distinguen como «Descartada» (contrato en docs/features/archivo-de-tarjetas.md; Android y GPUI congelados, solo web UI). El coordinador tiene la herramienta MCP `card_archive` (nunca in_progress ni review). Protocolo 0.44.0: `reason` en `card.archive`, `archivedFrom` y `archiveReason` en `Card`. Solo hub y protocolo.
- **Archivar tarjetas resueltas.** Las tarjetas en done se archivan solas pasado un plazo (`board.archiveAfterDays` en `config.yaml`, 7 días por defecto; barrido al arrancar y cada hora) y también a mano con «Archive» en su detalle. Salen del tablero y pasan al filtro «Archived», desde donde se ven y se desarchivan («Unarchive», vuelven a su estado anterior). Protocolo 0.43.0: `board.archived`, `card.archive`, `card.unarchive`, `Card.archivedAt`.
- **Notificaciones de Potion en Android (0052, punto 2).** Servicio en primer plano con el WebSocket vivo: con la app cerrada llegan permisos, preguntas, planes, veredictos, errores y fines de turno como notificaciones locales de Potion (canales Permissions, Session errors, Verdicts y Agent finished, sin botones en esta entrega). En Ajustes → Notifications se ve el estado real (permiso del sistema, interruptor del servicio, batería, conexión y botón de prueba) y la fija «Potion · conectado» es mínima y silenciosa. En el escritorio esa sección dice que aún no hay notificaciones de sistema.
- **Los avisos de Potion ya no parecen tuyos.** En el chat, los avisos automáticos (un hijo que terminó, un gate que falla, un FAIL) salen como una línea centrada que se despliega, lo que un agente le manda a otro lleva su nombre, y el veredicto del revisor es una tarjeta en vez de un JSON. Protocolo 0.42.0: `from` en `user_message`.
- **Tus chats y las tareas de agentes, por separado.** Las sesiones que abre un agente (el coordinador con un worker) o el hub (revisiones, arenas, debates, rutinas) ya no salen en tu lista de chats: van en «Agent tasks», con filtro por persona, y se abren y se les escribe igual. Protocolo 0.41.0: `startedBy` en las sesiones.
- **Selector de environment.** En la pantalla principal eliges un proyecto (Potion, gInm.Net…) y ves solo sus conversaciones y su tablero, o «All environments» para verlo todo. El trabajo de un worker en su worktree sale en el proyecto de su coordinador. Protocolo 0.40.0: `environment` en sesiones y tarjetas.
- **El botón «Mark done» y la pastilla «Confirm it's done» en Android.** La tarjeta en review con ese PASS independiente ya ofrece «Mark done» en su detalle y avisa en el tablero; con PASS del owner, sin evidencia o con FAIL no sale el botón, y el rechazo del hub enseña su motivo.
- **«Mark done» directo en una tarjeta en review con PASS de un agente.** Si el último veredicto es PASS de una sesión distinta del owner y cita evidencia, el humano puede llevar la tarjeta de review a done sin pasar por Verified: su clic es la verificación (no exige captura del feature map ni huella de gates al día) y queda registrado como PASS suyo («Confirmed done»). Un agente no puede marcar done, y sin PASS (o con FAIL) se rechaza con el motivo. En el escritorio el detalle enseña «Mark done» también en Review con ese PASS, la tarjeta respira con «Confirm it's done» y el rechazo del hub se enseña con su motivo.
- **Adjuntar capturas y archivos desde el chat (0051 §4, solo hub).** `POST /attachments` (multipart, un archivo por petición, con el token del hub) con `sessionId` o `draftId`; el hub guarda bajo el cwd real de la sesión (`<worktree>/.potion/attachments/<sessionId>/`), valida tipos y límites (imágenes 10 MB, PDF 20 MB, texto 2 MB; 8 archivos y 40 MB por mensaje; sin SVG ni comprimidos) y deja `.potion/attachments/` fuera de git (`info/exclude`). `session.start` lleva `draftId` + `attachments` (chat nuevo, los mueve al crear la sesión) y `session.send` lleva `attachments`; `session.interrupt` no lleva (se usa `send` con steer/queue). Claude recibe bloques de imagen y texto inline (≤ 64 KB); opencode/agy reciben líneas `[adjunto: <ruta>]`. El `user_message` guarda los metadatos para el replay; las sesiones de nodo rechazan adjuntos. `welcome.capabilities` incluye `attachments`.

### Fixed
- **El hub de prueba del web e2e ya no lee el HOME real ni depende de la RAM de la máquina (OOM).** Cada spec que levanta un hub pasa `POTION_LOOSE=off` y `createDefaultLooseSources` devuelve vacío con esa flag: `loose.list` ya no escanea `~/.claude`/`~/.gemini` ni dispara hasta 30 CLIs de opencode (sin aislar, el visual-pass e2e llevó el hub de prueba a 2,6 GB de RSS en <1 s —4,2 GB en otra corrida— y tumbaba el hub real por OOM con varios e2e a la vez). Además el `config.yaml` de prueba lleva `minFreeMemoryMb: 0`: con la máquina cargada el guarda de RAM rechazaba `session.start` («capacity») y el test de nueva sesión flakeaba. Dos invariantes lo exigen a todo spec con `POTION_HOME`: `checkE2eHubIsolation` (valores exactos `"off"`/`0` en el código) y `hub/test/e2e-hub-memory.test.ts` (levanta el hub, le pasa el seed 1.3, pide `loose.list` como la web y exige RSS < 400 MB y lista vacía; sin el fix lee ~289 sesiones reales y falla). Solo hub y web/e2e.
- **El despliegue vuelve a pasar los gates: `bun test` en web/ agarraba los specs de Playwright.** El paso «gates» corría `bun test` a secas en `web/` y bun descubría `web/e2e/*.spec.ts` («test.beforeAll() … called here», 5 fallos). Ahora el deploy lee los comandos de `.potion/harness.json` (`gateCommands` en `scripts/deploy.ts`: todo menos app, GPUI y e2e con navegador): en la web corre `bun test src scripts`, igual que el gate «web tests», y en invariants también `bun test scripts`. Solo scripts.
- **Worktrees nuevos con `hub typecheck` en verde sin pasos manuales.** Crear el worktree enlaza el `node_modules` del repo (sin copiar ~800 MB por worktree), excluido de git para que un `git add -A` no lo commitee.
- **«Jump to latest» redondo con spinner en el escritorio.** Igual que en Android: botón redondo con flecha hacia abajo y descripción accesible, con anillo de spinner mientras el agente trabaja (docs/features/chat.md, estado 3).
- **«Agent tasks» con el mismo icono en Android y GPUI.** La fila llevaba Layers en Android y queue (el mismo de «Menú») en el escritorio; ahora es Layers en los dos y `componentes.md` lo fija con un invariante (`checkEntryIcons`).
- **Menos ruido al coordinador.** Las sesiones de revisión, arena, debate y rutina ya no le avisan de cada fin de turno; se entera cuando la tarjeta de su worker pasa a verified o blocked, y si el mismo worker acumula 3 FAIL seguidos en una tarjeta (un PASS entre medias reinicia la cuenta). El revisor sigue sin hablar con el worker: el único canal es el veredicto.
- **Los gates ya no pasan en verde sobre un worktree limpio.** Si pides review y el worktree de la sesión no tiene cambios respecto a `origin/main` (ni commits ni archivos sin confirmar), el hub lo rechaza («Los gates correrían sobre main sin tu cambio: trabaja en <worktree>») y la tarjeta se queda en curso. Además la pasada guarda el commit (`head`) sobre el que corrió y si había cambios sin confirmar (`dirty`): lo enseña la web UI (0054, Compose y GPUI congelados) y el revisor lo compara con el PR. Protocolo 0.43.0: `head` y `dirty` en `GateRun`.
- **Sin cambios tras un FAIL no se vuelve a review.** Después de un FAIL del revisor, pedir review con la misma huella del trabajo se rechaza en el acto («Hay un FAIL de <revisor> sin atender (<id>): cambia algo antes de volver a review») y no se relanzan los gates; con un commit nuevo, los gates vuelven a correr. El aviso al worker empieza por «FAIL de revisión (<revisor>)» para no confundirlo con un fallo de gates (docs/features/pipeline.md, estado 16). El veredicto guarda la huella del trabajo.
- El despliegue de `main` vuelve a pasar los gates: al juntarse el selector de environment y los adjuntos, `session-service.ts` pasaba de 300 líneas. La validación de `session.start` va aparte y la consulta a git del worktree es un helper compartido (`workspace/git-dirs.ts`).
- **Un clarify respondido ya no se queda pegado al final del chat en sesiones largas.** En Android la conversación solo cargaba los 1000 primeros eventos (`session.history` sin `afterSeq`): en sesiones compactadas o reanudadas el `tool_use` del clarify quedaba fuera y su tarjeta huérfana caía al final, debajo de los mensajes nuevos. Ahora el historial se pagina hasta agotar y el set respondido va en el sitio de su `tool_use` (docs/features/clarify.md, estado 13).
- **Preguntas caducadas pegadas al final del chat.** Un set respondido o caducado sin `tool_use` en la conversación ya no queda abajo para siempre: va entre los mensajes por fecha y al final solo quedan los pendientes. Android y escritorio (docs/features/clarify.md, estado 11).
- **Sesiones «stopped» que bloqueaban la cola.** Un segundo `potion-hub` sobre la misma base (por ejemplo `potion-hub --help` o un deploy solapado) corría el mantenimiento de arranque y marcaba huérfanas las sesiones vivas. Ahora el hub toma un candado en `<base>.lock` (pid + instante de arranque + boot) antes de abrir la base: un segundo proceso sale sin tocarla. Si el arranque del otro proceso no se puede leer (fuera de Linux o sin `/proc`), se respeta solo si el pid sigue vivo (`process.kill(pid, 0)`); un lock huérfano (pid muerto o reutilizado) lo reemplaza el siguiente arranque. `potion-hub --help` ya no arranca el hub. El gate `e2e board` usa un puerto libre por corrida.
- **El revisor ya no recibe el trabajo de otras PRs.** El material de revisión se calcula contra la merge-base con `origin/main` (con fetch previo), no contra el main local, que tras rebasar sigue en la base vieja de la sesión; y si el diff sigue siendo enorme, lista los archivos y avisa en vez de truncarlo en silencio.
- **El material de revisión cabe en el límite sin lockfiles ni generados.** Los lockfiles (`bun.lock`, `package-lock.json`, `Cargo.lock`, `yarn.lock`, `pnpm-lock.yaml`) y los archivos generados (marca de generado en la cabecera o `web/src/protocol/gen.ts`) salen del diff como una línea `ruta (+N −M, omitido: lockfile/generado)`; el límite sube de 30k a 100k caracteres.
- **Las tarjetas en review con gates en verde ya no se quedan paradas.** Al entrar en review con gates en verde, el coordinador recibe un aviso que dice si la revisión automática ya arrancó (con quién) o si tiene que pedirla a mano con `card_review`; el hub la lanza firmando como el coordinador, con el primer revisor por defecto (`reviewers` en `.potion/harness.json`, o la primera persona con rol revisor/verificador en cualquier mayúscula) que no sea el autor. Sin revisor, solo avisa; sin hueco, la revisión queda encolada. Solo hub.

### Added
- **Adjuntar archivos desde Android (0051 §4).** El «+» del compositor abre el selector del sistema (varios a la vez) y sube cada archivo al hub con su progreso; los chips enseñan nombre, tamaño y miniatura, con reintento si falla. El envío lleva los ids (`session.send`/`session.start` con `attachments`; el chat nuevo usa `draftId`) y el transcript guarda los chips. Antes de subir, la app valida el contrato (8 archivos y 40 MB por mensaje; 10 MB por imagen, 20 por PDF, 2 por texto; sin SVG ni comprimidos) y en sesiones de nodo el «+» se desactiva. Con un hub viejo (sin `capabilities`), el «+» no aparece.
- **El agente sabe si le dictaste (0051 §3).** `session.start/send/interrupt` aceptan `source: "voice"`; el turno del agente empieza con `[desde: Android, en primer plano · dictado]` y el `user_message` guarda `source`. El `welcome` anuncia `capabilities: ["voice"]`. Solo hub.
- **Notificaciones del hub por WebSocket a Android en segundo plano (0052, solo hub).** `PushPayload` común, `push.notify`/`push.cancel` por el WebSocket ya abierto solo a conexiones Android en segundo plano, `push.test` (llega al Android aunque esté en primer plano), `push.status` (transporte, detalle y conexión, sin secretos). El `PushDispatcher` avisa también del fin de turno (`turn:<sesión>`, que sustituye al anterior) y ntfy sigue funcionando en paralelo. Sin sección `push` en `config.yaml`, el hub sigue notificando con `detail: minimal`. Protocolo 0.39.0.
- **El agente sabe desde dónde le escribes (0051 §2).** La app dice si es Android o el escritorio y si está en primer plano; el turno del agente empieza con `[desde: Android, en primer plano]` (o Escritorio / segundo plano). El historial guarda el texto original. Protocolo 0.38.0: `hello.client`, `origin` en el turno y `welcome.protocolVersion` + `capabilities` (los botones de voz y adjuntos salen solo si el hub los tiene).
- **Cambiar permisos de una persona por chat.** Pídeselo al coordinador («quítale a Kai el `rm -rf`») y te sale en el chat una tarjeta de confirmación con el cambio («Delete folders (rm -rf): deny → ask»). Solo se aplica si la aceptas.
  - Ningún agente puede cambiar sus propios permisos.
  - `persona_save` ya no permite a un agente tocar herramientas ni el modo de permisos sin esa tarjeta.
- **Permisos de una persona sin escribir reglas.** En el editor de personas, «Tools» sustituye a los campos «Allowed tools» y «Denied tools».
  - Las reglas habituales (leer, editar, ejecutar comandos, mirar git, commits, push, push forzado, `rm -rf`, web) se eligen con Allow / Ask / Deny.
  - Las demás se ven como fichas que se quitan con una ✕, y se añaden con un campo y «Allow» o «Deny».
  - Escritorio y Android, con el mismo catálogo (`protocol/examples/tool-rules.json`).
- **Blast radius en la tarjeta de permiso.**
  - Antes de permitir un comando que borra o descarta trabajo (`rm -rf`, `git reset --hard`, `git checkout .`, `git clean -f`, `git push --force`…), la tarjeta dice qué se perdería: «rm deletes 2 files (8 KB): build», «Uncommitted changes in 1 file are lost: a.ts».
  - Esa tarjeta abre en «Deny (recommended)». Esos comandos pasan siempre por la tarjeta, aunque el rol tenga Bash permitido.
  - Escritorio y Android. Protocolo 0.37.0: `PermissionRequest.impact`.
- **Actualizar Potion desde la app (0050).** En Ajustes → Hub, la fila «Version» muestra la versión y el commit del hub y cuántos cambios nuevos hay en `main`.
  - «Update» lanza `scripts/deploy.ts` en la máquina del hub principal, fuera del hub (`systemd-run --user`). La fila sigue el paso en curso («Updating… · gates») y al acabar muestra «Updated to …», con los nodos, o el error. Si falla, el hub sigue con la versión de antes.
  - Hub: peticiones `deploy.status`, `deploy.check` (con `git fetch`) y `deploy.start`.
- **Autodespliegue (0050).**
  - `bun scripts/deploy.ts`, desde el clon de despliegue de la máquina del hub principal, hace todo seguido:
    1. pone `main` al día;
    2. corre los gates;
    3. compila el hub con su commit grabado y comprueba que arranca;
    4. lo instala dejando el anterior en `.prev`;
    5. reinicia el hub cuando no hay turnos en marcha;
    6. actualiza los nodos.
  - `--desktop` instala también la app de escritorio y `--rollback` vuelve atrás. El avance queda en `~/.potion/deploy/status.json`.
  - Hub:
    - `hub.restart` espera a que ninguna sesión esté generando y sale con 75 para que systemd lo levante.
    - `nodes.update`: cada nodo baja el binario del principal (`GET /node/hub-binary`), comprueba el sha256 y se reinicia igual.
    - `potion-hub --version`, el `welcome` y `nodes.list` dicen el commit (protocolo 0.36.0).
- **Plan y subagentes (0049, basado en savvy-progress).**
  - Una barra encima del compositor muestra el plan del agente (título, fase y tareas hechas de las planeadas) y cuántos subagentes hay. Al pulsarla se abre el detalle.
  - El detalle lista cada subagente con su mascota, su tipo, sus pasos («2/5 · nota»), modelo, contexto y, al acabar, tiempo y tokens.
  - En el escritorio, el detalle son las secciones «Progress» y «Subagents» de la pestaña Agent; en Android, una hoja.
  - Hub: sigue los subagentes de las sesiones de Claude con los mensajes del Agent SDK. Añade las herramientas `progress` (solo el agente principal) y `step` (solo subagentes), y la petición y el aviso `session.crew` (protocolo 0.35.0).
- **Modo lúdico, fase 1: reacciones (0043).**
  - Al guardar MEMORY.md, USER.md o una persona, al aprobar o rechazar un aprendizaje o una compactación y al aprobar un plan, la mascota de la persona responde con un aviso breve en la esquina. También responde cuando una tarjeta pasa a verificada, cuando los gates salen en verde o en rojo y cuando una rutina termina bien.
  - Ajustes → General → «Playful mode»:
    - `Full`: la mascota se anima y habla con la voz de su clase (coordinador, worker, verificador, revisor).
    - `Subtle` (por defecto): mascota quieta y la frase base.
    - `Off`: solo una confirmación neutra («Saved»).
  - Escritorio y Android. Las frases son las mismas en los dos clientes (`protocol/examples/reactions.json`).
- **Escritorio: «Outputs» y «Connectors» en la pestaña Agent (#54).**
  - «Outputs» lista lo que la sesión ha publicado con `artifact_publish`, con su versión, y lo abre en el visor de artefactos.
  - «Connectors» lista los MCP con los que arrancó la sesión y su estado: conectado, falta iniciar sesión, falló…
- **Hub: `session.connectors`.** Es una petición y un aviso con los MCP que anuncia el Agent SDK al arrancar cada sesión (protocolo 0.34.0).

### Changed
- **Icono nuevo (0048).** El slime menta con sombrero de bruja sigue igual, pero ahora es plano en vez de peluche 3D. Hay dos versiones: fondo blanco y fondo negro.
  - Android usa el fondo blanco con el tema claro y el negro con el oscuro.
  - El escritorio y el paquete de la release usan el blanco. El manual cambia de uno a otro con su tema.

### Added
- **Debates con objetivo en Android (0047).**
  - Al abrir un debate: tipo de objetivo, pregunta, de 2 a 5 opciones al elegir, carpeta obligatoria para decisiones y tarjetas, y moderador si no hay coordinador. «Start» no se activa hasta que el formulario esté completo.
  - En la sala: el objetivo arriba y el resultado abajo (redactando, propuesta para aprobar, editar o descartar, aprobado con enlace al tablero, descartado o fallido con «Draft again»). Se puede cerrar sin resultado.
  - En la lista: la pastilla «Result ready».
- **Máquinas (nodos) en Android y en el escritorio (0046, fase 2).**
  - Ajustes → Hub → «Machines»: cada máquina con su estado («Online», «Offline · seen 5 min ago»), sus runtimes y su versión. «Pair a machine» da el PIN y la orden para la otra máquina, y «Remove» la quita.
  - En «Sessions», cada sesión dice en qué máquina está, y se puede filtrar por máquina.
  - «New session» deja elegir la máquina. Runtimes, carpetas recientes y explorador son los de esa máquina.
  - Una sesión de una máquina apagada se puede leer, pero no escribir: «laptop is offline. The conversation continues when it reconnects.»
- **SearXNG desde Android.** Ajustes → Hub muestra su estado y permite arrancarlo, pararlo y reiniciarlo, como en el escritorio.

### Fixed
- Hub: el PASS humano (o tu move a «verified») ya no exige la huella al día: basta con que los gates pasaran alguna vez. Al fusionar el PR la tarjeta se quedaba en review sin poder cerrarla desde la app. Los PASS de agentes siguen exigiendo el código sin cambios.
- **«Jump to latest» ya no se queda a medias mientras el agente escribe.** Al pulsarlo con una respuesta en curso, la lista llega al final y sigue lo nuevo, en vez de quedarse en mitad del chat.
- Gates: cambiar el contenido de un archivo nuevo (sin seguimiento en git) después de pasar los gates ahora los invalida y hay que repetirlos; antes pasaba por «sin cambios».
- Hub: el material de revisión ya incluye lo que el worker dejó en commits (diff contra la merge-base de la rama), no solo lo que quedó sin confirmar. Las evidencias `.diff` y `.patch` se leen como texto.
- Las personas con runtime **opencode** respetan ahora lo que les deniegas en sus permisos (por ejemplo, un revisor sin `git push`). Antes opencode lo ignoraba.
- Android: abrir un debate fallaba desde que el hub exige objetivo (`goal`). Ahora se envía con él.
- Escritorio: las rutinas vencidas dicen «Overdue since 09:00», como en Android.
- Escritorio: el botón de parar sesión y el del modelo tienen tooltip («Stop session», «Model and effort»).
- Escritorio: el aviso «Added to Backlog» de «Harden repo» salía en inglés con la app en español.

## [0.2.0] - 2026-12-03

### Added
- **Rutinas v2 (Android).** La misma tarjeta que en escritorio, en una columna en el móvil: Schedule en palabras con su cron, zona y próxima corrida («Next tomorrow at 03:30 · your time»), Trigger, Does, comandos permitidos y las 10 últimas corridas. Editor por secciones en una hoja (Basics, Schedule con Daily, Weekly, Interval, Cron y Once, What it does, Access, Missed runs y Result), sin interruptor de activa (se pausa desde la tarjeta) y con el error del hub junto a Save. El historial sale justo debajo de su tarjeta, con disparador y duración. Interruptor `PotionSwitch` con los colores del tema.
- **Rutinas v2 (escritorio).** Tarjeta nueva: persona, Schedule en palabras con su cron y zona, Trigger, Does, Can run without asking y las últimas 10 corridas. La pastilla de estado solo sale si hace falta. Editor por secciones (Basics, Schedule con Daily, Weekly, Interval, Cron y Once, What it does, Access con comandos, Missed runs y Result) e historial con duración y resumen.
- **Rutinas v2 (hub).** Horario `cron` (5 campos) y `once`, con zona horaria por rutina (`croner`). Permisos para correr sin nadie delante: leer siempre; editar, la web y una lista de comandos permitidos, según la rutina; el resto se rechaza solo con el motivo. Corridas perdidas (`run_once` o `skip`, que queda anotada como `missed`), aviso al terminar (`always`, `on_failure` o `never`) y estadísticas para la tarjeta (`recent`, `failureStreak`, `lastSummary`, `lastDurationMs`). Protocolo 0.30.0.
- **Mascotas animadas con actividad en Android/Compose (fase 2 de `mascotas-animadas`):** `sessionActivity` y `ActivityTracker` en `app/shared`; estados `Thinking`, `Writing` y `Working` (`reading`/`editing`/`running`) con sus animaciones a la par con GPUI, conectados a la portada móvil, las listas de sesiones, la cabecera del chat y la fila `chat_thinking_row` («X is thinking…») con el test tag `mascot_activity`; reposo variado con los 6 gestos < 1,2 s cada 8–20 s sin repetir seguidos; «Reduce motion» (`reduce_motion_toggle` en Ajustes → General y detección de `ANIMATOR_DURATION_SCALE == 0` en Android); y reloj compartido (`MascotClock`) que omite mascotas `Stopped` y fuera de pantalla en `LazyColumn`.
- **Debates con objetivo y resultado en GPUI (0047, estados 1–10).** Formulario «New debate» con selector de tipo (`choose`, `decision`, `cards`, `risks`), pregunta, 2–5 opciones editables en `choose`, carpeta obligatoria en `decision`/`cards` reutilizando el selector de carpetas y selector de moderador cuando no hay coordinador; banner de objetivo en la sala (y «Free discussion» para debates antiguos); «Close without result» junto al cierre normal; tarjeta de resultado por estado (redactando con mascota en `writing`, propuesta con vista por tipo y Approve/Edit/Discard, edición en línea con validación del hub, aprobado con ruta/tarjetas con enlace al tablero/Choice saved, descartado tachado y fallido con texto crudo plegable + «Draft again»); y pastilla «Result ready» en el sidebar.
- **Debates con objetivo y resultado en el hub (decisión 0047).** Objetivo obligatorio en `debate.start` (`choose`, `decision`, `cards`, `risks`; los debates antiguos sin `goal` se leen como `free`), `moderatorId?` y `withOutcome` en `debate.close`; prompts con objetivo delante del tema; redacción del resultado en la sesión del moderador en JSON validado con un reintento automático; peticiones `debate.outcome.update`, `debate.outcome.resolve` (`approve`/`discard`) y `debate.outcome.redraft`; aplicación de `decision` a `docs/decisions/NNNN-<slug>.md` sin sobrescribir ni hacer commit y de `cards` al Backlog; persistencia y recuperación de `drafting` tras reinicio (protocolo 0.31.0).
- **Nodos en el hub (decisión 0046, fase 2).** Federación con nodos (`hub/src/nodes/`): endpoint WebSocket `/node` separado de `/ws` con tokens de nodo guardados solo como hash SHA-256 (comparación en tiempo constante); emparejamiento por PIN independiente (`node.pair.create`, `POST /node/pair` con bloqueo tras 5 fallos, `node.remove`, `nodes.list`, `nodes.changed`) y CLI `potion-hub node pair <ws://principal/ws> <PIN> --name <máquina>` que guarda `node.json` (0600) y arranca en modo nodo escuchando solo en `127.0.0.1` con reconexión exponencial y latidos; reenvío con `NodeForwarder` (`loose.*` agregado en paralelo con timeout y `notice` si un nodo tarda, sesiones espejo con `node_id` e historial/replay offline y error `node_offline`, permisos con nombre de máquina y preguntas de ida y vuelta, y lista blanca con rechazo `forbidden`); protocolo 0.32.0.
- **Sesiones sueltas en GPUI (0046, fase 1, estados 1–6).** Sección «Sessions» en la navegación del sidebar con filtros por runtime instalado, recarga no bloqueante y estado vacío con rutas inspeccionadas; lectura de historial en solo lectura (con aviso de vista previa parcial en Antigravity), «Continue in a copy» con cabecera «Copy of …», aviso `inUse` y «Continue here» / «Just read» para runtimes sin copia, «New session» en el menú «+» reutilizando el selector de carpetas y el compositor, e insignia de runtime en la lista de conversaciones del sidebar para sesiones sin persona.
- **Sesiones sueltas en Android/Compose (0046, fase 1).** Protocolo `loose.*` y repositorio en `app/shared`; sección «Sessions» en portada móvil y barra lateral con filtros por runtime instalado, recarga no bloqueante y estado vacío con rutas buscadas; lectura de historial con el render del chat, aviso de vista previa parcial, «Continue in a copy» (cabecera `Copy of …`) y aviso + «Continue here» / «Just read» cuando el runtime no permite copia; «New session» en el menú «+» reutilizando el selector de entornos; e insignia del runtime para sesiones `kind: "loose"` en la lista de conversaciones.
- **Sesiones sueltas, pantallas (0046, fase 1).** Petición `loose.runtimes` (runtimes instalados, si copian y dónde mira cada uno, para filtros, «New session» y el estado vacío; protocolo 0.28.0). La lista ya no muestra los turnos auxiliares de Potion (`potion-aux-*`).
- **Mascotas animadas en GPUI:** motor de animación vectorial nativo con reloj compartido por ventana y culling fuera de pantalla, respiración, parpadeo, mirada 2D, 6 gestos variados en reposo, los 9 estados de Compose más Thinking, Writing y Working (`reading`/`editing`/`running`) conectados a la barra lateral, cabecera del chat y fila «X is thinking…», con ajuste «Reduce motion» (`reduce_motion_toggle`) en Ajustes → General.
- **Sesiones sueltas en el hub (decisión 0046, fase 1).** Personas implícitas por runtime instalado (`loose-claude`, `loose-opencode`, `loose-agy`) sin alma, memoria ni rol; fuentes de solo lectura para Claude Code (Agent SDK), opencode (carpetas recientes + `session export`) y Antigravity (`conversation_summaries.db` en `readonly`); peticiones `loose.list`, `loose.history` y `loose.continue` (`fork` en Claude y opencode, `here` en agy) y `kind`/`runtime` en `SessionSummary` (protocolo 0.27.0).
- **Verificación real para agentes (decisión 0045).**
  - GPUI tiene un puerto de control opcional (feature `control` y CLI `potion-ctl`): lista los elementos por test tag, pulsa, escribe y espera dentro de la ventana, sin tocar el cursor ni el foco del sistema. No va en el paquete de release.
  - Skills `verify-potion-desktop` (pantalla oculta y puerto de control) y `verify-potion-android` (hub aislado, emparejado por PIN y pulsaciones por test tag), generadas con `create-verification-skill` de pstack. Sustituyen a `control-desktop` y `control-android`.
- Manual de usuario en `manual/` (VitePress, en español, por temas), con 52 capturas reales de escritorio y Android: `cd manual && bun install && bun run docs:dev`.
- `bun run docs:vault` (en `manual/`) exporta el manual como vault de notas al estilo Obsidian, para leerlo en el móvil (por ejemplo, con Folio).
- Cuatro skills de pstack (MIT, Lauren Tan) en `skills/pstack/`: `create-verification-skill`, `maintain-verification-skill`, `correct` y `show-me-your-work`.
- Android: los test tags llegan a uiautomator como `resource-id`, y la pantalla de emparejamiento tiene tags.

### Changed
- Hub por dentro, sin cambios de comportamiento: los runtimes de un proceso por turno (agy, opencode) comparten el bucle de sesión (`createTurnSession`), y lanzar procesos pasa por `shared/run-command.ts` (`spawnAndWait`, `spawnLines`); la cola y las pausas por capacidad salen de `SessionService` (`LiveSessions`, `QueueDrainer`); `createHub` solo conecta piezas (mantenimiento de arranque, apagado, política de permisos de rutinas); los logs de evidencia de los gates van en `GateEvidenceLog` y las llamadas en vuelo a los nodos, en `PendingCalls`; las rutinas separan reloj (`RoutineScheduler`) y seguimiento de corridas (`RoutineRunTracker`).
- Android y escritorio (Compose): el nombre de carpeta se calcula igual en toda la app (`folderName`), también con rutas de Windows (`\`) y barra final en Artefactos, Rutinas y el panel de entorno. Reorganización interna del cliente Compose sin cambios de pantalla.
- **Escritorio (GPUI), arquitectura interna sin cambios visibles.** Una sola respuesta a permisos para el chat y Ajustes. Los placeholders traducidos recuerdan su clave y se vuelven a traducir todos al cambiar de idioma. La ruta, Ajustes y el borrador de chat nuevo tienen un dueño (`Navigator`), el sidebar navega con una sola llamada Ajustes se parte en hosts pequeños y el antiguo estado «fase 4» se reparte en editor de personas, rutinas, conocimiento y emparejamiento. El tablero, las rutinas y los debates son entidades propias (`BoardView`, `RoutinesView`, `DebatesView`) que hablan con el hub por `BoardApi`, `RoutinesApi` y `DebatesApi`. También: sesiones sueltas (`LooseSessionsView`, `LooseApi`), plan (`PlanView`, `PlanApi`), personas (`PersonasView`, `PersonaApi`), ajustes (`SettingsView`, `SettingsApi`).
- Hub: `session.changes` dice si la carpeta es un worktree, y `welcome` trae la versión de Potion (protocolo 0.26.0).
- Android (Compose): tira del pipeline a todo el ancho con tooltips al mantener pulsado, animaciones por actividad de paso, aviso visual y pastilla en tarjetas que te necesitan, y ajuste del tablero en pantallas pequeñas.
- Android (Compose): el pie del compositor muestra el entorno actual (carpeta, rama y worktree; compacto con iconos y tooltip al mantener pulsado en móvil) y Ajustes → Hub muestra la versión de Potion.
- GPUI: menú «+» pegado al botón, menú de navegación del pie desplegado desde la propia fila «Menu», tarjeta de emparejamiento con QR a la izquierda y renovación automática del PIN al reconectar o caducar, y versión «Potion X.Y.Z» en la fila del hub.
- GPUI: tira de pipeline del tablero a ancho completo con tooltips y animaciones compartidas por actividad del paso, contorno/brillo y pastilla «te necesita», tablero usable en ventanas pequeñas (columnas ≥ 260 px y detalle superpuesto) y entorno (carpeta, rama y worktree) en el pie del compositor.
- GPUI: un solo tamaño de texto (13 px) y sin negritas (solo Regular y Medium); los títulos se distinguen por color y peso. Un test impide volver a meter tamaños o negritas.
- Las tarjetas que te necesitan respiran con el propio contorno, sin el halo que dejaba un cuadrado detrás.
- Las tarjetas en Ready muestran la tira con Build «preparado» (pulso).
- Gates (0044): el harness se lee siempre del checkout del proyecto, no del worktree del worker, y el revisor ve los cambios a `.potion/harness.json`.
- Gates (0044): en un proyecto sin harness la tarjeta puede entrar en review, pero solo tú la das por verificada; un PASS de un agente ya no basta.
- Tablero (0044): un PASS tiene que citar su evidencia, y si la tarjeta tiene feature map, una captura o un video de la app real.
- Tablero (0044): si un PASS no mueve la tarjeta a Verified, el hub deja un comentario con el motivo.
- Arena (0044): el juez solo compara intentos con gates en verde; si solo uno pasa, gana sin juez («only X passed the gates»), y si ninguno, no hay ganador («no attempt passed the gates»), en Compose y GPUI.
- Gates (0044): los gates reciben `POTION_CARD_FEATURE`, e `invariants` exige el feature map de esa tarjeta y no cualquiera.
- El hook `pre-push` se activa solo al instalar el hub (`bun install`).
- Hub: los errores y mensajes que ven la app y el chat salen en inglés (antes algunos en español). Los prompts a los agentes no cambian.
- GPUI: el estado de la conexión ya no sale bajo el pie «Menu»; sale en el aviso sobre el contenido (sin emparejar, sin hub o token rechazado).

### Fixed
- Al aprobar un plan, la sesión sale del modo «Plan» y todos los clientes lo ven: `session.status` trae los ajustes de la sesión cuando cambian (modelo, esfuerzo y modo), también al cambiarlos desde otro cliente (protocolo 0.33.0, #45).
- Android: un `not_pending` ya no dice siempre «That permission was already answered.»; muestra el mensaje del hub (plan, permiso o preguntas que ya no esperan, #46).
- Android: la Intro del teclado en pantalla envía en las cajas de comentario de tarjetas y planes (#47). El chat sigue usando la Intro para saltar de línea.
- Diff de planes: «1 line added» / «1 línea añadida» en singular, en escritorio y Android (#53).
- Android: la lista de personas se actualiza sola (`personas.changed`), y una sesión de una persona que la app aún no conocía ya no sale como sesión suelta «Claude Code».
- La lista de personas se actualiza sola cuando otro cliente o agente crea o cambia una persona (evento `personas.changed`, protocolo 0.29.0).
- GPUI: la lista de personas se recarga al recuperar el foco de la ventana y al reconectar, los menús del compositor (modelo, esfuerzo, modo de permisos y sugerencias) se cierran con Escape y al pulsar fuera, Rutinas muestra la próxima ejecución en formato relativo y el día semanal por nombre («weekly Fri 17:30»), `potion-ctl key enter` envía desde el compositor sin salto extra (y Shift+Enter sigue insertando salto de línea), y las sesiones en cola (`queued`) muestran tu burbuja, chip «Queued» con «Starts when a slot frees up» en cabecera/barra lateral/panel/compositor, botón de parar y mascota en reposo.
- Android (Compose): el código en línea dentro de tu burbuja de mensaje usa fondo y texto con contraste (sin cambiar las burbujas del agente); las vistas previas de sesiones y la búsqueda quitan el markdown crudo con `plainPreview`; las rutinas semanales muestran el nombre del día (`weekly Fri 17:30`); y las sesiones en cola (`queued`) muestran tu mensaje, el chip/aviso «Queued» con «Starts when a slot frees up» en cabecera y listas, la mascota en reposo, el botón de parar activo y el compositor desactivado.
- Hub: si una sesión nueva espera hueco (en cola), tu primer mensaje ya sale en el chat; antes no se veía hasta que arrancaba.
- GPUI: un clic en un menú desplegable ya no llega a lo que hay debajo (con un debate abierto, «+» → «New debate» abría el debate de debajo), y el texto de un segmento con icono se lee cuando está elegido.
- opencode 2.x: el runtime ya no pasa `--dir`, `--variant` ni `--command`, que la 2.x quitó y hacían fallar todo turno (Rex incluido). Detecta la versión instalada y sigue funcionando con la 1.x.
- `invariants` ya no da un falso rojo de versión en un checkout de Windows con CRLF (`core.autocrlf`), y `version.ts set` conserva los fines de línea.
- La vista previa de un artefacto se escribe a un temporal y se renombra: ya no se puede leer un PNG a medias.
- GPUI compila y pasa sus tests en Windows (el binario del hub se busca sin el bit de ejecución de Unix, y la regla de tipografía reconoce rutas con `\`).
- Una sesión sin entorno sale como «No environment» aunque `POTION_HOME` no sea `~/.potion` (lo dice el hub en `session.changes.chat`).
- El PIN de emparejamiento de GPUI se renueva al reiniciar el hub (antes mostraba uno que el hub ya rechazaba).
- Android: el tooltip del entorno se lee (texto claro sobre fondo oscuro).
- GPUI: «Can't reach the hub» ya no muestra el error de Windows en español («No se puede establecer una conexión…»): sale en inglés («connection refused»).
- GPUI: los roles salen en inglés (Coordinator, Verifier, Reviewer) como en Compose, en vez del id en español.

## [0.1.0] - 2026-11-29

Primera versión empaquetada (0.1.0). Recoge todo lo hecho hasta ahora:

### Added
- **Hub** local (Bun) con personas, sesiones con Claude Agent SDK, opencode y agy, y conexión por WebSocket con emparejamiento por QR y PIN.
- **Clientes**: Android (Compose) y escritorio (GPUI). Compose Desktop queda solo para pruebas E2E.
- **Tablero** de tarjetas con coordinador, worker, verificador y revisor; gates deterministas del harness (`.potion/harness.json`), gates E2E sin Claude y evidencia por tarjeta, incluidas las pasadas en verde.
- **Chat**: enviar o encolar mientras el agente trabaja, permisos, preguntas nativas (clarify), revisión de planes, panel del agente, terminal, navegador compartido y artefactos.
- **Memoria y conocimiento**: USER.md compartido, MEMORY.md por persona con límite, propuestas de aprendizaje (reflect) y compactación cuando se llena.
- **Rutinas** programadas (diaria, semanal o por intervalo) con historial.
- **Búsqueda web** con SearXNG local (Podman), que el hub arranca solo.
- **Servicios locales**: la app de escritorio arranca el hub si no está corriendo (`hubCommand`), y desde Ajustes → Hub se arrancan, reinician y detienen el hub y SearXNG.
- **Debates y arena** entre personas, y evals de souls.
- Versión única 0.1.0 (`VERSION`), este CHANGELOG y su comprobación en `invariants`.
- **Paquete para Linux** (`bun scripts/release.ts build`): `potion-gpui` y el hub compilado `potion-hub` (con los roles dentro), más `install.sh`, que los deja en `~/.local/bin` y en el menú de aplicaciones. `release.ts prepare` y `publish` cierran la versión en el CHANGELOG, crean la tag y publican el release, todo compilado en local.
- GPUI arranca el `potion-hub` del paquete (o del PATH) cuando no hay `hubCommand`, también la primera vez, antes de emparejar.
- Hook `pre-push` con los gates rápidos (`git config core.hooksPath .githooks`).
- GPUI: nueva sesión eligiendo carpeta (recientes o diálogo del sistema), acciones del tablero en el detalle de la tarjeta (mover, asignar, Arena) y visor de evidencia con imágenes en grande y logs.
- Android: Ajustes → Knowledge completo (memoria por persona y aprendizajes por revisar), botón Forward en el navegador y tema System/Light/Dark que se guarda.

### Fixed
- Guardar una persona o su MEMORY.md desde GPUI ya no falla con `invalid_payload`.
- El hook `pre-push` ya no deja que los tests escriban en el repo real a través de `GIT_DIR`.
- GPUI: el QR de emparejamiento es un QR real que la app Android puede escanear (antes era un dibujo).
- GPUI: el chat baja solo cuando llegan mensajes y ofrece «Jump to latest» si subiste.
- GPUI, Knowledge: la barra de memoria de cada persona se ve plegada, y su pista se distingue al resaltar la fila.
- Aprobar una propuesta que compacta la memoria avisa antes de las N líneas que va a quitar.
- GPUI: la cabecera sin sesión ya no nombra una persona ni una sesión; los placeholders cambian de idioma al momento; «expires» muestra el tiempo restante; SearXNG sale «Unknown» con el hub parado.
- Android: el historial de rutinas muestra el título de la sesión en vez de su id.
- Android, Knowledge: la pista de la barra de memoria (`ProgressBar`) mantiene contraste cuando la fila de la persona está resaltada o desplegada.
- Android: Ajustes se abre en la ventana principal con lista perezosa (`LazyColumn`) en vez de componer todas las secciones de golpe en un diálogo aparte, evitando el bloqueo al abrir.
- GPUI: el menú «+» de la barra lateral (y el menú de navegación) se cierra al hacer clic fuera o al pulsar Escape.
