# Tarea: las pasadas de gates en verde también quedan como evidencia

Repo Potion. El hub está en Bun/TypeScript, en `hub/`. Lee primero `CLAUDE.md`, `hub/src/gates/gate-service.ts`, `hub/src/board/evidence-links.ts` y `docs/features/gates.md`.

## Objetivo
Hoy solo se guarda como evidencia (`attachLog`) la salida del gate que **falla**. Cuando una pasada de gates termina en verde, debe quedar también como evidencia vinculada a la tarjeta:
- un log por pasada (no uno por gate), con, para cada gate, su nombre, su comando, su `exitCode` real, su duración y el final de su salida;
- de tipo `log`, con un nombre del estilo `gates-passed-<startedAt>.log`.

Así el revisor y el humano ven **la prueba de que pasó**, no solo un estado verde.
- Si la evidencia lleva metadatos estructurados (mira el tipo de evidencia en `hub/src/protocol/`), añade `exitCode` por gate de forma opcional, sin romper clientes. Si para eso hay que tocar el protocolo, regenera el esquema (`cd hub && bun run schema`) y adapta mínimamente los modelos de Kotlin y Rust.
- Para no llenar el disco: guarda como mucho las **3 últimas** pasadas verdes por tarjeta y borra las anteriores. Las de fallos se quedan como están.

## Reglas
- No toques UI.
- No hagas commits ni cambies de rama.
- Si tocas el protocolo, también tienen que pasar `cd gpui && cargo test` y `cd app && ./gradlew -q :shared:desktopTest`; después ejecuta `./gradlew --stop`.

## Hecho cuando
1. Tests en `hub/test/`, junto a los de gates:
   - una pasada verde adjunta un log con todos los gates y sus `exitCode` 0;
   - con 4 pasadas verdes quedan 3;
   - una pasada fallida sigue adjuntando solo el log del gate que falló.
2. Pasan `cd hub && bun test` y `bunx tsc --noEmit -p .`.
3. `docs/features/gates.md` actualizado.
4. Resumen corto al final: archivos, tests y la línea real de cada suite.
