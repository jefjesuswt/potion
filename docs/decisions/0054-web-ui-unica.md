# 0054 · Una sola UI web (React) servida por el hub; Tauri en escritorio, WebView en Android

**Estado:** aceptada · 2026-12-07 (decisión del usuario en formulario clarify)

## Contexto

Potion tiene hoy dos clientes nativos con la misma UI escrita dos veces:

- Android en Kotlin/Compose (`app/androidApp` + `app/shared` + `app/ui`, 116 archivos solo en `app/ui`, ~12,5k líneas).
- Escritorio en migración de Compose Desktop a GPUI/Rust (`gpui/`, plan en `docs/gpui-migration.md`, 6 fases, la Fase 0 ni siquiera arrancada).

Cada pantalla nueva entra primero en `docs/features/<feature>.md` y después se implementa dos veces (CLAUDE.md § *Paridad Android / GPUI*). El plan GPUI promete Wayland nativo y arranque rápido a cambio de reescribir red (`HubClient`), estado (`PotionGraph`) y 16 paquetes de UI, más un motor de mascotas de 2.286 líneas en `canvas`.

El usuario corta por lo sano (clarify 2026-12-07):

- **Una sola UI web: React + TypeScript + Vite.** Tipos del protocolo generados desde `protocol/schema/*.json`.
- **La sirve el hub** (mismo origen, mismo token de emparejamiento). Un deploy actualiza todos los clientes.
- **Escritorio: Tauri** (Rust + WebView del sistema). Dictado local con whisper.cpp como **comando nativo**, notificaciones, adjuntos.
- **Android: app nativa mínima + WebView + puente JS.** Kotlin solo para servicio en primer plano + WebSocket/notificaciones (0052), dictado en el dispositivo, selector de archivos.
- **Migración en paralelo, feature map a feature map** (los mapas de `docs/features/` son la spec). Corte cuando **chat + tablero + sesiones** tengan paridad; entonces se borran `gpui/` y `app/ui` (y `app/desktopApp`). Mientras, GPUI y Compose congelados (solo bugs graves).
- Tests e2e con **Playwright contra un hub de prueba** sustituyen a los tests de UI y entran en `.potion/harness.json`.

Esta decisión es solo documentación; el plan técnico vive en `docs/web-migration.md`.

## Decisión

### 1. Una sola UI web

- `web/` en la raíz del repo: **React + TypeScript + Vite**. Única implementación de todas las pantallas y estados de `docs/features/`.
- Los tipos del protocolo se **generan** desde `protocol/schema/*.json` (`bun run schema` ya genera los JSON desde `hub/src/protocol/`; `web/` añade `bun run gen` que produce `web/src/protocol/*.ts` con zod o valibot). Nunca se escriben a mano los sobres `{ type, id, payload }` / `ack` / `error`.
- El mismo código web corre en los tres sitios: navegador de escritorio (dev), ventana Tauri y WebView Android. Diferencias solo por **capacidades del puente** (`window.potionBridge`), nunca por fork de pantallas.
- Los feature maps siguen mandando: cada tarjeta de migración cita su `docs/features/<feature>.md` y cubre todas las filas de `## Estados esperados`. `scripts/invariants.ts` se extiende a `web/src/**.tsx` (ver `docs/web-migration.md` § Harness).

### 2. La sirve el hub

- El hub sirve `web/dist/` en el mismo `Bun.serve` que ya atiende `/ws`, `/health` y las rutas HTTP (`hub/src/api/ws-server.ts`): `GET /` → `index.html`, estáticos con caché larga y hash de Vite, resto salvo `/ws`, `/node`, `/pair`, `/attachments`, `/push/*`, `/artifacts/*` → `index.html` (SPA fallback).
- **Mismo origen, mismo token.** La web usa el token de emparejamiento existente (QR / PIN, `POST /pair`); se guarda en el store seguro de cada contenedor (Tauri Store cifrado / EncryptedSharedPreferences en Android / localStorage solo en dev). El WS hace el `hello` de siempre (`token`, `lastSeq?`, `client: "android" | "desktop"` de 0051). Sin login nuevo, sin cookie nueva, sin CORS.
- Un deploy (`scripts/deploy.ts`, feature `actualizar.md`) actualiza hub + web juntos: **todos los clientes quedan al día sin publicar en tiendas**.

