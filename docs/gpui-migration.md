# Plan de migración del cliente de escritorio a GPUI (Rust)

> **SUPERADO por `docs/decisions/0054-web-ui-unica.md` (2026-12-07).** No se ejecuta: la UI única es `web/` (React servida por el hub; Tauri en escritorio, WebView en Android). Se conserva como histórico. En `gpui/` solo bugs graves hasta su borrado (ver `docs/web-migration.md` §6).
>

Documento guía para reemplazar el cliente Compose Desktop (`app/desktopApp` + `app/ui` en JVM/Skiko) por un cliente nativo en **Rust + GPUI** bajo `gpui/`, manteniendo intactos el **hub** (`hub/`, protocolo `0.24.0`) y la **app de Android** (`app/androidApp` + `app/shared` + `app/ui`).

---

## 1. Contexto, motivación y límites del cambio

### Por qué migrar a GPUI
- **Wayland nativo real en Hyprland**: renderizado directo sobre `wayland-client` sin pasar por XWayland ni parches de densidad (`DesktopScale.kt` / `LocalDensity`), con escala fraccional nítida.
- **Arranque instantáneo y menor huella de memoria**: binario nativo sin JVM ni Skiko (~40–60 MB en ejecución frente a ~250–400 MB típicos en JVM), con renderizado GPU a 60/120 fps.
- **Respuesta inmediata en listas y paneles complejos**: elimina el lag percibido (~1 s al abrir/cerrar tarjetas en Compose Desktop) mediante entidades granulares y listas virtualizadas.
- **Alternativa descartada**: JetBrains Runtime con `-Dawt.toolkit.name=WLToolkit` no resuelve Compose Desktop en Linux porque Skiko sigue acoplado a X11/GLX (`Can't lock DrawingSurface` o caída a render por software).

### Qué NO cambia
- **`hub/` (Bun + SQLite + Claude/OpenCode)**: toda la lógica de negocio, runtimes, permisos, gates, arena, evals, rutinas y memory reflect permanece en el hub.
- **Protocolo WebSocket/HTTP (`protocol/schema/*.json`, v`0.24.0`)**: el cliente GPUI habla exactamente el mismo protocolo que Android.
- **Cliente Android (`app/androidApp`, `app/shared`, `app/ui`)**: sigue en Kotlin Multiplatform / Compose para móvil.

### Trade-off explícito
- Se pierde el código de UI y red compartido con Android en escritorio.
- **Cómo se gobierna la paridad**: toda pantalla o estado nuevo entra primero en `docs/features/<feature>.md` (sin acoplarse a Compose ni a GPUI: propósito, datos de prueba, estados esperados, test tags y textos), y después lo implementan Android y GPUI (`CLAUDE.md`, § *Paridad Android / GPUI*).

---

## 2. Inventario real de lo que hay que migrar

### Código Kotlin actual a reemplazar en escritorio

| Módulo actual | Volumen medido | Responsabilidad que migra a `gpui/` |
|---|---|---|
| `app/desktopApp` | 5 archivos · 203 líneas | Arranque CLI (`Main.kt`, flags `--potion-home`, `--url`, `--token`), autodescubrimiento (`LocalHub.kt`), persistencia `endpoint.json` (`0600`) y `last-seq` (`FileStores.kt`), presencia por foco de ventana, icono `potion-icon.png`. *`DesktopScale.kt` deja de ser necesario.* |
| `app/shared/src/commonMain` | 36 archivos · 2,250 líneas | Cliente WS `HubClient` (`hello` + `lastSeq`, correlación `id`/`replyTo`, timeout 30 s, backoff exponencial + `retryNow`, `client.presence`), HTTP (`POST /pair`, `GET` evidencia firmada), modelo de `Transcript` y los **16 repositorios** de `PotionGraph`. |
| `app/ui/src/commonMain` | 116 archivos · 12,578 líneas | Toda la interfaz de usuario dividida en 16 paquetes (detalle abajo). |

