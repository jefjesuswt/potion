# 0042 — Navegador compartido (agente + usuario) y artefactos

## Contexto

Queríamos algo como los artefactos de Claude pero en local, y luego algo más amplio: un navegador de verdad, como el del escritorio de Claude, donde el agente navega cualquier sitio (google.com, la app del usuario en `localhost:3000`) y el usuario ve la misma página y puede hacer clic y escribir a la vez. Los artefactos (páginas HTML que publica un agente) son una URL más.

El cliente de escritorio es GPUI (`gpui/`), que no puede incrustar una vista web dentro de su ventana.

## Investigación (acotada)

| Opción | Resultado |
|---|---|
| **wry/WebKitGTK como hijo de la ventana GPUI** | No. En Linux wry necesita un contenedor GTK (`build_gtk`); GPUI dibuja con Blade/wgpu sobre su propia superficie Wayland, sin GTK. Wayland no tiene reparenting de ventanas (no hay XEmbed), así que no se puede meter una superficie de otro toolkit dentro. Solo funcionaría bajo X11/XWayland y quedaría flotando encima, desalineada al mover o redimensionar. |
| **Ventana nativa aparte (wry + tao)** | Funciona, pero es otra ventana en el escritorio del usuario, solo existe en el equipo del hub (el móvil no la ve) y el agente necesitaría otra vía para manejarla. |
| **Render fuera de pantalla: Chromium headless + CDP `Page.startScreencast`** | Elegida. Probado con Chromium 158 desde Bun: fotogramas JPEG de ~6–80 KB que solo se emiten cuando la página cambia, `Input.dispatchMouseEvent`/`dispatchKeyEvent` llegan a la página, y varias conexiones CDP (la del hub y la de chrome-devtools-mcp) conviven en el mismo navegador. |

## Decisión

### Hub: un Chromium por carpeta de proyecto
- `hub/src/browser/`: `chromium-process.ts` lanza `chromium --headless=new --remote-debugging-address=127.0.0.1 --remote-debugging-port=<libre>` con un perfil propio en `~/.potion/browser/<hash del proyecto>` (las sesiones iniciadas se conservan). `POTION_CHROMIUM` cambia el ejecutable. Headless: nunca abre ventanas en el escritorio del usuario.
- Arranca la primera vez que alguien lo pide: una sesión cuyo rol tiene `browser` en `hubTools`, o la app con `browser.open`. Vive hasta que se cierra el hub o se cae (entonces `browser.changed` con `running: false` y el error).
- `cdp-client.ts` (cliente CDP mínimo, sin dependencias), `browser-view.ts` (pestañas por `Target.setDiscoverTargets`, pestaña activa, screencast, input, historial), `browser-keys.ts` (tecla DOM → evento CDP; con Ctrl/Alt/Meta no manda texto, para que los atajos lleguen como atajos), `browser-service.ts` (un Chromium por proyecto, arranque y caída).

### Agente: chrome-devtools-mcp, no herramientas propias
- Las sesiones de Claude cuyo rol tiene `browser` (worker, coordinador, verificador) reciben un servidor MCP por stdio: `npx -y chrome-devtools-mcp@1.14.0 --browserUrl http://127.0.0.1:<port> --no-usage-statistics --no-performance-crux` (`browser-mcp.ts`; `POTION_BROWSER_MCP` cambia el comando). Da navegar, clic, escribir, snapshot de accesibilidad, capturas, consola y red sin escribir nada nuestro.
- Elegido frente a Playwright MCP (`--cdp-endpoint`) porque ya está instalado en esta máquina (plugin de Claude Code), conecta de forma perezosa en la primera llamada (el hub solo tiene que haber lanzado Chromium) y sus herramientas trabajan sobre el navegador entero, no sobre un contexto aislado, así que el usuario ve las mismas pestañas.
- `RuntimeStartSpec.mcpServers` es neutral; el runtime de Claude los añade a `mcpServers` y permite `mcp__browser` (no piden permiso). opencode y agy todavía no los reciben.
- Se añade al prompt una sección corta "Navegador compartido".

### App: pantalla e input por el WebSocket del hub
- Protocolo 0.25.0 (`hub/src/protocol/browser.ts`): `browser.open`, `browser.watch` (arriendo de 60 s; la app lo repite cada ~20 s mientras mira, así no hace falta saber qué conexión se fue), `browser.unwatch`, `browser.navigate`, `browser.history`, `browser.selectTab`, `browser.mouse`, `browser.key`; eventos `browser.changed` y `browser.frame` (JPEG en base64 con su tamaño en px CSS).
- `browser.watch` fija el tamaño de la página al de la vista (`Emulation.setDeviceMetricsOverride`), así un clic en el píxel (x, y) de la imagen es el (x, y) de la página.
- GPUI pinta los fotogramas como imagen en una pestaña "Browser" del panel derecho (barra con atrás/adelante/recargar/URL, pestañas, menú de artefactos) y reenvía ratón, rueda y teclado. Android puede hacer lo mismo con el mismo protocolo.

