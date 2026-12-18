# Migración a una sola UI web (React) — plan técnico

> Decisión: `docs/decisions/0054-web-ui-unica.md` (aceptada 2026-12-07). Este documento es el plan de ejecución.
> Estado: plan; Fase 0 pendiente. Mientras, `gpui/` y `app/ui` congelados (solo bugs graves).

---

## 1. Arquitectura

```
┌──────────────────────────────┐      HTTPS/WS mismo origen      ┌─────────────────────────────────┐
│ Web única (React+TS+Vite)    │◄──── servida por el hub ────────►│ Hub (Bun + TS, sin cambios de    │
│  web/dist/                   │      / → index.html              │ negocio): Agent SDK, SQLite,    │
│  · Tauri (desktop Linux)     │      /ws (el de siempre)        │ permisos, kanban, push, MCP     │
│  · WebView (Android mínima)  │      /pair /attachments /push/* │ + estáticos web/                │
│  · navegador (dev)           │      token de emparejamiento    │                                 │
└──────────────────────────────┘                                 └─────────────────────────────────┘
```

### 1.1 `web/` en el repo

- `web/` vive en la raíz junto a `hub/`, `app/`, `gpui/`, `protocol/`. Stack fijado: **React 19 + TypeScript 5 + Vite 6 + React Router + Zustand** (estado por dominio, un store por repositorio del viejo `PotionGraph`) **+ TanStack Virtual** (listas virtualizadas: chat, sesiones, tablero) **+ xterm.js** (terminal) **+ markdown** (`react-markdown` + `remark-gfm`, bloques de código con copiar).
- Tipos del protocolo **generados**: `hub/scripts/export-schema.ts` ya produce `protocol/schema/*.json`; nuevo `web/scripts/gen-protocol.ts` genera `web/src/protocol/gen/*.ts` (zod) y falla si el JSON cambió sin regenerar. El `HubClient` web (`fetch` + `WebSocket` nativo) valida `ack`/`error`/`welcome` contra esos tipos. Versión de protocolo soportada: la de `hub/src/protocol/index.ts` (`PROTOCOL_VERSION`, hoy 0.43.0: incluye `card.archive`/`unarchive`, `board.archived`, campo `environment` y `nodeId`); la web lee `welcome.capabilities` para mostrar micrófono/`+`, igual que los clientes actuales.
- Misma política de producto: sin cuentas, sin nube, todo en localhost + Tailscale; el hub nunca recibe audio (0051) ni tokens OAuth (§15 SPEC).

### 1.2 Cómo la sirve el hub

- En `hub/src/api/ws-server.ts` (`Bun.serve`): nuevo `StaticWeb` (`hub/src/web/static-web.ts`) como `HttpRoute[]`:
  - `GET /` y `GET /index.html` → `web/dist/index.html` (no-cache).
  - `GET /assets/*` → ficheros con `Content-Type` correcto + `Cache-Control: public, max-age=31536000, immutable` (Vite los hashea).
  - Cualquier `GET` que no sea `/ws`, `/node`, `/health`, `/pair`, `/attachments`, `/push/*`, `/artifacts/*`, `/assets/*` → `index.html` (fallback SPA para rutas `/board`, `/session/<id>`, `/card/<id>`).
  - `404` para métodos no GET sobre esas rutas.
- Origen de los ficheros: `process.env.POTION_WEB_DIR ?? <hub>/../web/dist` (dev: proxy de Vite a `localhost:5173` con `POTION_WEB_DEV=1`; prod/empaquetado: `dist` copiado junto al binario). Si `dist` no existe, `/` responde `503` con texto «Web UI not built. Run `bun run build` in web/» (el `/ws` y el resto del hub siguen funcionando: los clientes viejos no se rompen).
- Seguridad: mismo origen → **sin CORS nuevo**; `Content-Security-Policy: default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'` (los estilos en línea son de xterm.js); sin `X-Frame-Options` (Tauri/WebView la cargan directo, no en iframe). Los adjuntos y la evidencia siguen por `POST /attachments` y `GET` firmado (`evidence.link`), no por la web estática.