#### Desglose de `app/ui/src/commonMain/kotlin/dev/potion/ui/`
| Paquete | Archivos | Líneas | Notas de migración |
|---|---:|---:|---|
| `mascot` | 26 | 2,286 | Dibujo vectorial y animaciones por keyframes; migrar en 2 etapas (ver §5.D). |
| `board` | 16 | 1,904 | Tablero Kanban, drag & drop, detalle de tarjeta, pipeline, gates y arena. |
| `chat` | 11 | 1,454 | Stream de sesión, compositor multilínea, autocompletado `@` y `/`, selector modelo/esfuerzo/modo. |
| `components` | 13 | 914 | Primitivas visuales reutilizables (pills, badges, botones, snackbars). |
| `app` | 6 | 768 | Shell principal, navegación, estado de conexión y manejo global de avisos. |
| `panel` | 9 | 719 | Panel derecho redimensionable (`EnvironmentView`, `DiffView`, `TerminalView`, `RepoHealthSection`, `AgentScreenView`). |
| `markdown` | 2 | 687 | Renderizado Markdown + bloques de código; candidato directo a componente existente de `gpui-component`. |
| `persona` | 5 | 615 | Editor de persona (`persona.yaml`, `soul.md`, `MEMORY.md`) + `PersonaEvalsSection`. |
| `debate` | 4 | 567 | Debates multi-persona por rondas, steer y cierre. |
| `settings` | 5 | 553 | Ajustes generales, permisos pendientes, herramientas/MCP y configuración de usuario (`USER.md`). |
| `terminal` | 5 | 451 | Emulador PTY (`ShellTerminal.kt`) + tareas en segundo plano (`BackgroundTasks.kt`). |
| `sessions` | 2 | 446 | Sidebar de sesiones activas, agrupación e historial. |
| `evidence` | 3 | 397 | Visor de capturas/logs adjuntos a tarjetas vía enlace HTTP firmado. |
| `environment` | 4 | 378 | Selector de carpetas en el host del hub (`fs.list`) y clonado desde GitHub (`github.repos` / `github.clone`). |
| `pairing` | 3 | 300 | Pantalla de emparejamiento por URL + PIN y diálogo con QR para móvil. |
| `theme` | 2 | 139 | Tokens Light/Dark de `PotionColors.kt` y tipografías. |

#### Features nuevas ya en backend (sin UI desktop todavía)
Estas dos features ya existen en `hub/` (`0.24.0`) y `app/shared/`, y tienen feature map agnóstico listo para implementarse directo en GPUI (+ Android):
- **Rutinas programadas**: `docs/features/rutinas.md` (`routines.list`, `routine.save`, `routine.delete`, `routine.run`, `routine.runs`, eventos `routine.changed` / `routine.deleted`).
- **Memoria Reflect (`MEMORY.md`)**: `docs/features/memoria-reflect.md` (`memory.proposals.list`, `memory.proposal.resolve`, `memory.reflect`, evento `memory.proposal.changed`, flag `persona.reflect`).

### Contrato del protocolo (`0.24.0`)
Definido como fuente de verdad en `hub/src/protocol/` con 5 JSON Schemas en `protocol/schema/*.json` (13,067 líneas) y 15 fixtures en `protocol/examples/*.json`:

- **Transporte WebSocket (`ws://.../ws`)**: sobres cliente `{ type, id, payload }` respondidos con `ack` (`replyTo`) o `error` (`replyTo`, `code`, `message`), más mensajes push del hub.
- **65 mensajes cliente → hub (`ClientMessages`)**:
  - Conexión y presencia (2): `hello`, `client.presence`.
  - Personas, perfil y evals (8): `personas.list`, `persona.get`, `persona.save`, `persona.memory`, `user.get`, `user.save`, `evals.run`, `evals.list`.
  - Sesiones, modelos y comandos (12): `sessions.list`, `session.start`, `session.configure`, `session.send`, `session.interrupt`, `session.stop`, `session.history`, `session.changes`, `session.diff`, `models.list`, `runtime.usage`, `runtime.commands`.
  - Permisos (2): `permissions.list`, `permission.respond`.
  - Filesystem, salud del repo y GitHub (5): `fs.list`, `fs.health`, `fs.files`, `github.repos`, `github.clone`.
  - Tablero, gates, evidencia, arena, harness y veredictos (16): `board.get`, `card.create`, `card.update`, `card.move`, `card.assign`, `card.comment`, `evidence.attach`, `evidence.link`, `card.review`, `card.rerunGate`, `card.arena.start`, `card.arena.promote`, `card.arena.discard`, `harness.run`, `harness.save`, `verdict.submit`.
  - Debates (4): `debates.list`, `debate.start`, `debate.close`, `debate.steer`.
  - Emparejamiento (1): `pairing.info`.
  - Terminal y tareas en segundo plano (7): `terminal.open`, `terminal.input`, `terminal.resize`, `terminal.close`, `tasks.list`, `task.output`, `task.stop`.
  - Rutinas (5): `routines.list`, `routine.save`, `routine.delete`, `routine.run`, `routine.runs`.
  - Memoria Reflect (3): `memory.proposals.list`, `memory.proposal.resolve`, `memory.reflect`.
