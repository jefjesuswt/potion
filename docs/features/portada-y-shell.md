# Feature: portada y shell de la web

## Propósito
Que la web (la única UI, decisión 0054) se vea y se mueva como Compose: en el
móvil y la tableta, la portada estilo Grok Bot (decisión 0020) y cada pantalla a
pantalla completa con su cabecera de atrás; en escritorio, barra lateral y área
principal. Sin barra de enlaces de texto, sin cajas con borde y sin controles
nativos a la vista.

## Archivos
- `web/src/shell/App.tsx` — rutas y shell; `web/src/shell/Sidebar.tsx` y `shell.css` — barra lateral (≥ 840 px)
- `web/src/sessions/SessionList.tsx` + `web/src/home/HomeRows.tsx` + `home.css` — portada (ruta `/`)
- `web/src/kit/ScreenHeader.tsx`, `Menu.tsx` (Menu/Select), `SegmentChip.tsx`, `Icon.tsx`, `mascot/*` — kit
- Referencia Compose: `PotionApp.kt` (corte en 840 dp), `PhoneLayout.kt`, `WideLayout.kt`, `SidebarNav.kt`, `sessions/MobileHome.kt`, `components/Header.kt`, `persona/PersonaLook.kt`
- Tests: `web/src/kit/kit-j1.test.tsx`, `web/src/sessions/sessions.test.tsx`, `web/e2e/visual-j1.spec.ts` (datos en `web/e2e/visual/compose-hub.ts`), `web/e2e/sessions.spec.ts`

## Datos de prueba
`web/e2e/visual/compose-hub.ts`, los mismos que las capturas de Compose:
- Personas: Ada (coordinador, purple), Kai (worker, teal), Vera (verificador, amber) y Rex (revisor, red).
- Tus chats: «Contar commits» (Kai, hace 1 min, con vista previa), «Qué verificamos» (Vera, `waiting_permission`, hace 6 min), «De qué va demo-app» (Kai, hace 6 min).
- Una tarea de agente parada de Rex (hija de «Contar commits»).

## Estados esperados
Corte de ancho: < 840 px = teléfono/tableta (PhoneLayout); ≥ 840 px = escritorio (WideLayout).

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Portada | Abrir `/` en el móvil | `session_list`. Arriba: `home_settings` (tú, abre Ajustes), `home_search` (lupa), `home_routines` (reloj, abre `/routines`, `rutinas.md`), `home_artifacts` (abre `/gallery`, `artifacts.md`; ninguno de los dos se pinta mientras se busca) y `home_new` («+»). Sin `sidebar` ni enlaces subrayados |
| 2 | Personas | Portada con personas | Fila `home_personas`: `persona_row-<n>` con `mascot_<persona>` dormida (72 px), sombrero de su rol y nombre debajo. El coordinador primero (con estrella); el resto por actividad reciente de tus chats: Ada, Kai, Vera, Rex |
| 3 | Chat nuevo con una persona | Tocar `persona_row-<n>` | Abre `/session/new?persona=<id>`: `new_chat` con esa persona |
| 4 | Lo que te espera | Hay un chat esperando permiso | Píldoras: `loose_sessions_nav` «Sessions» (abre `/loose`) y `home_permissions` «Permissions» con «1 waiting» (abre el chat que espera). Sin permisos pendientes, solo «Sessions» |
| 5 | Environment | Tocar `env_selector` | Botón de texto con flecha («All environments ⌄») y menú propio (`role="listbox"`) con `env_option_all`, `env_option`… y la marca en la elegida; Escape o tocar fuera lo cierra. Nunca un `<select>` nativo (`selector-environment.md`) |
| 6 | Sesiones de agentes | Hay sesiones de agentes | Fila `agent_sessions`: icono de capas, «Agent sessions» y «N running»; abre `/agent-sessions` (`chats-de-agentes.md`) |
| 7 | Tus chats | Portada con chats | `session_row_<id>`: mascota de la persona (44 px, mirando su chat; la que espera permiso con «!» y anillo), título, hora relativa y vista previa del último mensaje; esperando permiso: «Vera · Waiting for permission» en ámbar |
| 8 | Archivadas | Hay paradas de hace más de un día | Al final, fila `session_list_archived` «Stopped · N — Show archived». Dentro: píldoras `session_filter_active` «Active» y `session_filter_archived` «Archived» (elegida). Sin archivadas no hay fila ni píldoras (`ciclo-de-vida-y-cola.md` estado 4) |
| 9 | Búsqueda | Tocar `home_search` | La lupa se alarga a campo (`home_search_input`, «Search»); filtra personas por nombre y chats por título, vista previa o persona. `home_search_close` o Escape la cierra y limpia |
| 10 | Menú «+» | Tocar `home_new` | Menú propio pegado al botón: `home_new_chat` «New chat with Ada» y `home_new_loose` «New session» (abre `/loose/new`) |
| 11 | Tablero | Portada en el móvil | Botón redondo `board_fab` abajo a la derecha (primary, icono de tablero); con tarjetas por confirmar lleva la cuenta. Abre `/board`. En escritorio no se pinta |
| 12 | Vacíos y error | Sin chats / sin red al cargar | `session_list_empty` «No chats yet. Tap a persona to start one.» (o «No personas yet.»); con filtro, `env_empty` «No sessions in <env>»; error: «Could not load your chats. <motivo>» |
| 13 | Pantalla empujada (móvil) | Abrir Board, Settings, Sessions, Agent sessions, una tarjeta o un chat | Cabecera `screen_header`: `screen_back` (atrás redondo de 44 px) y el título en negrita de 24 px. Atrás vuelve a su padre: Board/Settings/Sessions/chat → portada; tarjeta → Board; Hub → Settings; sesión de agente → Agent sessions. Sustituye a `card_back` («← Board») y a los `<h1>` sueltos |
| 14 | Escritorio | Ventana ≥ 840 px | `sidebar` de 300 px: «Potion» (`nav_brand`), `sidebar_new` «+», tus chats recientes (`sidebar_chat_<id>`, con mascota de 28 px) y abajo `nav_sessions` «Chats», `nav_board` «Board», `nav_loose` «Sessions», `nav_routines` «Routines», `nav_artifacts` «Artifacts», `nav_settings` «Settings» (elegido en surface3). En las secciones de arriba no sale `screen_back`; en las de detalle sí |

Evidencia: parejas `home-*` en `docs/visual/comparacion.md` (capturas en
`docs/visual/web/`) y capturas extra del shell en la carpeta de la tarjeta.

## Fuera de alcance
- Contenido de cada pantalla empujada (tablero, chat, sesiones, ajustes): tarjetas J2–J5.
- Panel lateral derecho de escritorio (pantalla del agente) y su redimensionado.