### 1.3 Autenticación (la misma de hoy)

- La web no inventa login: usa el **token de emparejamiento** (`~/.potion/token`, QR/PIN, `POST /pair`). Primera apertura sin token → pantalla de emparejar (reutiliza contrato `pairing.info` + `POST /pair`, feature `browser.md`/ajustes).
- Guardado por contenedor: Tauri → `tauri-plugin-store` (fichero `0600`); Android → `EncryptedSharedPreferences`; dev en navegador → `localStorage`. El token solo viaja en `hello` por WS y en `Authorization: Bearer` a `/attachments`, como hoy.
- El WS es el mismo: `hello { token, lastSeq?, client }` (`client: "desktop"` en Tauri, `"android"` en WebView, 0051 §2), `client.presence { foreground }` (foco de ventana Tauri / `onResume/onPause` WebView, 0052 §9), replay por `lastSeq`, `permission.requested/resolved`, `board.changed`, `push.notify/cancel` a Android en segundo plano.

### 1.4 Puente nativo (contrato)

La web detecta `window.potionBridge?.caps: BridgeCap[]`. Sin puente (navegador dev) esas acciones muestran el aviso del mapa (`voice_unavailable`, `attach_unsupported`, «Desktop notifications are not available yet»). Contrato JS (las tres implementaciones —Tauri command, Android `@JavascriptInterface`, stub web— responden lo mismo):

```ts
type BridgeCap = "dictate" | "notify" | "pick_files" | "presence" | "links" | "store";
interface PotionBridge {
  caps: BridgeCap[];
  /** Tauri: comando nativo whisper.cpp · Android: SpeechRecognizer on-device · devuelve texto final */
  dictate(params: { lang?: string }): Promise<{ text: string; source: "voice" }>;
  /** Tauri: notificación del sistema con botones; Android: delega al servicio (él la construye) */
  notify(payload: PushPayload): Promise<void>;
  /** Retira el aviso con ese tag (`push.cancel`: permiso resuelto, plan respondido, turno nuevo) */
  cancel_notification(tag: string): Promise<void>;
  /** Abre selector nativo, sube por POST /attachments (sessionId|draftId) y devuelve los ids */
  pick_files(params: { sessionId?: string; draftId?: string; existingCount?: number; existingBytes?: number }): Promise<{ ids: string[]; files?: Array<{ id: string; name: string; size: number; mime: string; kind: string }> }>;
  set_presence(foreground: boolean): Promise<void>;   // foco / primer plano
  open_link(url: `potion://${string}`): Promise<void>; // potion://session/<id> | potion://card/<id>
  get_token(): Promise<string | null>;                // store seguro del contenedor
  set_token(token: string): Promise<void>;
}
```

Lista de capacidades por plataforma (quién implementa qué):

| Capacidad | Web sola | Tauri (desktop) | Android (WebView) |
|---|---|---|---|
| Dictado | ❌ (sin micrófono en la web) | ✅ comando nativo whisper.cpp (`whisper.cpp` binario lateral, `ggml-base-q5_1.bin` ~57 MB en `~/.potion/models/whisper/`, push-to-talk; 0051 §3 con `cpal`→comando) | ✅ `SpeechRecognizer.createOnDeviceRecognitionAPI` (API 31+, 0051 §3) |
| Notificaciones sistema | ❌ (avisos in-app) | ✅ `notify` + `cancel_notification` (libnotify, botones HMAC, clic → deep link; §1.4.1) | ✅ `NotificationRelayService` + WS vivo + canales `potion_*` + botones HMAC `POST /push/permission` (0052, sin cambios) |
| Adjuntos | parcial (input file en dev) | ✅ diálogo nativo + subida multipart | ✅ selector (`GET_CONTENT`) + subida multipart |
| Presencia / foco | ❌ | ✅ foco de ventana → `client.presence` | ✅ `onResume/onPause` + `BOOT_COMPLETED` + exención batería (0052) |
| Deep links `potion://` | router interno | ✅ abrir sesión/tarjeta; pendiente si sin emparejar | ✅ `intent-filter` + enlace pendiente (0052 §6) |
| Token seguro | localStorage (dev) | ✅ store `0600` | ✅ Keystore/EncryptedSharedPreferences |
| Todo lo demás (chat, tablero, terminal xterm.js, diff, markdown, pairing QR) | ✅ web | web | web |