- **17 mensajes hub → cliente (`HubMessages`)**:
  `welcome`, `ack`, `error`, `session.event`, `session.status`, `permission.requested`, `permission.resolved`, `quota`, `board.changed`, `debate.changed`, `terminal.output`, `terminal.exit`, `task.changed`, `routine.changed`, `routine.deleted`, `memory.proposal.changed`, `notice`.
- **2 endpoints HTTP en el mismo host (`ws://` → `http://`, `wss://` → `https://`)**:
  - `POST /pair` (intercambio PIN de 6 dígitos → `{ token }`).
  - `GET` a la URL firmada y temporal devuelta por `evidence.link` (imágenes y archivos de evidencia).

---

## 3. Requisitos del entorno, dependencias del sistema y stack Rust

### Entorno verificado en esta máquina (Linux / Hyprland)
Todo el toolchain base y librerías de sistema necesarias para GPUI ya están instaladas:
- `rustc 1.100.0` / `cargo 1.100.0`
- `wayland-client 1.26.0`, `xkbcommon 1.13.2`, `vulkan 1.4.363`, `fontconfig 2.18.4`, `xcb 1.17.0`, `libzstd 1.5.7`

### Otros sistemas operativos (cuando se empaquete o valide multiplataforma)
- **Windows**: toolchain MSVC (`x86_64-pc-windows-msvc`) + DirectX 11/12.
- **macOS**: Xcode Command Line Tools + Metal.

### Crates recomendados
Principio del repo (*simple antes que listo* y reutilización de piezas probadas):
- **UI**:
  - `gpui` (fijar revisión/versión exacta y commitear `Cargo.lock`, porque GPUI es pre-1.0 y cambia APIs entre releases).
  - `gpui-component` (`longbridge/gpui-kit`): provee `input`, `resizable` (`h_resizable`/`v_resizable`), `dialog`, `popover`, `menu`, `list`/`virtual_list`, `tab`, `table`, `switch`, `notification`, `sidebar`, `status_bar`, `diff` y `text::markdown` (incluye `code_block_actions`).
- **Async y red**:
  - Opción recomendada por simplicidad con GPUI: `smol` + `async-tungstenite` (corre directo sobre el executor de GPUI sin levantar otro runtime).
  - Alternativa si algún crate exige Tokio: `tokio` + `tokio-tungstenite` + puente `gpui-tokio`.
  - HTTP puntual (`/pair` y descarga de evidencia): `ureq` o `reqwest` (o `surf`/`isahc` si se mantiene en `smol`).
- **Serialización y CLI**: `serde`, `serde_json`, `clap` (derive para `--potion-home`, `--url`, `--token`).
- **Terminal PTY**: `alacritty_terminal` (o `vt100`) para parsear ANSI 16/256/truecolor, cursor y pantalla alternativa (`htop`, `vim`), dibujado luego en `gpui::canvas` con `nerd_mono.ttf`.
- **Utilidades**: `image` (decodificación PNG/JPEG en visor de evidencia), `qrcode` (generación de QR en diálogo de emparejar), `dirs` (rutas `~/.config/potion` y `~/.potion`).

### Cuidado de RAM y tiempos de compilación (`ram.md`)
- Las primeras compilaciones de `gpui` + `gpui-component` en debug consumen varios GB de RAM y bastante disco en `gpui/target/`.
- Usar linker rápido (`mold` o `lld` en `.cargo/config.toml`) para iterar rápido sin recomponer todo.
- Si hay varias sesiones de agentes corriendo en la máquina (16–30 GiB RAM compartida), limitar concurrencia con `CARGO_BUILD_JOBS` si la RAM libre cae cerca de ~2 GB (`free -h`).
- `scripts/invariants.ts` ya excluye `gpui/target/` del conteo de archivos.

---

## 4. Arquitectura propuesta para `gpui/`

La ruta `gpui/` (o `desktop-gpui/`) ya está integrada en `scripts/invariants.ts`: todo archivo de producción `.rs` bajo `gpui/src/` tiene límite de **≤300 líneas** (tests `*_test.rs` y `gpui/target/` quedan fuera) y añadir archivos de UI exige su feature map en `docs/features/`.

