# Tarea: sesiones sueltas, fase 1, pantallas en Compose (Android)

Lee primero, enteros:
- `docs/features/sesiones.md`: estados **1 a 6**. Los estados 7 a 9 son de la fase 2 (nodos): no los hagas. Por ahora hay una sola máquina, así que nada de `loose_machine` ni de `loose_pick_machine`.
- `docs/decisions/0046-sesiones-sueltas-y-nodos.md`.
- `hub/src/protocol/loose.ts` (peticiones `loose.runtimes`, `loose.list`, `loose.history` y `loose.continue`) y los ejemplos `protocol/examples/loose-*.json`.

Esta tarea es **solo `app/`** (Compose: `app/shared` para el protocolo y el cliente, `app/ui` para las pantallas). El hub ya está hecho: no lo toques. Lo importante es Android; Compose Desktop está congelado (no inviertas en él), pero tiene que seguir compilando.

## Qué hay en el hub (protocolo 0.28.0)
- `loose.runtimes {}` → `[{ runtime, name, canFork, searched[] }]`: los runtimes instalados. `searched` dice dónde se miró, para el estado vacío.
- `loose.list { runtime?, limit? }` → `LooseSession[]`, ya ordenadas de la más reciente a la más antigua.
- `loose.history { runtime, id, limit?, offset? }` → `{ messages: [{role, text, at?}], partial? }`. Con agy, `partial: true` significa que solo hay vista previa: dilo en la vista.
- `loose.continue { runtime, id, mode: "fork"|"here", text? }` → `SessionSummary` de la sesión de Potion que la continúa. Con `fork`, el título es «Copy of …». Desde ahí es una sesión normal: chat, permisos, eventos y mascota, sin código nuevo.
- Las sesiones de Potion que continúan una suelta llegan en `sessions.list` con `kind: "loose"` y `runtime`. Su `personaId` es `loose-claude`, `loose-opencode` o `loose-agy`, y `personas.list` **no** devuelve esas personas.
- «New session» (estado 6) es un `session.start` normal con `personaId: "loose-<runtime>"`.

## Qué hay que hacer (estados 1 a 6)
1. **Sección «Sessions»** en la portada móvil (`MobileHome.kt`) y en `SidebarNav.kt` (`loose_sessions_nav`), junto a las otras secciones.
   - Lista de filas `loose_session_row_<id>` con título, carpeta (corta, como en el resto de la app), fecha relativa e insignia `loose_runtime_badge` («Claude Code», «opencode», «Antigravity»).
   - Filtros por runtime `loose_filter_<runtime>`, solo para los instalados. Recarga al entrar y con un botón de recargar.
   - opencode tarda (una llamada a la CLI por carpeta): muestra que carga, sin bloquear la pantalla.
2. **Vacía:** `empty_state` con «No sessions found on this machine» y, debajo, las rutas de `searched` de cada runtime.
3. **Leer:** al pulsar una fila, su historial en la vista de chat de siempre (reutiliza el render de mensajes y markdown), en solo lectura.
   - Cabecera con runtime y carpeta.
   - En el pie, en lugar del compositor: «Continue in a copy» (`loose_continue_fork`) y, debajo, «The original stays as it is; you can keep using it in its app.»
4. **Continuar con copia:** el botón llama a `loose.continue` con `mode: "fork"` y abre la sesión resultante como cualquier sesión. La cabecera muestra `loose_forked_from` con «Copy of …» (el título). El primer mensaje que escribas va por `session.send` como siempre.
5. **Sin copia posible** (`canFork: false`, hoy agy):
   - aviso `loose_in_use_warning`: «This session may be open in another app. Writing here and there at once can mix the conversation.»;
   - botones «Continue here» (`loose_continue_here`, que hace `loose.continue` con `mode: "here"`) y «Just read» (sigues en solo lectura);
   - si `inUse` es true, el aviso va más visible.
6. **Nueva sesión suelta:** en el «+» de la portada (el mismo de «New persona»), «New session» (`loose_new`).
   - Eliges runtime (solo los instalados) y carpeta, reutilizando el selector de carpetas o entornos que ya existe (recientes, «No environment» o explorar).
   - El primer mensaje hace `session.start` con `personaId: "loose-<runtime>"`, `projectDir` y `text`.
- En la lista de conversaciones normal, las sesiones con `kind: "loose"` llevan la insignia del runtime en vez de la mascota de una persona, porque no tienen persona en `personas.list`. **Nada debe romperse** si una sesión tiene un `personaId` que no está en la lista de personas.

## Reglas
Lee `CLAUDE.md` y `docs/features/sesiones.md`.
- **Busca antes de escribir:** cliente de peticiones, lista de conversaciones, vista de chat, render de mensajes, selector de carpetas, menú «+», `empty_state`, fechas relativas e insignias. Reutiliza; no copies.
- Protocolo en `app/shared` (modelos serializables de `loose.*` y llamadas del cliente, como las demás peticiones). Pantallas en `app/ui/src/commonMain/kotlin/dev/potion/ui/sessions/` (p. ej. `LooseSessions.kt`, `LooseRead.kt`, `LooseNew.kt`) y estado en un ViewModel o store propio, como el resto. 300 líneas como máximo por archivo. Una cosa por archivo.
- Textos en inglés. Cada elemento con su `Modifier.testTag(...)`: llegan a uiautomator como `resource-id`.
- En el móvil, filas de una sola columna, tocables, y la insignia del runtime compacta.
- Cada estado con su test de vista o de modelo, que falle sin el cambio.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`, en `### Added`.
- No toques `hub/`, `gpui/`, `~/.potion`, `potion-siguiente.md` ni `app/androidApp/build.gradle.kts`. No arranques runtimes reales ni el emulador.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts`
- `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (con `ANDROID_HOME=$HOME/Android/Sdk` si hace falta), y luego `./gradlew --stop` si no hay otro build en marcha

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, los test tags que pusiste, en qué te separaste del diseño y por qué, y las salidas reales.