#### 1.4.1 Contrato `notify` en Tauri (notificaciones de escritorio, en alcance: Fase 4.2)

Mismo `PushPayload` que Android (0052 §2: `v, kind, title, body, tag, sessionId?, cardId?, priority?, actions?`), sin transporte nuevo: llega por el WebSocket ya abierto. Diferencias con Android:

- **Mostrar**: `tauri-plugin-notification` (libnotify). Un aviso por `tag`: mismo `tag` sustituye al anterior (turnos), salvo permisos/planes/preguntas que no se colapsan entre sí. Mapeo canales→urgencia: `potion_permissions`/`potion_errors` → `Critical`, resto → `Normal`. Con `detail: minimal` (por defecto) el cuerpo no lleva comando ni ruta; `defaultToNo` nunca ofrece Aprobar.
- **Botones Aprobar/Denegar** (solo `kind: "permission"` con `detail: full` y sin `defaultToNo`): la acción llama al comando Tauri con `{ requestId, decision, sig }` que ya trae el sobre (0052 §5) y hace `POST /push/permission`; el token del hub nunca sale del store. Mismo resultado que en Android: éxito → retira; 403/409 → retira sin molestar; fallo de red → conserva y añade «No se pudo contactar con el hub».
- **Clic**: abre `potion://session/<id>` / `potion://card/<id>` vía `open_link` (pendiente si sin emparejar, 0052 §6).
- **Retirada**: `push.cancel { tag }` → `cancel_notification(tag)`.
- **Prueba**: `push.test {}` muestra la notificación aunque la ventana tenga foco (igual que en Android con la app abierta).
- **Nada si la ventana tiene foco**: el hub solo manda a conexiones sin `foreground` (0052 §3/§9); la web también descarta lo que llegue justo al recuperar foco. Sin servicio que mantener vivo ni Doze: el hub en el mismo PC hace de transporte.

---

## 2. Estructura de carpetas

```
web/
  package.json                 # react, vite, vitest, playwright, zod (fijados + lock)
  vite.config.ts               # base "./", build a ../hub/web-dist o dist/
  index.html
  scripts/gen-protocol.ts      # genera src/protocol/gen/*.ts desde protocol/schema/*.json
  src/
    main.tsx                   # router + theme + bridge stub
    protocol/gen/*.ts          # GENERADO, no editar (tipos + zod del WS/HTTP)
    client/hub.ts              # HubClient: hello/lastSeq, id/replyTo, timeout 30s, backoff+retryNow, presence
    state/*.ts                 # sessions, transcript, personas, board, debates, routines, terminal, env (un store por dominio)
    theme/tokens.ts            # tokens Light/Dark exactos de PotionColors.kt
    kit/*.tsx                  # pills, badges, botones, snackbars, RequestCard (feature componentes.md)
    shell/*.tsx                # layout 3 paneles + sidebar + conexión + avisos
    chat/*.tsx                 # feed, markdown, compositor (@ / /, modelo/esfuerzo/modo), pie, jump-to-latest
    board/*.tsx                # columnas, drag&drop, detalle, pipeline, gates, arena, evidencia
    panel/*.tsx                # diff/changes, environment+repohealth, terminal xterm + tasks
    debates/*.tsx personas/*.tsx routines/*.tsx memory/*.tsx settings/*.tsx
    mascot/*.tsx               # SVG/Canvas único (sustituye ui/mascot + gpui canvas)
    bridge/*.ts                # window.potionBridge: tipos, stub web, cliente Tauri, cliente Android
  e2e/*.spec.ts                # Playwright por feature map (data-testid = test tags)
  e2e/fixtures/seed.ts         # seed del hub de prueba (reutiliza hub/scripts/demo-seed.ts)
tauri/                          # (en raíz, no en web/) ventanas, comandos dictate/notify/pick_files, empaquetado .desktop
  src-tauri/commands/dictate.rs # invoca whisper.cpp lateral, 16kHz mono, descarta audio
app/androidApp/                # WebView + PotionBridge + NotificationRelayService (sin Compose de pantallas)
```