### 3. Escritorio: Tauri

- Ventana Tauri (Rust + WebView del sistema: WebKitGTK en Linux). El frontend es el mismo `web/dist/`; el backend Tauri expone **solo** lo que la web no puede hacer sola (contrato en `docs/web-migration.md` § Puente):
  - `dictate_start/stop` → **whisper.cpp como comando nativo** (binario lateral, modelo `ggml-base-q5_1.bin` en `~/.potion/models/whisper/`, push-to-talk, 16 kHz mono). Nada de audio a la nube, nada de `cpal`/transcripción dentro del proceso UI.
  - `notify`, `pick_files`, `focus_presence`, deep links `potion://`.
  - Las notificaciones de escritorio del sistema entran en la Fase 4.2 (`docs/web-migration.md`): el mismo `PushPayload` del hub por `notify` Tauri. No quedan fuera.
- Sustituye al plan GPUI entero: no hay `gpui/src/ui/**`, no hay reescritura del protocolo en Rust, no hay motor de mascotas en `canvas` (las mascotas se dibujan en SVG/Canvas web una sola vez).

### 4. Android: WebView mínima + puente

- `app/androidApp` queda reducida a: `MainActivity` + WebView + puente JS (`@JavascriptInterface` / `evaluateJavascript`) + `NotificationRelayService` de 0052 (servicio en primer plano + WebSocket vivo) + dictado on-device de 0051 (`SpeechRecognizer.createOnDeviceSpeechRecognizer`, solo API 31+ con reconocimiento disponible) + selector de archivos para `POST /attachments`.
- Kotlin **no** implementa pantallas: solo puente. Todo lo visual y de estado es la web.

### 5. Migración en paralelo y corte

- Orden por feature maps, en paralelo al desarrollo normal; fases y dependencias en `docs/web-migration.md` § Fases. **Fase 0** = esqueleto `web/` + hub sirviendo `web/dist/` + Playwright en el harness.
- **Corte** cuando chat + tablero + sesiones tengan paridad verificada con Playwright + skills `verify-*`: se borran `gpui/` y `app/ui` (y `app/desktopApp`). `app/shared` (modelos/WS de Kotlin) se retira cuando la WebView Android ya no lo importe.
- **Mientras tanto, congelados**: en `gpui/` y `app/ui` solo bugs graves (crash, pérdida de datos, seguridad). Nada de pantallas nuevas ahí; van directas a `web/`.

### 6. Verificación: Playwright sustituye a los tests de UI

- `web/e2e/*.spec.ts` contra un **hub de prueba** (fixture, como `hub/scripts/smoke-noclaude.ts` + seed de `demo-seed.ts`): abre la web servida por ese hub y pulsa por test id (`data-testid` = test tags de los feature maps).
- Nuevos gates en `.potion/harness.json`: `web typecheck` (`tsc --noEmit`), `web tests` (vitest), `web e2e` (Playwright). En el corte, sustituyen a `app tests` (UI) y al gate `gpui tests`; el detalle del calendario está en `docs/web-migration.md` § Harness. Fase 0 solo **añade** el e2e sin quitar nada.

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| **Electron** | Chromium empaquetado (~120 MB) + proceso Node siempre vivo en 16 GB compartidos; Tauri usa la WebView del sistema y el hub ya es el backend. Nada que Electron aporte justifica su huella. |
| **PWA pura** | Sin servicio en primer plano con WebSocket vivo (0052 exige notificación fija y `BOOT_COMPLETED`), sin dictado on-device garantizado, sin selector de archivos con multipart controlado, sin deep links `potion://` fiables. La instalación sin tiendas se consigue igual sirviendo la web desde el hub. |
| **Capacitor** | Añade su propio runtime y su sistema de plugins entre la web y lo nativo, para acabar llamando al mismo WebView + al mismo servicio en primer plano. El puente propio (una interfaz JS mínima y auditada) es menos código y menos superficie que adoptar Capacitor. |
| **Big bang** (reescribir todo y cortar un día) | Semanas sin cliente usable y sin red de seguridad. La migración por feature maps con corte en chat+tablero+sesiones permite usar la web a diario desde la Fase 1 y revertir al cliente nativo si algo falla. |
| **Seguir con GPUI** (no migrar) | Coste: mantener dos implementaciones por feature para siempre. El cliente GPUI existe y tiene su batería de tests de UI (board, debate, chat, shell, kit propio); lo pendiente es la Fase 0 del plan de migración, no el cliente. La web única elimina la paridad doble en vez de cambiarla de lenguaje. |

