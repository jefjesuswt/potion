# Tarea: gates funcionales (E2E) en el harness

Repo Potion. Lee primero `CLAUDE.md`, `.potion/harness.json`, `hub/src/gates/harness.ts` (formato) y `docs/features/gates.md`.

## Objetivo
Hoy los gates de Potion son solo estáticos. Hay que añadir gates **funcionales** que levanten el hub real y validen comportamiento:
1. `e2e board`: ejecuta `app/scripts/e2e-board.sh`, que levanta el hub real sin Claude y prueba la app de escritorio con Compose test. Va con `on: ["review"]` y un timeout amplio (1800 s).
2. `e2e hub smoke`: un smoke del hub **sin Claude** (sin cuota) que arranque el hub con un `POTION_HOME` temporal y compruebe por WebSocket `hello`, `personas.list`, `card.create`, `card.move` y `search.status`. Mira `hub/scripts/smoke.ts` y `smoke-phase3.ts` y reutiliza lo que sirva. Va en `hub/scripts/smoke-noclaude.ts`, con `on: ["review"]`.
3. `e2e-desktop.sh` usa Claude Haiku y gasta cuota, así que **no** entra en el harness. Documenta en `docs/features/gates.md` que se lanza a mano.

## Reglas
- No cambies el formato del harness; si necesitas algo nuevo, para y explica por qué.
- No toques UI.
- No hagas commits ni cambies de rama.
- No lances la app gráfica fuera de lo que hagan los propios scripts (Compose test corre en un proceso de test).
- Al terminar con Gradle, ejecuta `./gradlew --stop`.

## Hecho cuando
1. `.potion/harness.json` tiene los dos gates nuevos y ejecutas los dos de verdad, con salida 0. Copia la última línea de cada uno en el resumen.
2. Hay un test en `hub/test/` que valide el harness actualizado con el parser de `hub/src/gates/harness.ts`.
3. `docs/features/gates.md` actualizado.
4. Resumen corto al final: archivos, la salida real de los gates y su duración.
