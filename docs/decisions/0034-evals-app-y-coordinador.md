# 0034 — Evals desde la app y desde el coordinador (D3 parte 1)

- **Fecha**: 2026-11-24
- **Estado**: aceptado

## Contexto
`EvalRunner` ya comparaba dos variantes de `soul.md` a ciegas (`docs/decisions/0009`), pero solo desde un script CLI (`hub/scripts/eval-souls.ts`). Faltaba exponerlo por protocolo para que la app muestre los resultados y el coordinador pueda iterar sobre el `soul.md` de cualquier persona sin quemar código de bucle en el hub.

## Decisión
- **Protocolo (`0.22.0`, `hub/src/protocol/eval.ts`)**:
  - `evals.run`: recibe `EvalRequest` (`task`, `files?`, `basePersonaId`, 2 `variants`, `judgePersonaId`, `rubric`) y devuelve `EvalResult`.
  - `evals.list { personaId? }`: lee `<home>/evals/*.json`, filtra opcionalmente por `basePersonaId` y devuelve las corridas ordenadas de más reciente a más antigua.
- **Reutilización en el hub (`hub/src/evals/eval-runner.ts`)**:
  - `EvalRunner` sigue usando `blindJudge`, `onceSpec` y ahora reutiliza `askPersona` para invocar al juez en vez de duplicar la llamada a `runOnce`.
  - Cada corrida persistida guarda también `basePersonaId` y `judgePersonaId` para poder filtrarla en `evals.list`.
- **Herramienta MCP `eval_run` (`hub/src/coordinator/hub-toolset.ts`, `roles/coordinador.yaml`)**:
  - `eval_run` delega en `evals.run` vía el `Router` y devuelve al coordinador solo un resumen compacto (`id`, `winner`, `scores` con nota y motivo), ahorrando tokens.
  - **El bucle lo hace el agente, no el hub**: `roles/coordinador.yaml` añade la guía corta (leer perfil con `persona_get`, correr `eval_run` contra una variante, revisar el motivo del juez, guardar con `persona_save` si mejora, repetir como máximo 5 veces o hasta 10/10).
- **UI de solo lectura (`app/ui/.../persona/PersonaEvalsSection.kt`, `PersonaEditor.kt`)**:
  - Sección **Evals** al final del editor de una persona existente con sus últimas corridas (tarea, ganador/empate, notas `n/10` y motivo del juez).

## Verificación
- Contrato de esquemas (`protocol/schema/*.json` + `protocol/examples/evals.json`) en Hub y Kotlin (`ProtocolFixturesTest`).
- Tests de integración en `hub/test/evals-api.test.ts` (`evals.run`, `evals.list`, `eval_run` en `HubToolset`).
- Tests de UI y repositorio en `EvalsRepositoryTest` y `PersonaEvalsTest`.
