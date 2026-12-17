# Feature: Artifacts en la web (galería y visor)

> Tarjeta J6 (d6146314). Decisiones 0042 (navegador y artefactos) y 0054 (una sola web UI).

## Propósito
Ver desde la web (móvil, tableta y escritorio) las páginas HTML que publicaron los
agentes con `artifact_publish`: una galería con vista previa y un visor a pantalla
completa que pasa solo a la versión nueva. Se llega con el botón de la cabecera de
la portada (móvil) o desde la barra lateral (escritorio), como en Compose.

## Archivos
- `web/src/artifacts/ArtifactsScreen.tsx` — galería (ruta `/gallery`)
- `web/src/artifacts/ArtifactViewer.tsx` — visor (ruta `/gallery/view?project=<dir>&name=<nombre>`)
- `web/src/artifacts/store.ts` — estado: lista, vistas previas y `artifact.changed`
- `web/src/artifacts/artifacts.css`
- `web/src/home/HomeShortcuts.tsx` — botones de la cabecera de la portada (Artifacts; Routines de la J7 va a su lado)
- `web/src/shell/Sidebar.tsx` (`nav_artifacts`) y `web/src/shell/App.tsx` (rutas)
- Hub: `hub/src/artifacts/artifact-links.ts` — la CSP del enlace firmado permite `frame-ancestors 'self'` (la web del hub lo enmarca; nadie más)
- La ruta es `/gallery` porque `/artifacts/…` es del hub (enlaces firmados, `static-web.ts` RESERVED)
- Referencia Compose: `app/ui/.../artifacts/{ArtifactsScreen,ArtifactViewer,ArtifactWebView}.kt`, botón en `sessions/MobileHome.kt`
- Tests: `web/src/artifacts/artifacts.test.ts`, `web/e2e/visual-j6.spec.ts`, `hub/test/artifacts.test.ts`

## Mensajes del hub
- `artifacts.list {projectDir}` → `Artifact[]`, uno por cada `projectDir` de tus sesiones (como Compose).
- `artifact.thumbnail {projectDir, name}` → `{version, data}` (PNG en base64) o `null` (sin Chromium).
- `artifact.link {projectDir, name}` → `{path}` firmado de la última versión; el visor lo carga en un `<iframe sandbox>`.
- Evento `artifact.changed` (un `Artifact`): sube la tarjeta arriba, renueva su vista previa y, si está abierta, el visor carga la versión nueva.

## Datos de prueba
`web/e2e/visual-j6.spec.ts` sobre el hub de `compose-hub.ts` (Ada, Kai, Vera, Rex):
un proyecto temporal con una sesión de Kai y dos artefactos escritos en disco con su
vista previa ya hecha (`thumbs/vN.png`), los mismos de `docs/evidence/browser/android-3-galeria.png`:
- «Hola» (`hola`, v4, hace 31 min) y «Demo» (`demo`, v2, hace 2 h), con vista previa.
- El hub arranca sin Chromium: lo que se publica en vivo (v5 de «Hola») no tiene vista previa → «No preview yet» al recargar.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Botón en la portada | Abrir `/` en el móvil | En la cabecera, entre la lupa y «+»: `home_artifacts` (icono de documento, círculo de 44 px, label «Artifacts»). Mientras se busca no se pinta (como Compose) |
| 2 | Barra lateral | Ventana ≥ 840 px | `nav_artifacts` «Artifacts» (icono de documento) entre «Sessions» y «Settings»; elegido en `/gallery` y en el visor |
| 3 | Cargando | Abrir `/gallery` | `screen_header` «Artifacts» con `screen_back` (solo móvil, vuelve a la portada), «Web pages your agents published» y `artifacts_loading` «Loading artifacts…» |
| 4 | Galería | Hay artefactos | `artifacts_grid`: una tarjeta `artifact_card:<carpeta>/<nombre>` por artefacto, la versión más nueva primero. Vista previa de 160 px (imagen recortada), título y «vN · <carpeta> · 31 min ago». Una columna en el móvil; varias desde 560 px |
| 5 | Sin vista previa | El hub aún no la tiene o no tiene Chromium | En el hueco de la imagen, «No preview yet» en `muted` |
| 6 | Vacío | Ningún artefacto | `artifacts_empty` «No artifacts yet» y «Agents publish web pages with artifact_publish. They show up here.» |
| 7 | Error | Falla la lista | `artifacts_error` «Could not load artifacts. <motivo>» |
| 8 | Visor | Tocar una tarjeta | `artifact_viewer`: cabecera «<título> · vN» con `screen_back` (vuelve a `/gallery`) y la página en `artifact_screen` (`<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">`, sin `allow-same-origin`) a todo el ancho y alto. Mientras pide el enlace: `artifact_opening` «Opening…» |
| 9 | Versión nueva | El agente publica otra versión con el visor o la galería abiertos | La cabecera pasa a «· vN+1» y el iframe carga la nueva; en la galería la tarjeta sube y cambia «vN»; su vista previa pasa a la nueva cuando el hub la tiene (hasta entonces se queda la anterior, como Compose) |
| 10 | Visor sin artefacto | Enlace a uno que no existe o error del enlace | «Artifact not found.» o el motivo, en `artifact_opening` |
| 11 | Open in browser | Visor de un artefacto cuyo proyecto tiene una sesión tuya | `artifact_open_in_browser` en la cabecera: lo abre en el navegador compartido (`browser.md`, W9) |

Evidencia: parejas `artifacts-*` en `docs/visual/comparacion.md` (web en `docs/visual/web/`;
Compose solo tiene `compose/artifacts-light-phone.png`, copia de `docs/evidence/browser/android-3-galeria.png`)
y capturas extra (visor, v5 en vivo, sin vista previa, escritorio, vacío) en
`.potion/runs/d6146314-16fb-49e9-a080-16ddbae0fb4c/`.

## Fuera de alcance
- Botón Routines y su pantalla: J7.
- El visor del hub con fotogramas (`artifact.view`): la web tiene iframe, no lo necesita.
- Ver versiones viejas de un artefacto.