### Artefactos
- Herramienta del hub `artifact_publish { name, title?, entry, assets? }` → `artifact.publish`: copia el HTML y sus recursos (relativos a la carpeta del HTML; nada fuera del proyecto) a `<proyecto>/.potion/artifacts/<name>/v<N>/` con `artifact.json`. Tope de 20 MB por versión. Emite `artifact.changed`.
- Se sirven en el puerto del hub con **firma en la ruta** (como `EvidenceLinks`, pero la firma en la ruta en vez de en la query): `/artifacts/<exp>.<hmac>/<proyecto en base64url>/<name>/v<N>/<archivo>`. Así las rutas relativas del HTML heredan la firma. `HttpRoute` gana `prefix: true` para esto.
- `artifacts.list`, `artifact.open` (lo abre en el navegador del proyecto). Cuando sale una versión nueva, las pestañas que mostraban ese artefacto pasan a la nueva (`artifact-reload.ts`).

### Visor de artefactos (aparte del navegador)
- Como en Claude, los artefactos tienen su propia interfaz: galería (menú de abajo → "Artifacts") con vistas previas, y un visor a tamaño completo en el área principal. No usan el navegador del proyecto ni el panel derecho.
- El visor es otro Chromium del hub, con `projectDir` reservado `ARTIFACT_VIEWER` ("potion:artifact-viewer"): reutiliza `BrowserService`, `browser.watch`/`browser.mouse`/`browser.key` y la recarga con cada versión. El agente nunca recibe su puerto. `artifact.view` lo abre ahí; `artifact.open` sigue mandándolo al navegador del proyecto ("Open in browser" en el visor).
- Vistas previas: `artifact.thumbnail` devuelve un PNG por versión, hecho con `chromium --screenshot` (proceso corto, perfil propio en `~/.potion/browser/thumbnails`), al publicar y la primera vez que se pide. Se guardan en `<artefacto>/thumbs/v<N>.png`, fuera de las carpetas que se sirven.
- GPUI: `panel/screen.rs` es la pantalla en vivo (fotogramas + input) que usan el panel y el visor; `shell_screen.rs`, su lado del hub (watch, input, liberar texturas).

### Seguridad
- CDP escucha solo en 127.0.0.1 y nunca se expone por el listener de red del hub; la app no habla CDP. Cualquier proceso local del mismo equipo podría conectarse a ese puerto, igual que a cualquier Chrome con depuración remota: es el mismo límite de confianza que la terminal (0032).
- Los mensajes `browser.*` pasan por el Router tras el `hello` con token, como todo lo demás. Un agente con el navegador puede abrir cualquier URL: es exactamente la capacidad pedida.
- Artefactos: `Content-Security-Policy: sandbox allow-scripts allow-forms allow-modals allow-popups; default-src 'self' 'unsafe-inline' data: blob:; connect-src 'none'; frame-ancestors 'none'; form-action 'none'`. Sin `allow-same-origin` la página tiene origen opaco; `connect-src 'none'` corta fetch/XHR/WebSocket. Comprobado en Chromium real: `fetch("/health")` desde un artefacto falla.

### Lo que salió al probarlo en vivo
- Al navegar a otro sitio, Chromium cambia de proceso de render y el screencast se corta sin avisar: `BrowserView` lo vuelve a pedir en cada cambio de URL de la pestaña que se emite.
- Chromium puede dar ~45–60 fotogramas por segundo. El hub los confirma todos pero manda como mucho uno cada 66 ms (~15/s), siempre el último. GPUI guarda solo el último JPEG sin decodificar y lo decodifica una vez por pintado; sin esto, una ráfaga saturaba el hilo de la UI y la memoria crecía (2,3 GB en 6 min). Con los dos cambios se queda en ~225 MB.
- Google y DuckDuckGo tratan al Chromium headless como bot. No se esquiva: ver docs/features/browser.md.

## Consecuencias
- Chromium (~150–300 MB) por proyecto con el navegador abierto. Se cierra con el hub; no hay cierre por inactividad todavía.
- Los fotogramas se emiten por el bus a todos los clientes conectados (como `terminal.output`), también a los que no miran. Con un móvil conectado por datos esto gasta. Siguiente paso: suscripción por conexión.
- El primer uso de chrome-devtools-mcp descarga el paquete con npx si no está en caché.
