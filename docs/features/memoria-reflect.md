# Feature: memoria reflect (propuestas de MEMORY.md)

> Lo usan los verificadores (skill `verify-feature`). La pantalla propia (`learnings_screen`) es solo web; Compose y GPUI cumplen los estados 2–6 con la bandeja dentro de Ajustes → Knowledge (congelados por 0054).

## Propósito
Revisar, aprobar o rechazar aprendizajes propuestos automáticamente al terminar sesiones (cuando `persona.reflect` está activo) o bajo demanda con `memory.reflect`, antes de añadirlos al `MEMORY.md` de la persona. Cuando `MEMORY.md` supera el 85 % de `MEMORY_MAX`, `reflect` también solicita propuestas de **compactación**: una línea más corta que resume o fusiona líneas existentes, indicando en `replaces` las líneas exactas a retirar al aprobar.

## Archivos
- `hub/src/protocol/memory.ts` — mensajes `memory.proposals.list`, `memory.proposal.resolve`, `memory.reflect`, evento `memory.proposal.changed` y campo opcional `replaces: string[]` en `MemoryProposal`.
- `hub/src/protocol/error-codes.ts` — código `memory_full` cuando `MEMORY.md` supera `MEMORY_MAX` al aprobar una propuesta o al guardar con `persona.save` / `memory_write`.
- `hub/src/protocol/hub-messages.ts` — campo opcional `memoryChars` en `PersonaSummary` (caracteres actuales de `MEMORY.md` al listar personas).
- `hub/src/protocol/persona-config.ts` — campo opcional `reflect: boolean`.
- `hub/src/personas/memory-reflector.ts` y `hub/src/store/memory-proposal-repository.ts` — extracción con modelo barato (`hub/src/runtime/cheap-model.ts`), compactación (> 85 % de `MEMORY_MAX`), filtrado de `replaces` contra la memoria actual, deduplicación y persistencia SQLite (migración #8).
- `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/MemoryProposal.kt` y `data/MemoryProposalRepository.kt` — contrato y repositorio compartido (listo para Android y cliente GPUI).
- `gpui/src/ui/memory.rs`, `gpui/src/ui/settings_knowledge.rs`, `gpui/src/ui/personas.rs` — bandeja `memory_proposals_*` dentro de Ajustes → Knowledge y toggle `persona_reflect_toggle` en GPUI (congelado por 0054: sin pantalla propia; la pantalla propia es solo web).
- Tests: `hub/test/memory-reflect.test.ts`, `app/shared/src/commonTest/kotlin/dev/potion/shared/MemoryProposalRepositoryTest.kt`, `gpui/src/ui/personas_routines_memory_test.rs`, `gpui/src/ui/knowledge_test.rs`.

## Datos de prueba
- Fixture en `protocol/examples/memory-proposals.json` (`mp-1` pendiente y `mp-2` aprobada con `replaces` para `kai`).

## Estados esperados
La bandeja vive en su propia pantalla `learnings_screen` (mapa `ajustes.md` estado 4), no dentro de Ajustes → Knowledge: allí solo queda la fila con el contador (`learnings_badge`). Páginas largas se paginan o pliegan por persona.
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Reflect desactivado | Abrir editor de persona sin `reflect: true` | Toggle `persona_reflect_toggle` apagado (por defecto `false`) |
| 2 | Sin propuestas pendientes | Abrir `learnings_screen` sin propuestas `pending` | `memory_proposals_empty` con «No learnings to review» («No hay aprendizajes por revisar»); botón `memory_reflect_run` («Look for learnings») en la pantalla; sin contador en el índice de Ajustes |
| 3 | Propuestas pendientes | Tras terminar sesión con `reflect: true` o disparar `memory_reflect_run` | Propuestas plegadas por persona (`memory_proposal_group_<persona>`; con más de 20, `memory_proposals_more` con páginas de 20), fila `memory_proposal_<id>` con `line`, `reason`, persona y acciones `memory_approve_<id>` / `memory_reject_<id>`. Si tiene `replaces`, muestra `memory_proposal_replaces_<id>` con «Replaces N lines» y las líneas que se van a quitar antes de aprobar |
| 4 | Aprobada | Pulsar `memory_approve_<id>` | Sale de pendientes; si tiene `replaces`, primero elimina esas líneas de `MEMORY.md` y después añade `line` (comprobando `MEMORY_MAX` sobre el resultado) |
| 5 | Rechazada | Pulsar `memory_reject_<id>` | Sale de pendientes y `MEMORY.md` no cambia |
| 6 | Error | `memory.proposal.resolve` o `memory.reflect` falla (p. ej. código `memory_full` por el límite `MEMORY_MAX` o sin red) | `memory_proposals_error` con el detalle del hub; si falla por `MEMORY_MAX`, muestra «MEMORY.md of <persona> is full: trim it in Ajustes → Knowledge first» («…: recórtalo primero en Ajustes → Knowledge») con acceso a su fila (`knowledge_persona_<id>`) para recortarla allí |

## Fuera de alcance
- Auto-escritura directa en `MEMORY.md` sin aprobación humana (`humanOnly`).
- Edición inline del texto propuesto antes de aprobar (el usuario puede editar `MEMORY.md` desde el editor de persona).
