# Feature: memoria reflect (propuestas de MEMORY.md)

## Propósito
Revisar, aprobar o rechazar aprendizajes propuestos automáticamente al terminar sesiones (cuando `persona.reflect` está activo) o bajo demanda con `memory.reflect`, antes de añadirlos al `MEMORY.md` de la persona. Cuando `MEMORY.md` supera el 85 % de `MEMORY_MAX`, `reflect` también solicita propuestas de **compactación**: una línea más corta que resume o fusiona líneas existentes, indicando en `replaces` las líneas exactas a retirar al aprobar.

## Archivos
- `hub/src/protocol/memory.ts` — mensajes `memory.proposals.list`, `memory.proposal.resolve`, `memory.reflect`, evento `memory.proposal.changed` y campo opcional `replaces: string[]` en `MemoryProposal`.
- `hub/src/protocol/error-codes.ts` — código `memory_full` cuando `MEMORY.md` supera `MEMORY_MAX` al aprobar una propuesta o al guardar con `persona.save` / `memory_write`.
- `hub/src/protocol/hub-messages.ts` — campo opcional `memoryChars` en `PersonaSummary` (caracteres actuales de `MEMORY.md` al listar personas).
- `hub/src/protocol/persona-config.ts` — campo opcional `reflect: boolean`.
- `hub/src/personas/memory-reflector.ts` y `hub/src/store/memory-proposal-repository.ts` — extracción con modelo barato (`hub/src/runtime/cheap-model.ts`), compactación (> 85 % de `MEMORY_MAX`), filtrado de `replaces` contra la memoria actual, deduplicación y persistencia SQLite (migración #8).
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/MemoryProposal.kt` y `data/MemoryProposalRepository.kt` — contrato y repositorio compartido (listo para Android y cliente GPUI).
- `gpui/src/ui/memory.rs`, `gpui/src/ui/personas.rs` — bandeja `memory_proposals_*` y toggle `persona_reflect_toggle` en GPUI.
- Tests: `hub/test/memory-reflect.test.ts`, `app/shared/src/commonTest/kotlin/dev/potion/shared/MemoryProposalRepositoryTest.kt`, `gpui/src/ui/phase4_test.rs`.

## Datos de prueba
- Fixture en `protocol/examples/memory-proposals.json` (`mp-1` pendiente y `mp-2` aprobada con `replaces` para `kai`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Reflect desactivado | Abrir editor de persona sin `reflect: true` | Toggle `persona_reflect_toggle` apagado (por defecto `false`) |
| 2 | Sin propuestas pendientes | Abrir bandeja de memoria sin propuestas `pending` | `memory_proposals_empty` centrado con «No hay aprendizajes pendientes» y una línea que explica de dónde salen las propuestas; botón `memory_reflect_run` en la cabecera |
| 3 | Propuestas pendientes | Tras terminar sesión con `reflect: true` o disparar `memory_reflect_run` | `memory_proposals_list`, fila `memory_proposal_<id>` con `line`, `reason`, persona y acciones `memory_approve_<id>` / `memory_reject_<id>` (y líneas en `replaces` si es compactación) |
| 4 | Aprobada | Pulsar `memory_approve_<id>` | Sale de pendientes; si tiene `replaces`, primero elimina esas líneas de `MEMORY.md` y después añade `line` (comprobando `MEMORY_MAX` sobre el resultado) |
| 5 | Rechazada | Pulsar `memory_reject_<id>` | Sale de pendientes y `MEMORY.md` no cambia |
| 6 | Error | `memory.proposal.resolve` o `memory.reflect` falla (p. ej. código `memory_full` por límite `MEMORY_MAX` o sin red) | `memory_proposals_error` con el detalle del hub |

## Fuera de alcance
- Auto-escritura directa en `MEMORY.md` sin aprobación humana (`humanOnly`).
- Edición inline del texto propuesto antes de aprobar (el usuario puede editar `MEMORY.md` desde el editor de persona).
