# Feature: evals en el editor de personas

## Propósito
Mostrar en el editor de cada persona el historial de sus últimas corridas de eval A/B (ganador, notas 0–10 y motivo del juez), generadas por el coordinador o desde la app.

## Archivos
- `hub/src/protocol/eval.ts` — mensajes `evals.run` y `evals.list`, y tipo `EvalResult`.
- `hub/src/evals/eval-runner.ts` — `EvalRunner.run` (reutiliza `blindJudge`, `askPersona` y `onceSpec`) y `EvalRunner.list`.
- `hub/src/coordinator/hub-toolset.ts` — herramienta MCP `eval_run` para el coordinador.
- `roles/coordinador.yaml` — guía corta para el bucle de mejora del `soul.md` (hasta 5 iteraciones o 10/10).
- `app/shared/.../protocol/Eval.kt` y `PersonaRepository.kt` — `evals(personaId)` y `runEval(...)`.
- `app/ui/.../persona/PersonaEvalsSection.kt` y `PersonaEditor.kt` — sección "Evals" de solo lectura.
- `gpui/src/ui/personas.rs`, `gpui/src/ui/personas_evals.rs` — editor de personas y sección `persona_evals_section` en GPUI.
- Tests: `hub/test/evals-api.test.ts`, `app/shared/.../EvalsRepositoryTest.kt`, `app/desktopApp/src/test/.../PersonaEvalsTest.kt`, `gpui/src/ui/personas_routines_memory_test.rs`.

## Datos de prueba
- Fixture en `protocol/examples/evals.json` (dos corridas para `kai`: `ev-1` con ganador `soul-breve`, `ev-2` empate).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Persona nueva | Abrir "New persona" (`load == null`) | No existe `persona_evals_section` |
| 2 | Cargando | Editar persona existente mientras responde `evals.list` | `persona_evals_section`, `persona_evals_loading` ("Loading evals…") |
| 3 | Sin corridas | Editar persona sin archivos `<home>/evals/*.json` | `persona_evals_empty` ("No evals yet.") |
| 4 | Con corridas | Editar persona con evals guardados | `eval_run_<id>` por corrida; `eval_winner_<id>` ("Winner: <label>" o "Tie"); notas `n/10` y motivo de cada variante |
| 5 | Error | `loadEvals` falla | `persona_evals_error` ("Couldn't load evals.") |

## Fuera de alcance
- Lanzar o editar evals manualmente desde un formulario en la UI (solo lectura; los evals los corre el coordinador con `eval_run` o un cliente por protocolo `evals.run`).
- Código de bucle automático en el hub: el coordinador decide cada iteración y actualiza `soul.md` con `persona_save`.
