# Tarea: sesiones sueltas, fase 1, parte del hub

Lee primero `docs/decisions/0046-sesiones-sueltas-y-nodos.md` (con la sección «Spike»: qué permite cada runtime, probado) y `docs/features/sesiones.md` (estados 1 a 6). Esta tarea es **solo el hub** (`hub/`). Las pantallas van en otra tarea.

## Diseño (síguelo; si algo no encaja, dilo en el resumen)
1. **Persona implícita por runtime.** Una sesión suelta es una sesión normal de Potion cuya persona es implícita: `loose-claude`, `loose-opencode` y `loose-agy`.
   - Nombre: «Claude Code», «opencode», «Antigravity».
   - Su runtime y el modelo por defecto del usuario.
   - No viven en disco y no llevan alma, memoria, rol ni herramientas del hub.
   - Así se reutilizan `SessionService` (admisión, cola, permisos, eventos, historial) y los runtimes sin duplicar nada.
   - `PersonaRepository` las ofrece solo para los runtimes instalados.
   - `personas.list` no las devuelve (las pantallas de personas no deben verlas).
   - `launch-spec.ts` no añade alma, memoria ni contrato de rol si la persona es suelta. Con Claude, la sesión usa los `settingSources` del usuario como cualquier Claude Code.
2. **Protocolo.**
   - `SessionSummary` gana `kind: "persona" | "loose"` (opcional, por defecto `persona`) y `runtime`.
   - `PersonaSummary` no cambia.
   - Peticiones nuevas en `hub/src/protocol/` (con su esquema, ejemplo en `protocol/examples/` y `bun scripts/export-schema.ts`):
     - `loose.list { runtime?, limit? }` → lista de `LooseSession`: `runtime`, `id`, `title` (título, o el primer mensaje o la vista previa), `projectDir`, `gitBranch?`, `updatedAt`, `createdAt?`, `canFork` (Claude y opencode sí, agy no) e `inUse?` (agy: `not_fully_idle`);
     - `loose.history { runtime, id, limit?, offset? }` → mensajes simplificados (`role`, `text`, `at?`) para leer sin continuar (estado 3). agy devuelve solo la vista previa: dilo en un campo `partial: true`;
     - `loose.continue { runtime, id, mode: "fork" | "here", text? }` → `SessionSummary` de la sesión de Potion que la continúa (estados 4 y 5). `mode: "fork"` con agy es un error claro («Antigravity can't copy a conversation: use mode here»).

   Sube `PROTOCOL_VERSION` (minor) y actualiza los fixtures que toque.
3. **Fuentes por runtime** (`hub/src/loose/`), cada una detrás de una interfaz `LooseSource` (list/history), inyectable para los tests:
   - **Claude:** `listSessions()` y `getSessionMessages()` del Agent SDK (ver `hub/spikes/loose-claude.ts`).
   - **opencode:** `opencode session list --format json` en cada carpeta reciente de la máquina (las de `sessions` del hub más las del navegador de carpetas), sin repetir. Historial con `opencode session export <id>`.
   - **agy:** lectura **solo lectura** (`bun:sqlite`, `readonly: true`) de `~/.gemini/antigravity-cli/conversation_summaries.db`, tabla `conversation_summaries` (`conversation_id`, `title`, `preview`, `step_count`, `last_modified_time`, `workspace_uris`, `not_fully_idle`). Si el título viene vacío, se usa la vista previa.
   - **Nunca escribas** en `~/.claude`, en el almacén de opencode ni en `~/.gemini`: solo el propio runtime, al copiar o continuar.
4. **Continuar.**
   - `SessionService.start` acepta `resumeId` y `fork` para personas sueltas, y pasa `resumeId`/`fork` en `RuntimeStartSpec`.
   - **Claude:** `query({ resume, forkSession: true })`.
   - **opencode:** `--session <id> --fork` en el primer turno; después, el id de la copia que devuelve.
   - **agy:** `--conversation <id>`.
   - La sesión de Potion guarda en `runtimeSessionId` el id de la copia, o el original en `mode: "here"`, y el título «Copy of …» o el de la original.

## Reglas
Lee `CLAUDE.md`.
- SRP: una fuente por runtime, un servicio de sesiones sueltas y los handlers en su propio archivo, registrados en `hub-router.ts`. 300 líneas como máximo por archivo.
- Cada pieza con tests que fallen sin ella, sin llamar a los runtimes reales: fuentes con salidas de ejemplo (JSON de opencode, SQLite temporal con la tabla de agy, un SDK falso) y el servicio con un runtime falso que registre `resumeId`/`fork`.
- Mensajes de error que ve la app, en inglés.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`.
- No toques `app/`, `gpui/`, `~/.potion` ni `potion-siguiente.md`. No arranques runtimes reales ni gastes cuota.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- `cd hub && bun test && bunx tsc --noEmit -p .`

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste del diseño y por qué, y las salidas reales.