Estructura modular sugerida (SRP estricto, dependencias por traits en los bordes, sin god objects):

```text
gpui/
  Cargo.toml
  Cargo.lock
  assets/
    fonts/                 # Enlazar o copiar inter_variable.ttf, jetbrains_mono.ttf, nerd_mono.ttf
    potion-icon.png        # Icono "Trío Juguetón" existente en app/desktopApp
  src/
    main.rs                # Arranque Application::new(), carga fuentes/tema, abre ventana 1280×820
    launch.rs              # CLI flags (--potion-home, --url, --token), LocalHub ($POTION_HOME/token + config.yaml:7317)
    stores.rs              # FileEndpointStore (escritura atómica + chmod 0600) y FileSeqStore (last-seq)
    protocol/
      mod.rs               # Envelope {type, id, payload}, Welcome, Ack, Error
      persona.rs           # PersonaSummary, PersonaProfile, EvalResult, MemoryProposal
      session.rs           # SessionSummary, SessionSettings, SessionEvent, ChangedFile, Quota
      board.rs             # Card, GateRun, Evidence, Arena, Verdict
      debate.rs            # Debate, turns
      terminal.rs          # Terminal*, BackgroundTask
      routine.rs           # Routine, RoutineSchedule, RoutineRun
    client/
      mod.rs               # Trait HubApi + HubFiles + PairingHttp (intercambiable por FakeHubApi en tests)
      ws.rs                # HubClient: reconexión exponencial, hello/lastSeq, PendingCalls (timeout 30s), presence
      http.rs              # POST /pair y GET firmado de evidencia
    state/
      mod.rs               # AppState / wiring equivalente a PotionGraph (un Entity<T> por repositorio)
      sessions.rs          # SessionStore + TranscriptStore
      personas.rs          # PersonaStore + MemoryProposalStore
      board.rs             # BoardStore
      debates.rs           # DebateStore
      routines.rs          # RoutineStore
      terminal.rs          # TerminalStore + TaskStore
      environment.rs       # Permissions, Quota, Models, Environments, Pairing
    theme/
      mod.rs               # Tokens Light/Dark exactos de PotionColors.kt (neutros + acentos de estado + orange Auto)
    ui/
      shell.rs             # Layout principal con h_resizable (sidebar | centro | panel derecho) + presencia por foco
      sidebar.rs           # Sesiones, personas, cuota, botones Board / Routines / Memory / Settings
      chat/                # Feed de mensajes, Markdown, compositor, popups @ / /, selector modelo/esfuerzo/modo
      panel/               # Tabs de panel derecho: Diff/Changes, Environment + RepoHealth, Terminal PTY + Tasks
      board/               # Columnas Kanban, drag & drop, detalle, Pipeline, Gates, Arena, Evidencia
      debates/             # Lista y sala de debate grupal
      personas/            # Editor soul/memory/reflect + historial Evals
      routines/            # Lista, editor y corridas de rutinas
      memory/              # Bandeja approve/reject de memory.proposals
      settings/            # Ajustes, permisos, USER.md, pairing PIN/QR
      mascot/              # Renderizado de mascotas en gpui::canvas (estático en Fase 1, animado en Fase 5)
```

---

## 5. Retos técnicos clave y cómo resolverlos

1. **A. Paridad estricta de protocolo (`protocol/examples/*.json`)**
   - *Riesgo*: divergencias silenciosas en nombres de campos, enums o `Option` al portar de Kotlin a Rust.
   - *Estrategia*: test obligatorio en `cargo test` (equivalente a `ProtocolFixturesTest.kt`) que deserialice los **15 fixtures** de `protocol/examples/*.json` con `#[serde(deny_unknown_fields)]` en los structs clave del protocolo y valide serialización de todos los requests críticos.

2. **B. Executor de GPUI vs I/O WebSocket**
   - *Riesgo*: bloquear el hilo UI o perder eventos cuando llegan ráfagas (`session.event`, `terminal.output`).
   - *Estrategia*: mantener lectura/escritura WS en tareas asíncronas (`cx.spawn`), actualizando únicamente el `Entity<Store>` dueño de ese evento para que GPUI solo re-renderice las vistas suscritas (`cx.observe`). Mantener un buffer acotado de eventos y descartar trabajo duplicado en frames intermedios.

