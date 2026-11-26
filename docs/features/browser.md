# Feature: Navegador compartido y artefactos

> docs/decisions/0040. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Un navegador de verdad que comparten el agente y el usuario: el agente navega, prueba páginas y las apps del usuario con las herramientas de chrome-devtools-mcp, y el usuario ve la misma página en vivo en la app y puede hacer clic y escribir en ella a la vez. Los artefactos (páginas HTML que publica un agente) son una URL más que se abre en ese navegador.

## Archivos
- `hub/src/browser/` — Chromium por proyecto (`chromium-process.ts`), cliente CDP (`cdp-client.ts`), pantalla e input (`browser-view.ts`), servicio (`browser-service.ts`), MCP para las sesiones (`browser-mcp.ts`)
- `hub/src/artifacts/` — almacén versionado (`artifact-store.ts`), enlaces firmados y CSP (`artifact-links.ts`)
- `hub/src/protocol/browser.ts` — mensajes `browser.*`, `artifacts.*` y eventos
- `gpui/src/ui/panel/browser.rs`, `gpui/src/ui/panel/browser_input.rs`, `gpui/src/state/browser_state.rs`, `gpui/src/protocol/browser.rs`
- `app/shared/.../BrowserRepository.kt` — protocolo y repositorio (Android aún sin pantalla)
- tests: `hub/test/browser.test.ts`, `hub/test/artifacts.test.ts`, `gpui/src/ui/panel/browser_test.rs`

## Datos de prueba
- Hub corriendo con `chromium` en el PATH (o `POTION_CHROMIUM`). Una sesión de Claude de una persona con rol worker, coordinador o verificador (tienen `browser` en `hubTools`).
- Pedirle: "abre google.com y busca potion mcp". Para artefactos: "publica un artefacto `demo` con una página HTML que diga Hola".
- Sin agente: `bun hub/scripts/browser-demo.ts` publica un artefacto y navega como lo haría un agente.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Pestaña Navegador | Sesión → panel derecho → `tab_browser` "Browser" | Barra con `browser_back`, `browser_forward`, `browser_reload`, `browser_url` y la pantalla `browser_screen` |
| 2 | Sin navegador | El proyecto aún no tiene navegador | Texto "No browser open for this project." y botón `browser_start` "Open browser" |
| 3 | En vivo | El agente navega (o el usuario escribe una URL y pulsa Enter) | `browser_screen` muestra la página y se actualiza sola; la URL y el título de la pestaña cambian |
| 4 | Pestañas | El agente abre otra página (`new_page`) | Una fila de pestañas `browser_tab:<id>`; la activa resaltada; clic cambia de pestaña |
| 5 | Clic y teclado del usuario | Clic en `browser_screen` y escribir | El clic llega a la página (mismas coordenadas) y las teclas, al campo enfocado |
| 6 | Artefactos | Menú `browser_artifacts` "Artifacts" | Lista de artefactos del proyecto `artifact:<name>` con su versión ("v2"); clic la abre en el navegador |
| 7 | Artefacto nuevo | El agente publica otra versión | Si la pestaña mostraba ese artefacto, se recarga con la nueva versión |
| 8 | Error | Chromium no está instalado o se cae | Aviso con el error y botón `browser_start` "Open browser" |

## Seguridad
- El puerto CDP escucha solo en 127.0.0.1; la app nunca habla CDP: pantalla e input pasan por el WebSocket autenticado del hub.
- Los artefactos se sirven por enlace firmado en la ruta (como la evidencia) con `Content-Security-Policy: sandbox` y `connect-src 'none'`: la página no puede llamar a la API del hub.

## Fuera de alcance
- Pantalla en Android (el repositorio y el protocolo ya están en `app/shared`).
- opencode y agy: no reciben el MCP del navegador todavía.
- Descargas, diálogos de archivo, audio.
