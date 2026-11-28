# Tarea: invariantes de fronteras de módulos

Repo Potion. Lee primero `CLAUDE.md` y `scripts/invariants.ts` junto con `scripts/invariants.test.ts`, que es el gate `invariants` del harness.

## Objetivo
Añadir a `scripts/invariants.ts` reglas que **rompan el gate** cuando un módulo importa algo que no debe:
1. **Kotlin:** ningún archivo de `app/shared/src/` importa `dev.potion.ui.` (shared no depende de la UI). Ningún archivo de `app/ui/src/` importa `dev.potion.desktop.` ni `dev.potion.android.` (la UI común no depende de una plataforma; comprueba los paquetes reales con grep antes de fijarlos).
2. **Hub:**
   - `hub/src/protocol/` no importa nada de fuera de `hub/src/protocol/` (salvo `zod`). Es el contrato y no depende de la implementación.
   - `hub/src/board/`, `hub/src/gates/`, `hub/src/personas/` y `hub/src/questions/` no importan de `hub/src/api/` (la lógica no depende del transporte).
   - Comprueba primero que hoy se cumplen. Si alguna regla ya se viola, **no la arregles**: anótala en el resumen y deja esa regla con una lista de excepciones explícita y comentada.
3. **GPUI:** `gpui/src/protocol/` no usa `crate::ui` ni `crate::state`.

## Diseño
- Una función pura por regla (`checkImports(files, rule)`), testeada en `scripts/invariants.test.ts` con un caso que viola y otro que no.
- Mensajes que digan qué archivo, qué import y qué hacer.

## Reglas
- No toques código fuera de `scripts/` salvo para leer.
- No hagas commits ni cambies de rama.

## Hecho cuando
1. `bun scripts/invariants.ts && bun test scripts` pasa sobre el repo real.
2. Los tests nuevos pasan.
3. Resumen corto al final: reglas, excepciones encontradas y la salida real.