3. **C. Terminal PTY embebida (`docs/features/terminal-y-tareas.md`)**
   - *Riesgo*: construir un parser VT100 completo desde cero es caro y propenso a bugs con `vim`/`htop`/Nerd Fonts.
   - *Estrategia*: usar `alacritty_terminal` (o `vt100`) como backend de grilla de celdas y pintar el viewport en un `gpui::canvas` con `nerd_mono.ttf`. Medir el tamaño disponible en píxeles para calcular `cols × rows` y enviar `terminal.resize`; interceptar `KeyDownEvent` (flechas, `Esc`, `Tab`, `Ctrl+*`) para emitir `terminal.input`.

4. **D. Motor de mascotas (`ui/mascot/`, 2,286 líneas)**
   - *Riesgo*: reescribir las 16 formas, expresiones, outfits y animaciones de golpe retrasa semanas tener un cliente usable.
   - *Estrategia*: partirlo en dos etapas. En **Fase 1**, implementar el subconjunto estático (forma + paleta + ojos + badge de estado con `gpui::canvas` + `PathBuilder`) reutilizable en sidebar, chat, tablero y debates. En **Fase 5**, añadir los keyframes de vida/reacciones con `window.request_animation_frame`.

5. **E. Compositor, autocompletado `@` / `/`, Markdown y Drag & Drop**
   - *Estrategia*: reutilizar `gpui-component` (`Input` multilínea, `markdown()` para burbujas del agente, `h_resizable` con límite de anchos para `paneles-y-comentarios.md`, `popover`/`menu` para sugerencias `@` vía `fs.files` y `/` vía `runtime.commands` y selector de modelo con scroll inicial al elemento elegido en `menu-modelo-elegido.md`). Para mover tarjetas entre columnas del Kanban, usar el sistema nativo `cx.drag` / `on_drop` de GPUI.

6. **F. Rendimiento de UI (evitar el lag de ~1 s)**
   - *Estrategia*: usar `uniform_list` / `virtual_list` en el feed del chat, listas largas de sesiones y columnas del tablero; no reconstruir todo el árbol al llegar un delta de streaming (actualizar solo el último mensaje); mantener los estados locales de hover/apertura de tarjeta sin disparar lecturas síncronas bloqueantes.

---

## 6. Plan de migración incremental (6 fases)

| Fase | Alcance y entregables | Feature maps cubiertos | Criterio de "hecho" (evidencia) |
|---|---|---|---|
| **Fase 0 — Esqueleto y contrato** | Workspace `gpui/`, CLI flags (`--potion-home`, `--url`, `--token`), `LocalHub`, `FileStores` (`0600`), `HubClient`, todos los structs `serde` (`0.24.0`), shell mínimo mostrando estado de conexión y `client.presence`. | — | `cargo test` deserializa los **15** fixtures de `protocol/examples/*.json` + tests de `LocalHub`/backoff/`PendingCalls`; la app arranca y conecta contra el hub real. |
| **Fase 1 — MVP operativo diario** | Tema Light/Dark (`PotionColors`), carga de fuentes (`inter_variable`, `jetbrains_mono`, `nerd_mono`), sidebar (sesiones, personas, cuota), chat + streaming + Markdown + compositor (`@`, `/`, modelo/esfuerzo/modo), permisos, debates, snackbars y avatares estáticos de mascota. | `menu-modelo-elegido.md` | Tests `#[gpui::test]` de chat/permisos/debates/menú modelo + captura real en Hyprland conversando con una persona en el hub local. |
| **Fase 2 — Panel derecho y terminal** | Layout 3 paneles con asa `h_resizable`, cambios git + diff, selector de entorno (`fs.list` / `github.clone`) + salud del repo (`fs.health`), terminal PTY real + tareas en segundo plano (`task.stop`). | `paneles-y-comentarios.md`, `salud-del-repo.md`, `terminal-y-tareas.md` | Tests `#[gpui::test]` cubriendo estados de los 3 feature maps + captura mostrando `htop` o prompt Nerd Font y parada de tarea. |
| **Fase 3 — Tablero Kanban, gates, evidencia y arena** | Columnas Kanban con drag & drop, creación/edición/comentarios de tarjeta, tira pipeline, gates + re-run, visor HTTP de evidencia (imágenes/logs), arena best-of-N (lanzar, promover, descartar). | `pipeline.md`, `gates.md`, `arena.md` | Tests `#[gpui::test]` para cada fila de `pipeline.md`, `gates.md` y `arena.md` + captura del tablero y modal/detalle de evidencia. |
| **Fase 4 — Personas, ajustes y features nuevas** | Editor de persona (`soul.md`, `MEMORY.md`, `reflect`), sección `Evals`, ajustes/herramientas/USER.md, diálogo de pairing PIN+QR, **Rutinas** y bandeja **Memoria Reflect**. | `evals.md`, `rutinas.md`, `memoria-reflect.md` | Tests `#[gpui::test]` para los 3 feature maps + prueba real aprobando una propuesta `memory.proposal.resolve` y disparando `routine.run`. |
| **Fase 5 — Mascotas animadas, empaquetado y retiro** | Keyframes/reacciones en `canvas`, binario release Linux (`.desktop` + icono) y Windows, actualización de `skills/control-desktop/scripts/run.sh` y `.potion/harness.json`, y retirada de `app/desktopApp` (dejando intactos `app/androidApp`, `app/shared` y `app/ui`). | Todos los `docs/features/*.md` | Harness completo en verde (`invariants`, `hub`, `app` Android + `gpui`), binario instalado y capturas finales en Hyprland. |