## Consecuencias

- **`docs/gpui-migration.md` queda superado**: se conserva como histórico, pero sus Fases 0–5 no se ejecutan. En `gpui/` solo bugs graves hasta el borrado. La invariante de 300 líneas para `.rs` y el chequeo de feature map para GPUI siguen vigilando que no crezca nada nuevo allí.
- **0051 (dictado), parte GPUI, superada**: el §3 de 0051 prescribía captura con `cpal` + `whisper.cpp` vía `whisper-rs` **dentro** del cliente GPUI. Ahora el dictado de escritorio es un **comando nativo Tauri** que invoca el binario `whisper.cpp` (mismo modelo, misma política de privacidad: el audio no sale de la máquina, se descarta al terminar). La parte Android de 0051 (on-device, `source: "voice"`, `capabilities`) y el protocolo 0.38.0 **no cambian**: la web manda el mismo `source` y lee el mismo `welcome.capabilities`.
- **CLAUDE.md § *Paridad Android / GPUI*, superado**: donde decía «toda pantalla nueva entra en `docs/features/` y la cumplen Android y GPUI», ahora dice «entra en `docs/features/` y la cumple `web/` una sola vez; los puentes nativos solo exponen capacidades». Los mapas no se tocan: siguen sin acoplarse a plataforma (propósito, datos de prueba, estados, test tags, textos).
- **0052 intacta**: el servicio en primer plano + WebSocket vivo sigue siendo el transporte de notificaciones; ahora alimenta a una WebView en vez de a Compose. `push.notify`/`push.cancel`, canales, botones HMAC y deep links no cambian.
- **SPEC §14 y §18** se actualizan al aterrizar el código (nuevo § web en arquitectura, `web/` en estructura); esta decisión no los reescribe, solo fija el contrato que deberán reflejar.
- Riesgo principal: la WebView del sistema (versión vieja en algún Android) y el WebKitGTK de escritorio. Se mitiga fijando baseline (Chromium ≥ 120 / WebKitGTK 2.42) y con Playwright + `verify-potion-android`/`verify-potion-desktop` adaptados a pulsar la web por test id.

## Verificación

- Esta tarjeta (documentación): los dos documentos existen, citan las secciones exactas que cambian (arriba) y la lista de tarjetas de Fase 0 y 1 es lo bastante concreta para lanzarlas (criterio de «hecho» de la tarjeta).
- Implementación: cada tarjeta de fase trae sus specs Playwright por fila de `## Estados esperados` + captura/video en `.potion/runs/<tarjeta>/`; el corte chat+tablero+sesiones se verifica además con las skills `verify-potion-android` y `verify-potion-desktop` contra la web empaquetada (Tauri + WebView real).

## Fuera de esta versión

- Publicar en Play Store / Flathub / firmas de instaladores.
- Streaming de voz en escritorio (sigue push-to-talk + transcripción al soltar, 0051).
- Compartir la WebView entre varios hubs a la vez (un WebView = un hub emparejado).