Límites (invariantes, §5): `web/src/**.tsx?` ≤ 300 líneas por archivo de producción (tests `*.test.*` y `protocol/gen/*` excluidos), igual que hoy para `.kt`/`.rs`.

## 3. Componentes base (una sola vez)

- `kit/`: `Pill`, `Badge`, `IconButton`, `Snackbar`, `RequestCard` (permiso / clarify-preguntas / plan-revisable, feature `tarjeta-de-peticion.md`), `AttachmentChip`, `GateRow`, `PipelineDots`, `VerdictCard`, `DeepLink` — props documentadas, sin lógica de red dentro (reciben datos + callbacks).
- Tablas de estados y `data-testid`: **iguales a los test tags de `docs/features/`** (p. ej. `stop_session`, `jump_to_latest`, `new_chat_folder`, `card_blocked_by`, `session_list_archived`). Playwright y las skills `verify-*` pulsan esos ids; cambiar un tag exige cambiar su feature map.

## 4. Cómo se verifica

- **Unitarias**: vitest por store/componente (`web/src/**/*.test.tsx`), corren en `web tests`.
- **E2E**: Playwright (`web/e2e/*.spec.ts`) contra un **hub de prueba** en puerto efímero: `bun hub/scripts/smoke-noclaude.ts`-like + seed (`demo-seed.ts`) con sesiones/tarjetas/permisos de mentira; la web se sirve desde ese hub (el mismo `StaticWeb`). Cada spec cubre las filas de `## Estados esperados` de su feature map y usa `data-testid`.
- **Skills**: `verify-potion-android` y `verify-potion-desktop` pasan a abrir la web empaquetada (WebView real / ventana Tauri) en vez de Compose/GPUI, pero mantienen su contrato (test tags, `screencap`/`grim`, `logcat`, video en `.potion/runs/<tarjeta>/`). `verify-feature` sigue leyendo el feature map.
- **Evidencia por tarjeta**: specs en verde + capturas + video + `decisions.tsv`, en `.potion/runs/<id>/`.

## 5. Cambios al harness (`.potion/harness.json`)

Fase 0 (añadir, sin quitar nada):

```json
{ "name": "web typecheck", "run": "bunx tsc --noEmit -p .", "cwd": "web", "timeoutSec": 300, "on": ["turn", "review"] },
{ "name": "web tests", "run": "bun test", "cwd": "web", "timeoutSec": 600 },
{ "name": "web e2e", "run": "bunx playwright test", "cwd": "web", "timeoutSec": 1800, "on": ["review"] }
```

Corte (cuando chat+tablero+sesiones tengan paridad, §6 Fase 1): se **retiran** `gpui tests` y `app tests` de UI (se conserva lo que siga vivo: `hub *`, `invariants`, `e2e hub smoke`, `e2e board` hasta que lo sustituya el e2e web). `scripts/invariants.ts`: `isSourceFile` y `checkFeatureMap` aceptan `web/src/**.tsx?` (mismo límite 300 y misma exigencia de feature map para archivos UI nuevos); `checkFeatureMapDocs` sin cambios (los mapas siguen mandando).

## 6. Fases y tarjetas

Regla: **una tarjeta por feature map o grupo pequeño**, cita su mapa, cubre todas sus filas de estados, trae specs Playwright + capturas. `after` encadena dentro de cada fase (0053 §4).

### Fase 0 — Esqueleto + hub sirviendo web/ + Playwright en el harness (3 tarjetas)

