# 0013 — Tablero y visor de evidencia en la app

- **Fecha**: 2026-11-23
- **Estado**: aceptado

## Contexto
El hub tiene el kanban desde la fase 2 (`board.*`, `card.*`, `evidence.attach`, `verdict.submit`, `board.changed`), pero la app no lo mostraba. Los prototipos aprobados (`design/prototypes/desktop-tablero.html` y `desktop-evidencia.html`) piden el tablero con el guardrail explicado en el momento y un visor de la evidencia.

La evidencia es una ruta en el disco del hub. La app no puede leerla, y el reproductor de video del sistema no puede mandar el token del hub.

## Decisión
- **Hub** (protocolo 0.7.0):
  - `evidence.link { cardId, evidenceId } → { path, expiresAt }`: un enlace relativo (`/evidence?card=…&ev=…&exp=…&sig=…`) firmado con HMAC y que caduca a los 15 minutos (`EvidenceLinks`).
  - `GET /evidence` en el mismo servidor que el WebSocket. Responde 403 si la firma no vale, 410 si caducó y 404 si el archivo ya no existe. Bun atiende los `Range` del video por sí solo.
  - Antes de servir, la ruta se comprueba otra vez (`BoardService.evidenceFile`): el archivo pudo volverse un enlace a otra parte después de adjuntarlo. Es la misma comprobación que `attachEvidence`.
  - El secreto es aleatorio por proceso: al reiniciar el hub, los enlaces viejos dejan de valer.
  - La firma HMAC sale a `shared/hmac.ts`. La usan los botones de las notificaciones (`ActionSigner`) y los enlaces.
- **App**:
  - `shared`: modelos del tablero, `BoardRepository` (se recarga al conectar y se actualiza con `board.changed`) y `EvidenceRepository` (pide el enlace y lo descarga). La descarga va por `HubFiles`, que es el borde de transporte. `HubFiles` y el WebSocket comparten el mismo `HttpClient`.
  - `ui/board`:
    - el tablero: siete columnas, filtro por proyecto y por veredicto, y un candado en Verified y Done;
    - el detalle de la tarjeta: cajón a la derecha en escritorio y pantalla completa en el móvil;
    - "Move to…", comentarios y "New card".
  - Bloquear pide el motivo antes de mandar el movimiento. Las reglas las aplica solo el hub: si rechaza un movimiento, el tablero muestra el motivo y el código (`needs_pass`, `transition`…).
  - `ui/evidence`: la imagen y el texto se ven en la app. El video, y lo que la app no sabe pintar, se abre con el visor del sistema (`LocalUriHandler`) usando el enlace firmado. Así no hace falta una dependencia de video. Al lado: el último veredicto, qué falta para avanzar y los demás archivos.
  - Sidebar: "Board" en el pie, con el número de tarjetas que esperan tu confirmación (están en Verified).
- **Fuera de esta pasada**:
  - arrastrar y soltar entre columnas;
  - "antes/después" lado a lado y marcas en el video;
  - el `.tsv` como tabla (ahora se ve como texto);
  - dar un veredicto desde la app;
  - "Pedir nueva verificación";
  - la última captura en la "Agent screen".

## Verificación
- **Hub**: `EvidenceLinks` con un enlace real por WebSocket y HTTP. Comprueba:
  - `206` con `Range: bytes=2-5` y `video/mp4`;
  - `403` con la firma alterada o con otra evidencia;
  - `410` cuando caduca;
  - `404` si el archivo desaparece.
  - `typecheck` limpio.
- **App**:
  - contrato estricto con `protocol/examples/board.json`;
  - `board.changed` en el repositorio y la URL del enlace a partir del hub emparejado;
  - la lógica del tablero (columnas, filtros, tipo de evidencia, hora relativa).
- **De punta a punta** (`app/scripts/e2e-board.sh`, sin Claude):
  - `hub/scripts/seed-board.ts` siembra en un hub real el escenario de `board.json`, con un PNG, un TSV y un MP4 de verdad en disco;
  - `BoardE2ETest` recorre la UI: el tablero, el rechazo `needs_pass`, la imagen y el texto servidos por el enlace firmado, Verified → Done confirmado por ti, una tarjeta nueva en Backlog, y el tablero y el detalle en el ancho de un móvil;
  - pide el video con `Range` y recibe `206`.
  - Las capturas quedan en `app/desktopApp/build/e2e-board/`.
- APK de Android compilado.

## Hallazgos del entorno (Windows)
- **Gradle** necesita `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=<una carpeta sin nombres 8.3>`. Si no, falla con `Unable to establish loopback connection`.
- **Bun 1.3.14 para Windows**:
  - `expect(promesa).rejects` se cuelga cuando el rechazo depende de E/S (WebSocket, fetch). Los tests del hub usan ahora `rejectionOf(p)` (`hub/test/fakes/rejection.ts`), que devuelve el error y falla si la promesa se resuelve.
  - `server.stop(true)` no resuelve nunca si el servidor cerró antes una conexión con código (el 4001 o el 4003), aunque el puerto queda libre al momento. `hub.close()` lo espera con un tope de 1 s.
  - Dos tests dependían de Linux:
    - una ruta con `/`: ahora compara con `basename`;
    - un enlace simbólico: en Windows pide modo desarrollador; sin permiso, ese caso se salta.
  - Con esto la suite del hub pasa en Windows salvo `control-android.test.ts`: sus scripts son bash para Linux (adb, kvm-turn).
- **`LocalHubTest`**: la comprobación de permisos POSIX no aplica en Windows.