---

## 7. Verificación, harness y paridad con Android

- **Tests de UI por contrato (sin clicar por coordenadas)**:
  - Reemplazar `runComposeUiTest` por `#[gpui::test]` con `TestAppContext` / `VisualTestContext` (`dispatch_keystroke`, `simulate_keystrokes`, interacciones sobre handles/IDs de elemento correspondientes a los test tags de `docs/features/*.md`).
  - Cada PR de fase debe cubrir en tests todas las filas de la tabla `## Estados esperados` del feature map correspondiente.
- **Harness del repo (`.potion/harness.json`)**:
  - A partir de Fase 0, añadir el gate `gpui tests` (`cargo test` con `cwd: "gpui"`) junto a `invariants`, `hub typecheck`, `hub tests` y `app tests`.
- **Invariantes (`scripts/invariants.ts`)**:
  - **Ya implementado hoy**:
    - `isSourceFile` y `checkFileSizes`: vigilan que ningún `.rs` de producción en `gpui/src/` o `desktop-gpui/src/` pase de 300 líneas (ignorando `target/` y `*_test.rs`).
    - `checkFeatureMap`: bloquea archivos UI nuevos `.rs` sin `docs/features/<feature>.md` asociado.
    - `checkFeatureMapDocs`: exige `## Propósito`, `## Estados esperados` y al menos una fila en su tabla en cada `docs/features/*.md`.
  - **Siguiente paso opcional** (mencionado en `potion-siguiente.md`): añadir un chequeo que compare el bloque `## Archivos` / implementaciones de cada feature map para avisar cuando una feature existe en Android pero falta en GPUI (o viceversa).
- **Skill `control-desktop`**:
  - `skills/control-desktop/scripts/run.sh` pasará de `./gradlew :desktopApp:run` a lanzar el binario GPUI (`cargo run --manifest-path gpui/Cargo.toml -- ...`) respetando exactamente los mismos flags (`--potion-home`, `--url`, `--token`).
  - `scripts/capture.sh` (Hyprland `hyprctl` + `grim`) y `scripts/capture.ps1` siguen funcionando sin cambios sobre la ventana titulada `Potion`.

---

## 8. Decisiones abiertas antes de arrancar Fase 0

Conviene cerrar estas 4 decisiones antes de crear `gpui/Cargo.toml`:

1. **¿`gpui` + `gpui-component` o `gpui` puro?**
   *Recomendado*: usar `gpui-component` para input multilínea, `markdown()`, paneles redimensionables, popovers y tablas, ahorrando semanas de código; el riesgo es acoplarse a una dependencia pre-1.0 que evoluciona junto a `gpui`.
2. **¿Runtime async `smol` + `async-tungstenite` o `tokio` + `gpui-tokio`?**
   *Recomendado*: `smol` + `async-tungstenite` para compartir executor con GPUI y evitar un segundo runtime en memoria, salvo que algún crate imprescindible exija Tokio.
3. **¿Mascotas estáticas al inicio y animaciones en Fase 5?**
   *Recomendado*: sí — desbloquea tener el cliente usable en Fases 1–4 sin cargar desde el día 1 con los 26 archivos de keyframes.
4. **¿Validar solo Linux/Hyprland en Fases 0–4 o compilar también en Windows en paralelo?**
   *Recomendado*: desarrollar Fases 0–4 en Linux con abstracciones estándar (`dirs`, `PathBuf`, permisos Unix condicionales `#[cfg(unix)]` como en `FileStores.kt`) y validar el build de Windows en Fase 5.
