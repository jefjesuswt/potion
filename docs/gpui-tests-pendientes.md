# Tests pendientes de la migración GPUI (`gpui/`)

Registro vivo de pruebas omitidas o pendientes por fase de `docs/gpui-migration.md`.

> Nota: todo archivo de tests nuevo debe llamarse `*_test.rs` (y enlazarse con `#[cfg(test)] mod ...;`) para quedar fuera del límite de 300 líneas y del feature-map gate de `scripts/invariants.ts`.

## Fase 0 — Esqueleto y contrato
- [x] **Tests headless de UI (`#[gpui_kit::test]`) para `ShellView`** (`gpui/src/ui/shell_test.rs`): cubrir las 5 filas de `docs/features/gpui-shell.md` (`NotPaired`, `Connecting`, `Connected`, `Disconnected` + click en `retry_now`, `Unauthorized`). Habilitar la feature `test-support` de `gpui-kit` en `[dev-dependencies]` de `gpui/Cargo.toml` si es necesario.
- [x] **Tests de presencia (`client.presence`)** (`gpui/src/client/ws_test.rs`): verificar que `HubClient::set_foreground(false)` / `set_foreground(true)` emite `client.presence` tanto con una conexión viva como al reconectar con `foreground = false`.
- [ ] **Reconexión TLS (`wss://`)**: validar handshake y reconexión sobre TLS contra un servidor/fixture con certificado (pendiente de entorno TLS de prueba).

## Fase 1 — MVP operativo diario
- [x] **Menú de modelo elegido (`docs/features/menu-modelo-elegido.md`)** (`gpui/src/ui/chat/model_menu_test.rs`): 3 tests `#[gpui_kit::test]` cubriendo elegido arriba, elegido abajo entre 40 modelos de opencode con scroll inicial automático y persona Claude con pocos modelos.
- [x] **Estado reactivo y `TranscriptReducer`** (`gpui/src/state/transcript_test.rs`, `gpui/src/state/app_state_test.rs`): streaming por deltas, reemplazo de texto final, deduplicación por `seq`, tools, permisos, cuota, debates y notices.
- [ ] **Tests headless de UI para chat, permisos, debates y sidebar** (`gpui/src/ui/chat_test.rs`, `gpui/src/ui/debates_test.rs`): verificar en `#[gpui_kit::test]` el envío de mensajes, autocompletado `@` / `/`, botones de permiso inline (`Permitir`/`Denegar`) y creación/steer de debate.
- [ ] **Captura visual en Hyprland conversando con una persona**: validar renderizado real y fuentes en ventana Hyprland (`grim` / `hyprctl`). *(Bloqueado esta noche por `hyprlock` activo; ver [docs/gpui-visual-audit.md](gpui-visual-audit.md)).*

## Fase 2 — Panel derecho y terminal
- [x] **Emulador VT100, salud del repo y tareas en segundo plano** (`gpui/src/ui/panel/panel_test.rs`): mapeo de teclado a ANSI, pantalla alternativa + glifo Nerd Font (``), `RepoHealth` (`Checking…`, `n/5` + `Harden repo`, `5/5`), `Shell exited.` + `terminal_restart`, error + `Retry`, `background_tasks` y `task_output`.
- [ ] **Tests de arrastre `h_resizable`, panel `Cambios/Diff` y resize automático `terminal.resize`** (`gpui/src/ui/panel/panel_test.rs`): probar el arrastre del asa `main_split`, clic en archivo modificado (`session.diff`) y captura real con `htop`/prompt Nerd Font en Hyprland.