| # | Tarjeta | Mapa(s) | Hecho cuando |
|---|---|---|---|
| 0.1 | Esqueleto `web/`: Vite+React+TS, tema, router, `HubClient` (hello/lastSeq/backoff/presence) + `gen-protocol.ts` que genera tipos desde `protocol/schema` y falla si desincroniza | (infra; toca `gpui-shell.md` como referencia de estados de conexión) | `cargo`-free: web arranca contra hub real, muestra estado conexión; `web typecheck`+`web tests` en verde |
| 0.2 | Hub sirve `web/dist/` (StaticWeb + SPA fallback + CSP + 503 sin dist) + proxy dev | `actualizar.md` (el deploy actualiza hub+web juntos) | `curl /` → index, `/board/xyz` → index, `/ws` intacto; tests hub nuevos |
| 0.3 | Playwright contra hub de prueba + 3 gates `web *` en harness | (infra) | `web e2e` corre en CI local con 1 spec humo (login/hello + lista sesiones vacía) |

`after`: 0.2 tras 0.1 (necesita `dist`); 0.3 tras 0.2 (necesita servir + hub de prueba).

### Fase 1 — Paridad de corte: chat + sesiones + tablero (6 tarjetas, en paralelo tras Fase 0)

| # | Tarjeta | Mapa(s) | Notas |
|---|---|---|---|
| 1.1 | Chat + compositor + pie + modelo | `chat.md` (enlaces `card:` → chip `card_link_<8>` + apertura por `/card/:id`), `pie-del-compositor.md`, `menu-modelo-elegido.md`, `mensajes-del-sistema.md` (hilos de agentes: filas `agent_notice_row`, grupo, `show_agent_messages`), `contexto-del-agente.md` (solo envío `source`/`attachments` + línea «menciona tarjetas como `card:<id>`»; dictado = stub + aviso) | streaming, stop, jump-to-latest, `session.start/send/interrupt` con `projectDir`/`draftId` |
| 1.2 | Request cards + clarify + plan-review | `tarjeta-de-peticion.md`, `clarify.md`, `plan-review.md`, `blast-radius.md` | un solo componente `RequestCard`; versiones+diff+comentarios del plan |
| 1.3 | Sesiones + environments + ciclo de vida | `sesiones.md`, `chats-de-agentes.md` (hilo agente↔agente abrible desde `agent_notice_row`), `selector-environment.md`, `ciclo-de-vida-y-cola.md` | archivadas, `session_list_archived`, dependencias visibles `card_blocked_by` |
| 1.4 | Tablero + pipeline + gates + evidencia | `pipeline.md` (vista viva + `board_tab_backlog` + limpieza rápida), `gates.md`, `arena.md` (solo ver; lanzar/promover en Fase 3), `componentes.md` (kit tablero), `archivo-de-tarjetas.md` (archive/unarchive + barrido + archivado en lote con confirm + deshacer), `steer-desde-la-tarjeta.md` | drag&drop columnas, detalle (también abierto desde un enlace `card:` con acciones humanas: Mark done, Archivar/descartar, «Message the worker»), re-run gate, visor evidencia por URL firmada, vista Archived, «Message the worker» |
| 1.5 | Puente Android mínimo + notificaciones | `notificaciones.md`, `contexto-del-agente.md` (subida `POST /attachments`) | WebView + `pick_files` + `NotificationRelayService` intacto contra la web; deep links |
| 1.6 | Puente Tauri mínimo + empaquetado dev | `gpui-shell.md` (estados de conexión → ventana Tauri), `servicios-locales.md` | ventana 1280×820, foco→presence, store token, `.desktop`; `scripts/deploy.ts --desktop` compila `tauri/` en release e instala el binario en `~/.local/bin` + `.desktop`/icono (GPUI sale del deploy; no se borra `gpui/` hasta el corte); dictado real en Fase 4 |

**Corte** tras 1.1–1.6 en verde + `verify-potion-android`/`verify-potion-desktop` sobre la web: borrar `gpui/` y `app/ui` (+`app/desktopApp`); `app/shared` se retira cuando la WebView deje de importarlo. Harness: retirar `gpui tests` y `app tests` UI (§5).

