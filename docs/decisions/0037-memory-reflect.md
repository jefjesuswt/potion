# 0037 — Paso `reflect` de memoria (`memory.proposals`) y paridad Android / GPUI

- **Fecha**: 2026-11-24
- **Estado**: aceptado

## Contexto
Quedaba pendiente en el hub el paso opcional **reflect** al cerrar una sesión (SPEC §5.4, §6.1 y §14): proponer recuerdos nuevos con un modelo barato para que el usuario los apruebe desde la app antes de escribir en `MEMORY.md`, además de dejar documentada la regla de paridad Android / GPUI en `CLAUDE.md`.

## Decisión
- **Helper compartido (`hub/src/runtime/cheap-model.ts`)**: se extrajo de `SessionTitler` la cadena de modelos ligeros (`opencode/free` → `agy/hydrogen` → `claude/haiku`) y `askOnce`, reutilizada ahora por `SessionTitler` y `MemoryReflector`.
- **Configuración (`reflect` en `persona.yaml`, por defecto `false`)**: al detenerse una sesión (`session.status` → `stopped`) de una persona con `reflect: true`, `MemoryReflector.onSessionStopped` resume la sesión y propone hasta 3 líneas nuevas no duplicadas respecto a `MEMORY.md` ni propuestas pendientes.
- **Protocolo `0.24.0` (`hub/src/protocol/memory.ts`)**:
  - `memory.proposals.list { personaId?, status? }`, `memory.proposal.resolve { proposalId, decision: approve|reject }`, `memory.reflect { sessionId }` (lanzamiento manual).
  - Evento en vivo `memory.proposal.changed`.
  - Aprobar escribe en `MEMORY.md` vía `PersonaRepository.save`, respetando el tope `MEMORY_MAX` (2200 caracteres).
- **Persistencia SQLite (`database.ts` migración #8, `MemoryProposalRepository`)** y paridad en Kotlin `shared` (`MemoryProposal.kt`, `MemoryProposalRepository`, `PersonaProfile.reflect`, `graph.memoryProposals`).
- **Paridad Android / GPUI (`CLAUDE.md`)**: los feature maps (`docs/features/*.md`) actúan como contrato independiente de plataforma antes de implementar pantallas nuevas en Android o GPUI.

## Verificación
- Esquemas regenerados (`protocol/schema/*.json`) y fixture `protocol/examples/memory-proposals.json` validado en hub y Kotlin (`ProtocolFixturesTest`).
- Tests de `MemoryReflector`, deduplicación, tope `MEMORY_MAX`, idempotencia y `SessionTitler` en `hub/test/memory-reflect.test.ts` y `session-titler.test.ts`.
- Tests de `MemoryProposalRepositoryTest.kt` en `:shared:desktopTest`.