## Fase 3 — Tablero Kanban, gates, evidencia y arena
- [x] **Pipeline, gates y arena** (`gpui/src/ui/board/board_test.rs`): `pipeline_steps`/`retries_count`/`gate_summary`/`http_base_of`, más test headless `#[gpui_kit::test]` cubriendo tira `Turn · ✕ unit tests · 3× in a row`, `↻3`, salida e historial de gates (`Previous runs (1)`), botón `arena_start`, selector sin coordinador (`arena_go`), ganador (`Arena · judge picks Kai`), `promote_<id>` y `arena_discard`.
- [ ] **Drag & drop de tarjetas y descarga HTTP de evidencia**: test de arrastre entre columnas (`on_drop::<DraggedCard>`) y carga real de imagen/log desde servidor HTTP temporal (`/evidence?...`).

## Fase 4 — Personas/Evals, Rutinas, Memoria Reflect y Ajustes
- [x] **Evals, Rutinas y Memoria Reflect** (`gpui/src/ui/personas_routines_memory_test.rs`): cubre persona nueva vs existente con `persona_evals_loading` / `persona_evals_empty` / `eval_winner_*` / `persona_evals_error`, `routines_empty` / `Paused` / editor / runs / `routines_error`, y `memory_proposals_empty` / aprobar propuesta (`memory_approve_mp-1`) / `memory_proposals_error`.
- [ ] **Tests headless para edición/guardado completo de Persona, `Settings` y emparejamiento manual/QR**: validar validación de `persona_id_from_name`, `pairing_url`/`pairing_token` y escaneo QR.

## Fase 5 — Mascotas y packaging (Linux completado)
- [ ] **Mascotas animadas/expresivas** (`gpui/src/ui/mascot.rs`, `gpui/src/ui/mascot_test.rs`): animaciones `with_animation` para `Running`/`Starting`/`WaitingPermission` y tests `mascot_fill_differs_between_ink_dark_and_light` + `mascot_renders_animated_and_static_states` *(pendiente: hoy son estados estáticos)*.
- [x] **Packaging Linux básico** (`gpui/packaging/potion.desktop` y [skills/control-desktop/scripts/run.sh](file:///home/jeffrey/coding/proyectos/potion/skills/control-desktop/scripts/run.sh)): entrada `.desktop` creada y `run.sh` migrado para lanzar `potion-gpui` por defecto.

---

## Pendiente para mañana (Windows, retiro de `app/desktopApp` y pulido visual)

- [ ] **Windows (`x86_64-pc-windows-msvc`)**:
  - Compilar y ejecutar `cargo test --target x86_64-pc-windows-msvc` (o en máquina Windows nativa).
  - Empaquetar instalador `.exe`/`.msi`, icono `.ico` y validar `skills/control-desktop/scripts/capture.ps1` contra la ventana de `potion-gpui`.
  - Smoke test completo en Windows (arranque, reconexión WebSocket, VT100/ConPTY vía hub, render de fuentes).
- [ ] **Retiro de `app/desktopApp` (Compose Desktop)**:
  - Borrar `app/desktopApp` del repositorio y quitarlo de `app/settings.gradle.kts` / `.potion/harness.json` cuando corresponda.
  - Eliminar el hook temporal `POTION_GRADLEW` en [skills/control-desktop/scripts/run.sh](file:///home/jeffrey/coding/proyectos/potion/skills/control-desktop/scripts/run.sh) y actualizar [hub/test/control-desktop.test.ts](file:///home/jeffrey/coding/proyectos/potion/hub/test/control-desktop.test.ts) para probar `POTION_DESKTOP_BIN` / binario GPUI en lugar de `:desktopApp:run`.
- [ ] **Capturas reales en Hyprland (sesión desbloqueada) y arreglo visual**:
  - Ejecutar `skills/control-desktop/scripts/capture.sh` con la sesión desbloqueada en chat, tablero, personas y terminal (modo oscuro y claro).
  - Resolver los puntos P0/P1/P2 listados en [docs/gpui-visual-audit.md](file:///home/jeffrey/coding/proyectos/potion/docs/gpui-visual-audit.md) (sincronizar `gpui_kit` `ThemeMode`, aplicar `"Inter"` raíz, envolver con `Root`, consolidar cabecera y alinear estilo con `design/DIRECTION.md`).