### Fase 2 — Panel derecho, terminal, browser (3 tarjetas)

- 2.1 `paneles-y-comentarios.md` + `panel-agente.md` + `plan-y-subagentes.md` (layout 3 paneles, `@`/`/`, diff/changes).
- 2.2 `terminal-y-tareas.md` (xterm.js + tasks) + `salud-del-repo.md` + `selector-environment.md` (resto).
- 2.3 `browser.md` (navegador compartido: la web pinta los fotogramas `browser.frame` del hub y le manda el ratón y las teclas, como Compose; nunca un iframe de la página, que no sería el navegador del agente) + `conocimiento.md` (parte archivos).

### Fase 3 — Trabajo en equipo (3 tarjetas)

- 3.1 `debates.md` + `mensajes-del-sistema.md` (resto) + `ludico.md` (solo superficie: no robar atención).
- 3.2 `arena.md` (lanzar/promover/descartar) + `evals.md` + `plan-review.md` (resto).
- 3.3 `rutinas.md` + `memoria-reflect.md` + `permisos-persona.md`.

### Fase 4 — Persona, ajustes, voz, corte final Android (3 tarjetas)

- 4.1 Editor persona + `USER.md` (`conocimiento.md` resto) + `memoria-reflect.md` (bandeja approve/reject en `learnings_screen`).
- 4.2 Dictado Tauri real (whisper.cpp lateral) + `pick_files` desktop + notificaciones de escritorio (contrato `notify`/`cancel_notification` §1.4.1 con el mismo `PushPayload`: botones Aprobar/Denegar por `POST /push/permission` con HMAC, clic → deep link, `push.test`).
- 4.3 Ajustes (`ajustes.md`: índice + subpáginas; hub, pairing, notificaciones, `actualizar.md`, `servicios-locales.md` resto) + retirada `app/shared`.

### Fase 5 — Mascotas, pulido, retirada (2 tarjetas)

- 5.1 `mascotas-animadas.md` + `ludico.md` (resto) en SVG/Canvas web una sola vez.
- 5.2 Limpieza: borrar `gpui/`, `app/ui`, `app/desktopApp` (si quedó algo), actualizar SPEC §18 + CLAUDE.md + skills `control-desktop`/`verify-*`, harness final en verde.

## 7. Inventario: los 38 mapas (+ plantilla) por fase y qué va al puente

> La tarjeta habla de «36 feature maps»: al redactar eran 35 reales + `_template.md`; con main llegaron `archivo-de-tarjetas.md` y `steer-desde-la-tarjeta.md`, total 37. Esta tarjeta añade `ajustes.md`, total 38.

