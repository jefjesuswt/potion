# Changelog

Todos los cambios que notan los usuarios de Potion. Formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/), versiones [SemVer](https://semver.org/lang/es/).

- La versión de Potion vive en `VERSION` y se cambia con `bun scripts/version.ts set X.Y.Z` (hub, GPUI, Android y escritorio a la vez).
- El protocolo hub ↔ clientes tiene su propia versión (`hub/src/protocol`), y solo sube cuando cambia el protocolo.
- Cada PR que cambia código añade su línea en «Unreleased». `invariants` lo comprueba frente a `main`.
- Para sacar una versión: `bun scripts/release.ts prepare` (PR y merge del CHANGELOG), luego `bun scripts/release.ts publish` desde `main`. Compila en local, crea la tag `vX.Y.Z` y sube el paquete a GitHub Releases.

## [Unreleased]

### Added
- **Verificación real para agentes (decisión 0044).**
  - GPUI tiene un puerto de control opcional (feature `control` y CLI `potion-ctl`): lista los elementos por test tag, pulsa, escribe y espera dentro de la ventana, sin tocar el cursor ni el foco del sistema. No va en el paquete de release.
  - Skills `verify-potion-desktop` (pantalla oculta y puerto de control) y `verify-potion-android` (hub aislado, emparejado por PIN y pulsaciones por test tag), generadas con `create-verification-skill` de pstack. Sustituyen a `control-desktop` y `control-android`.
- Manual de usuario en `manual/` (VitePress, en español, por temas), con 52 capturas reales de escritorio y Android: `cd manual && bun install && bun run docs:dev`.
- Cuatro skills de pstack (MIT, Lauren Tan) en `skills/pstack/`: `create-verification-skill`, `maintain-verification-skill`, `correct` y `show-me-your-work`.
- Android: los test tags llegan a uiautomator como `resource-id`, y la pantalla de emparejamiento tiene tags.

### Changed
- Hub: `session.changes` dice si la carpeta es un worktree, y `welcome` trae la versión de Potion (protocolo 0.26.0).
- Android (Compose): tira del pipeline a todo el ancho con tooltips al mantener pulsado, animaciones por actividad de paso, aviso visual y pastilla en tarjetas que te necesitan, y ajuste del tablero en pantallas pequeñas.
- Android (Compose): el pie del compositor muestra el entorno actual (carpeta, rama y worktree; compacto con iconos y tooltip al mantener pulsado en móvil) y Ajustes → Hub muestra la versión de Potion.
- GPUI: menú «+» pegado al botón, menú de navegación del pie desplegado desde la propia fila «Menu», tarjeta de emparejamiento con QR a la izquierda y renovación automática del PIN al reconectar o caducar, y versión «Potion X.Y.Z» en la fila del hub.
- GPUI: tira de pipeline del tablero a ancho completo con tooltips y animaciones compartidas por actividad del paso, contorno/brillo y pastilla «te necesita», tablero usable en ventanas pequeñas (columnas ≥ 260 px y detalle superpuesto) y entorno (carpeta, rama y worktree) en el pie del compositor.
- GPUI: un solo tamaño de texto (13 px) y sin negritas (solo Regular y Medium); los títulos se distinguen por color y peso. Un test impide volver a meter tamaños o negritas.
- Las tarjetas que te necesitan respiran con el propio contorno, sin el halo que dejaba un cuadrado detrás.
- Las tarjetas en Ready muestran la tira con Build «preparado» (pulso).

### Fixed
- Una sesión sin entorno sale como «No environment» aunque `POTION_HOME` no sea `~/.potion` (lo dice el hub en `session.changes.chat`).
- El PIN de emparejamiento de GPUI se renueva al reiniciar el hub (antes mostraba uno que el hub ya rechazaba).
- Android: el tooltip del entorno se lee (texto claro sobre fondo oscuro).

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
