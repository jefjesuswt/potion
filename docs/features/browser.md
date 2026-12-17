# Feature: Navegador compartido y artefactos

> docs/decisions/0042. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Un navegador de verdad que comparten el agente y el usuario: el agente navega, prueba páginas y las apps del usuario con las herramientas de chrome-devtools-mcp, y el usuario ve la misma página en vivo en la app y puede hacer clic y escribir en ella a la vez. Los artefactos (páginas HTML que publica un agente) son una URL más que se abre en ese navegador.

## Archivos
- `hub/src/browser/` — Chromium por proyecto (`chromium-process.ts`), cliente CDP (`cdp-client.ts`), pantalla e input (`browser-view.ts`), servicio (`browser-service.ts`), MCP para las sesiones (`browser-mcp.ts`)
- `hub/src/artifacts/` — almacén versionado (`artifact-store.ts`), enlaces firmados y CSP (`artifact-links.ts`), vistas previas (`artifact-thumbnails.ts`)
- `hub/src/protocol/browser.ts` — mensajes `browser.*`, `artifacts.*` y eventos
- `gpui/src/ui/panel/browser.rs` (pestaña), `gpui/src/ui/panel/browser_input.rs` (teclas y clics → CDP), `gpui/src/ui/shell_browser_actions.rs` (llamadas al hub y arriendo del watch), `gpui/src/state/browser_state.rs` (estado; decodifica solo el último fotograma, una vez por pintado), `gpui/src/protocol/browser.rs`, `gpui/src/ui/artifacts.rs` + `gpui/src/ui/shell_artifact_actions.rs` + `gpui/src/state/artifacts_state.rs` (galería y visor), `gpui/src/ui/panel/screen.rs` + `gpui/src/ui/shell_screen.rs` (pantalla en vivo que comparten el panel y el visor)
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/Browser.kt`, `.../data/BrowserRepository.kt` (navegador), `.../data/ArtifactRepository.kt` (galería, vistas previas, enlace firmado)
- Android/Compose: `app/ui/.../browser/LiveScreen.kt` (fotogramas, toque = clic, arrastre = scroll), `.../browser/BrowserView.kt` (pestaña "Browser" de la hoja de la sesión, con barra de URL y "Type into the page"), `.../artifacts/ArtifactsScreen.kt` (galería), `.../artifacts/ArtifactViewer.kt` + `ArtifactWebView` (Android: `WebView` en el enlace firmado; escritorio Compose: el visor del hub)
- web: `web/src/browser/` (`BrowserView.tsx` pestaña, `LiveScreen.tsx` pantalla en vivo, `useBrowser.ts` estado, `screenWatch.ts` arriendo de fotogramas, `pageInput.ts` ratón y teclas → `browser.*`), pestaña en `web/src/panel/AgentPanel.tsx`, «Open in browser» en `web/src/artifacts/ArtifactViewer.tsx`; tests `web/src/browser/browser.test.tsx`, e2e `web/e2e/browser.spec.ts` y `web/e2e/visual-browser.spec.ts`
- `hub/scripts/browser-demo.ts` — prueba a mano sin agente contra un hub en marcha
- tests: `hub/test/browser.test.ts`, `hub/test/artifacts.test.ts`, `hub/test/coordinator.test.ts` (el rol recibe el MCP), `gpui/src/ui/panel/browser_test.rs`, `gpui/src/ui/artifacts_test.rs`, `app/shared/src/commonTest/kotlin/dev/potion/shared/BrowserRepositoryTest.kt`

## Datos de prueba
- Hub corriendo con `chromium` en el PATH (o `POTION_CHROMIUM`). Una sesión de Claude de una persona con rol worker, coordinador o verificador (tienen `browser` en `hubTools`).
- Pedirle: "abre google.com y busca potion mcp". Para artefactos: "publica un artefacto `demo` con una página HTML que diga Hola".
- Sin agente: `bun hub/scripts/browser-demo.ts` publica un artefacto y navega como lo haría un agente.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Pestaña Navegador | Sesión → icono de monitor `open_browser_btn` de la barra de la sesión (la barra cubre el chat y el panel derecho; el panel no tiene pestañas propias) | Barra con `browser_back`, `browser_forward`, `browser_reload`, `browser_url` y la pantalla `browser_screen` |
| 2 | Sin navegador | El proyecto aún no tiene navegador | Texto "No browser open for this project." y botón `browser_start` "Open browser" |
| 3 | En vivo | El agente navega (o el usuario escribe una URL y pulsa Enter) | `browser_screen` muestra la página y se actualiza sola; la URL y el título de la pestaña cambian |
| 4 | Pestañas | El agente abre otra página (`new_page`) | Una fila de pestañas `browser_tab:<id>`; la activa resaltada; clic cambia de pestaña |
| 5 | Clic y teclado del usuario | Clic en `browser_screen` y escribir | El clic llega a la página (mismas coordenadas) y las teclas, al campo enfocado |
| 6 | Galería de artefactos | Menú de abajo del sidebar → `nav_artifacts` "Artifacts" | Página con una tarjeta `artifact_card:<proyecto>/<nombre>` por artefacto (de todos los proyectos con sesiones): vista previa, título y "vN · proyecto · 9 h ago" (en español "hace 9 h"). Sin vista previa todavía: "No preview yet". Sin artefactos: `artifacts_empty` "No artifacts yet" |
| 6b | Visor de artefacto | Clic en una tarjeta | El artefacto a tamaño completo en el área principal (`artifact_screen`, su propio Chromium, no el del agente), cabecera con título y "vN · proyecto", `artifact_open_in_browser` "Open in browser" (si el proyecto tiene sesiones) y `artifact_close` "✕" (vuelve a la galería). Mientras carga: "Opening…" |
| 7 | Artefacto nuevo | El agente publica otra versión | El visor y cualquier pestaña del navegador que lo mostraban pasan solos a la nueva versión; la vista previa de la galería también, aunque la galería esté abierta |
| 8 | Error | Chromium no está instalado o se cae | Aviso con el error y botón `browser_start` "Open browser" |

## Estados en la web (tarjeta 41ef5f18)
Valen los estados 1–5, 6b y 8 de arriba, con los mismos textos y test tags, salvo lo que dice esta tabla. Se ve por
fotogramas (`browser.frame`), como Compose: un iframe de la página no sería el navegador del agente.

Datos: `web/e2e/visual/browser-seed.ts`: el hub de `compose-hub.ts` con su Chromium real y una página servida en 127.0.0.1.

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| W1 | Pestaña | `open_agent_btn` → `panel_tab_browser` «Browser» | La última pestaña del panel. Llena el alto: barra, pestañas, `browser_screen` y, abajo, `browser_type` «Type into the page» con `browser_type_send` «Send» |
| W2 | Sin navegador | Estado 2 | Texto y `browser_start`; mientras arranca, «Opening…» y el botón deshabilitado. Entrar en la pestaña no arranca Chromium |
| W2b | Chromium se cae | Estado 8 | Siempre el motivo del hub («Chromium exited.»), aunque antes hubiera otro error a la vista |
| W3 | En vivo | Estado 3 | `browser_screen` pinta el último fotograma, sin deformarlo. Hasta el primero: «Loading page…». Enter en `browser_url` navega; lo que se está escribiendo no lo pisa una navegación del agente. Si falla: el motivo en `browser_error` (una frase: «That isn't a web address.»), con lo escrito en su sitio para corregirlo. Los dos se van en cuanto la página cambia por otro lado (atrás, recargar, un enlace, otra pestaña, el agente) |
| W4 | Ratón y teclado | Pantalla con ratón | Clic, doble clic, arrastre, rueda y paso del ratón llegan a la página; con la pantalla enfocada, también las teclas y lo que se pega. Escape va a la página y no cierra la hoja; Mayús+Tab sale de la pantalla |
| W5 | Táctil | Pantalla táctil | Tocar = clic y arrastrar = scroll, sin hacer clic al soltar. «Type into the page»: Enter escribe y manda Enter; «Send» solo escribe |
| W6 | Nadie mira | Cerrar el panel, cambiar de pestaña o dejar la web en segundo plano | `browser.unwatch`: el hub deja de mandar fotogramas. Al volver se piden otra vez y sale uno nuevo aunque la página no haya cambiado |
| W7 | Sin hub | Se corta la conexión | `browser_notice` sobre el último fotograma, «Can't reach the hub…» y «Retry»; los clics y las teclas de mientras tanto se pierden, no se mandan al volver. Al volver se pide el estado de nuevo |
| W8 | Sin carpeta | Sesión sin proyecto | «This session has no project folder, so it has no browser.» |
| W9 | Open in browser | `artifact_open_in_browser` en el visor (estado 6b) | Abre el artefacto en el navegador del proyecto y va a la sesión tuya más reciente de ese proyecto con la pestaña Browser delante. Sin ninguna sesión tuya en él, el botón no sale. Si falla: el motivo en `artifact_browser_error` |

El campo de dirección dice «Address», no «Address or search» como Compose: el hub no busca, solo abre direcciones.

## Evidencia
`docs/evidence/browser/` (GPUI real contra un hub local y una sesión real de Kai con Sonnet, 2026-11-25):
- `0-artefacto-v2-en-el-panel.png` — artefacto servido por el hub en la pestaña; el `fetch` al hub falla por la CSP ("✓ sin acceso al hub").
- `1-pestana-navegador.png` — pestaña abierta, Chromium en `about:blank`.
- `2-agente-busca-en-wikipedia.png` — Kai abre en.wikipedia.org, hace clic en el buscador, escribe y pulsa Enter con `mcp__browser__*`; el panel lo enseña en vivo.
- `3-clic-del-usuario-llega-a-la-pagina.png` — clic del usuario en el enlace "Anthropic" del panel: la página navega (y el agente, al preguntarle, dice que está en "Anthropic - Wikipedia").
- `4-artefacto-v2-recargado-solo.png` — Kai publica `hola` v1, la abre, publica v2 y la pestaña pasa sola a v2.
- `7-menu-con-artefactos.png` — "Artifacts" en el menú de abajo del sidebar.
- `8-galeria-de-artefactos.png` — la galería con las vistas previas que genera el hub.
- `9-visor-de-artefacto.png` — un artefacto abierto en el visor, a tamaño completo.
- `10-visor-recarga-v3.png` — se publica v3 y el visor se recarga solo.
- `6-navbar-sobre-chat-y-panel.png` — la barra de la sesión va encima del chat y del panel; sus iconos cambian el panel sin moverlo.

Google y DuckDuckGo responden al Chromium headless con su página anti-bots ("unusual traffic" / "bots use DuckDuckGo too"). El agente se para ahí y no la resuelve; Potion tampoco la esquiva (ni cambiando el user agent ni nada parecido). Con el navegador compartido, el usuario puede resolverla él mismo en el panel si quiere. Por eso la prueba de búsqueda usa el buscador de Wikipedia.

### Android (Pixel en el emulador, mismo hub)
- `android-1-navegador-en-vivo.png` — pestaña "Browser" de la hoja de la sesión: la página del Chromium compartido, maquetada al ancho del móvil. Un toque en "Talk" navegó, arrastrar desplazó la página.
- `android-2-escribir-en-la-pagina.png` — toque en el buscador de Wikipedia y "Potion" escrito con "Type into the page" + Enter: resultados.
- `android-3-galeria.png` — botón "Artifacts" de la barra de arriba de la portada → galería con vistas previas.
- `android-4-visor-recarga-v5.png` — el visor (WebView en el enlace firmado) pasa solo a la v5 al publicarse.

En el móvil, "Artifacts" es un icono de la barra de arriba de la portada (el móvil no tiene el menú de abajo; lo demás vive en Settings).

## Seguridad
- El puerto CDP escucha solo en 127.0.0.1; la app nunca habla CDP: pantalla e input pasan por el WebSocket autenticado del hub.
- Los artefactos se sirven por enlace firmado en la ruta (como la evidencia) con `Content-Security-Policy: sandbox` y `connect-src 'none'`: la página no puede llamar a la API del hub.

## Búsqueda web
Para buscar en la web sin chocar con los bloqueos anti-bots de Google o DuckDuckGo en Chromium headless, los cuatro roles (`coordinador`, `revisor`, `verificador` y `worker`) disponen de la herramienta MCP `web_search` en el hub, conectada a un **SearXNG local**.

- **Contenedor Podman:** SearXNG se levanta con `podman start searxng`. Si el contenedor `searxng` existe y no responde al arrancar el hub, el hub lo inicia en segundo plano automáticamente (y la app puede consultar su estado o hacer `start` / `stop` / `restart` con `search.status` y `search.control`).
- **Configuración (`~/.potion/config.yaml`):**
  - `search.searxngUrl`: URL del SearXNG local (también vía variable de entorno `POTION_SEARXNG_URL`; por defecto `http://127.0.0.1:8888`).
  - `search.autostart`: `true` por defecto; ponlo en `false` para que el hub no intente arrancar el contenedor al inicio.

## Fuera de alcance
- opencode y agy: no reciben el MCP del navegador todavía.
- Descargas, diálogos de archivo, audio.