| Fase | Mapa | Hoy nativo (qué hace el cliente) | En la web única |
|---|---|---|---|
| 0 | `gpui-shell.md` (ref) | GPUI resuelve hub local/flags, WS+presence | 0.1/1.6: Tauri lee flags/store, web hace hello+presence |
| 0 | `actualizar.md` | Fila «Version» en Ajustes (ambos) | 0.2: misma fila en web; deploy actualiza hub+web |
| 1 | `chat.md` | header/stop/new-chat/navegación (ambos) | 1.1 web (+ enlaces `card:` → `card_link_<8>`, `/card/:id`) |
| 1 | `pie-del-compositor.md` | carpeta/rama/worktree bajo compositor | 1.1 web (`session.changes`) |
| 1 | `menu-modelo-elegido.md` | scroll al modelo elegido | 1.1 web |
| 1 | `mensajes-del-sistema.md` | burbujas/avisos/veredicto | 1.1 web (+3.1 resto) |
| 1 | `contexto-del-agente.md` | compositor + micrófono + `+` (ambos) | 1.1 envío + **puente dictate/pick_files** (1.5/1.6/4.2) |
| 1 | `tarjeta-de-peticion.md` | RequestCard nativa (ambos) | 1.2 `kit/RequestCard` web |
| 1 | `clarify.md` | formulario nativo | 1.2 web |
| 1 | `plan-review.md` | documento revisable | 1.2 web (+3.2 resto) |
| 1 | `blast-radius.md` | confirmación de borrado | 1.2 web |
| 1 | `sesiones.md` | lista/historial (ambos) | 1.3 web |
| 1 | `chats-de-agentes.md` | separar tareas de agentes | 1.3 web |
| 1 | `selector-environment.md` | filtro por proyecto | 1.3 web (+2.2 resto) |
| 1 | `ciclo-de-vida-y-cola.md` | archivo, `after`, arranque auto | 1.3 web (hub lo hace; UI lo enseña) |
| 1 | `pipeline.md` | tira Build·Gates·Review·Done | 1.4 web |
| 1 | `gates.md` | filas + re-run | 1.4 web (`card.rerunGate`, `harness.*`) |
| 1 | `componentes.md` | kit Compose + kit GPUI | 1.4 `kit/` web (único) |
| 1 | `archivo-de-tarjetas.md` | vista Archived + barrido auto | 1.4 web (`archive`/`unarchive`/`archived`, sweep del hub) |
| 1 | `steer-desde-la-tarjeta.md` | «Message the worker» en el detalle | 1.4 web (`session.send` steer al owner, sin mensaje nuevo) |
| 1 | `notificaciones.md` | servicio+canales+botones (Android) + `notify` Tauri con botones/HMAC (§1.4.1 → 4.2) | **puente Android** 1.5 + **puente Tauri** 4.2 (web solo Ajustes/estado) |
| 1 | `servicios-locales.md` | ajustes desktop | 1.6 estado en web (+4.3 resto) |
| 2 | `paneles-y-comentarios.md` | paneles redimensionables, `@`+`/` | 2.1 web (`h_resizable`→CSS grid, popovers) |
| 2 | `panel-agente.md` | plan/contexto/cambios/MCP | 2.1 web |
| 2 | `plan-y-subagentes.md` | plan + subagentes | 2.1 web |
| 2 | `terminal-y-tareas.md` | PTY + tasks | 2.2 web xterm.js (protocolo `terminal.*`, sin puente) |
| 2 | `salud-del-repo.md` | 5 checks + crear tarjeta | 2.2 web |
| 2 | `browser.md` | chrome-devtools + vista viva | 2.3 web (fotogramas `browser.frame`, mismo navegador que el agente) |
| 2 | `conocimiento.md` | sección Knowledge/USER.md | 2.3 + 4.1 web |
| 3 | `debates.md` | sala por rondas + cierre usable | 3.1 web |
| 3 | `arena.md` | best-of-N + juez ciego | 1.4 ver + 3.2 lanzar/promover |
| 3 | `evals.md` | historial en editor persona | 3.2 web |
| 3 | `rutinas.md` | programar + corridas | 3.3 web (`routines.*`) |
| 3 | `memoria-reflect.md` | bandeja approve/reject | 3.3 + 4.1 web (`learnings_screen` propia) |
| 3 | `permisos-persona.md` | reglas con botones/fichas | 3.3 web |
| 4 | `ajustes.md` | (nuevo) índice + subpáginas, learnings fuera de Ajustes | 4.3 web |
| 4 | `ludico.md` | capa de juego ligera | 3.1 superficie + 5.1 resto (SVG web) |
| 4 | `mascotas-animadas.md` | keyframes en canvas nativo | 5.1 SVG/Canvas web (una vez) |
| 5 | — | empaquetado, `control-desktop`, harness | 4.2/4.3/5.2 |

**Lo que la web no puede hacer sola (todo al puente, §1.4):** notificaciones con el teléfono cerrado (servicio + WS vivo + canales + botones HMAC + `BOOT_COMPLETED`), dictado (on-device Android / whisper.cpp nativo en desktop), elegir archivos y subirlos (`POST /attachments` multipart), presencia de foco/primer plano, deep links `potion://`, guardar el token en almacén seguro. Todo lo demás (chat, tablero, terminal, diff, markdown, pairing, debates, rutinas, evals) es web pura contra el protocolo que ya existe.
