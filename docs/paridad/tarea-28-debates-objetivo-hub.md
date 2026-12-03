# Tarea: debates con objetivo (decisión 0047), parte del hub

Lee primero, enteros:
- `docs/decisions/0021-debates-en-grupo.md` y `docs/decisions/0047-debates-con-objetivo.md`.
- `docs/features/debates.md`, estados 1 a 10.
- `hub/src/debates/`, `hub/src/store/debate-repository.ts`, `hub/src/protocol/debate.ts` y `hub/test/debate.test.ts`.
- Cómo se resuelven las propuestas de memoria (`hub/src/protocol/memory.ts` y su servicio) y cómo se crean tarjetas (`card.create`).

Esta tarea es **solo el hub** (`hub/`). Las pantallas van en otra tarea.

## Diseño (síguelo; si algo no encaja, dilo en el resumen)
1. **Objetivo** (`hub/src/debates/debate-goal.ts`): esquemas zod en `protocol/debate.ts`.
   - `DebateGoal` es una unión discriminada por `kind`:
     - `choose`: `{ question, options: string[2..5] }`;
     - `decision`: `{ question }`;
     - `cards`: `{ question }`;
     - `risks`: `{ question }`.
   - `debate.start` gana `goal` (obligatorio) y `moderatorId?` (debe ser una de las personas del debate). Con `decision` o `cards` exige `projectDir`, con el error «This goal needs a project folder».
   - Los debates guardados sin `goal` se leen como `{ kind: "free" }`, que solo existe para leer y nunca se acepta en `debate.start`.
2. **Prompts** (`debate-prompts.ts`):
   - el de apertura pone el objetivo **antes** del tema: «Objetivo: … Cada aportación tiene que acercar al grupo a ese resultado»;
   - con `choose`, las opciones numeradas;
   - el coordinador cierra con `[CLOSE]` cuando el resultado ya se puede redactar.
3. **Resultado** (`debate-outcome.ts`):
   - Al cerrarse el debate (`others_passed`, `all_passed`, `coordinator`, `max_turns`, o `user` con `withOutcome`), el hub pide el resultado al **moderador**: el coordinador si está, si no `moderatorId`, y si no la primera persona.
   - Lo pide en la sesión del moderador, con un prompt que exige **un solo bloque JSON** con el esquema del tipo:
     - `choose`: `{ winner: index, reasons: string[], rejected: [{ option, why }] }`;
     - `decision`: `{ title, context, decision, consequences: string[] }`;
     - `cards`: `{ cards: [{ title, body }] }`, de 1 a 8, con el criterio de aceptación en `body`;
     - `risks`: `{ items: [{ risk, severity: "low"|"medium"|"high", mitigation }], openQuestions: string[] }`.
   - Extrae el JSON del texto (con o sin ```json) y valida.
     - Si no vale, **un** reintento en la misma sesión con el error de validación.
     - Si vuelve a fallar, queda en `failed` con `raw`.
   - `Debate.outcome` es `{ status: drafting|proposed|approved|discarded|failed, draft?, raw?, error?, applied?, moderatorId, updatedAt }`.
   - Emite `debate.changed` en cada cambio.
4. **Peticiones:**
   - `debate.outcome.update { debateId, draft }`: valida contra el esquema del tipo; solo en `proposed`.
   - `debate.outcome.resolve { debateId, decision: approve|discard }`.
   - `debate.outcome.redraft { debateId }`: desde `discarded` o `failed` vuelve a `drafting`.
   - `debate.close` gana `withOutcome` (por defecto `true`).
5. **Aplicar** (`debate-outcome-apply.ts`, una función por tipo):
   - `decision`:
     - escribe `docs/decisions/NNNN-<slug>.md` en `projectDir`, con el siguiente número libre (cuatro cifras, mirando los archivos existentes) y el formato de las decisiones del repo (título, Contexto, Decisión, Consecuencias);
     - **no** sobrescribe nunca ni hace commit;
     - `applied = { path }`.
   - `cards`: crea cada tarjeta en el Backlog con el servicio de tarjetas existente (el mismo que usa `card.create`). `applied = { cardIds }`.
   - `choose` y `risks`: no escriben nada. `applied = { saved: true }`.
   - Si aplicar falla (la carpeta no existe, por ejemplo), la propuesta sigue en `proposed` y la petición devuelve el error.
6. **Persistencia:** todo va en `DebateRepository`, como hasta ahora. Al arrancar, un debate en `drafting` pasa a `failed` con el error «The hub restarted while drafting».

Sube `PROTOCOL_VERSION` (minor). Añade ejemplos en `protocol/examples/` (un debate con `outcome` en `proposed` de cada tipo, o al menos `cards` y `decision`) y ejecuta `bun scripts/export-schema.ts`.

## Reglas
Lee `CLAUDE.md`.
- SRP: el objetivo, la redacción y la aplicación van en archivos distintos, y el servicio solo los orquesta. 300 líneas como máximo por archivo: `debate-service.ts` ya tiene 205, así que no lo engordes.
- **Busca antes de escribir:** servicio de tarjetas, extracción de JSON (si ya hay un helper en `cheap-model.ts` u otro sitio, úsalo), `DomainError`, `slug`.
- **Tests con sesiones falsas, que fallen sin cada pieza:**
  - validación de cada tipo;
  - `decision`/`cards` sin carpeta;
  - el prompt de apertura con objetivo y opciones;
  - redacción válida; inválida, luego reintento válido; dos veces inválida, luego `failed`;
  - editar, aprobar y descartar, y redactar de nuevo;
  - aplicar `decision`: número siguiente, sin sobrescribir;
  - aplicar `cards` en el Backlog;
  - reinicio en `drafting`, luego `failed`;
  - un debate antiguo sin `goal` se lee como `free`.
- Mensajes que ve la app, en inglés.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`.
- No toques `app/`, `gpui/`, `~/.potion` ni `potion-siguiente.md`. No arranques runtimes reales. **No lances subagentes ni tareas en segundo plano:** hazlo todo tú.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- `cd hub && bun test && bunx tsc --noEmit -p .`

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste del diseño y por qué, y las salidas reales.
