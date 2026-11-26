# Feature: Revisión de planes (plan mode)

## Propósito
Cuando un agente en modo plan termina su plan (`ExitPlanMode`), en vez de un "Permiso: ExitPlanMode" con Permitir/Denegar, el plan llega como un **documento revisable**: se lee en markdown, se comenta cualquier bloque (hilos en el margen, como los comentarios de un doc), se puede editar a mano, cada vuelta es una **versión** con su diff, y se cierra con **Aprobar** o **Pedir cambios**. Pedir cambios manda al agente los bloques comentados citados con su comentario; el agente revisa y vuelve a llamar a `ExitPlanMode`, que crea la versión siguiente.

## Archivos
- Hub
  - `hub/src/protocol/plan.ts`: `PlanReview`, `PlanVersion`, `PlanComment`, mensajes `plans.list`, `plan.version`, `plan.comment`, `plan.comment.delete`, `plan.edit`, `plan.approve`, `plan.requestChanges`; evento `plan.changed`
  - `hub/src/plans/plan-review-service.ts`: intercepta `ExitPlanMode` (vía `PlanGate` en `RuntimeEventBridge`), guarda versiones y resuelve la espera del agente
  - `hub/src/plans/plan-feedback.ts`: el mensaje de "Pedir cambios" (cita + comentario)
  - `hub/src/plans/plan-files.ts`: copia de cada versión en `<proyecto>/.potion/plans/<sesión>-vN.md`
  - `hub/src/plans/plan-reviews.ts`: cómo se engancha al hub (caducar al arrancar y al parar la sesión)
  - `hub/src/store/plan-repository.ts`: SQLite (`plan_reviews`, `plan_versions`)
  - `hub/src/api/plan-handlers.ts`
  - tests: `hub/test/plan-review.test.ts`
- Fixtures: `protocol/examples/plan-reviews.json`, `protocol/examples/plan-version.json`
- GPUI
  - `gpui/src/protocol/plan.rs`, `gpui/src/state/plan_state.rs`
  - `gpui/src/ui/plan/`: `document.rs` (cabecera y barra de decisión), `body.rs` (lectura, diff y editor), `blocks.rs` (bloques del markdown), `diff.rs` (diff por líneas), `margin.rs` (hilos de comentarios), `card.rs` (tarjeta en el chat y pestaña del panel derecho), `status.rs` (textos y colores del estado)
  - `gpui/src/ui/shell_plan_actions.rs`: llamadas al hub
  - tests: `gpui/src/ui/plan/plan_test.rs`, `blocks.rs`, `diff.rs`
- Android (pendiente de UI): `app/shared/.../protocol/PlanReview.kt`, `app/shared/.../data/PlanReviewRepository.kt`

## Datos de prueba
- Fixture `protocol/examples/plan-reviews.json`: un plan `plan-1` de la sesión `s-1` (Kai) con dos versiones (v1 del agente, v2 del agente tras los comentarios), un comentario enviado en v1 y estado `pending`.
- De punta a punta: una persona con `permissionMode: plan` en un proyecto de prueba, con un prompt como "Planea añadir un README con tres secciones". El hub escribe `.potion/plans/<sesión>-v1.md` en ese proyecto.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Plan listo | El agente llama a `ExitPlanMode` | Encima del compositor, tarjeta con "Plan ready for review", el título, "v1 · 0 comments" y el botón `plan_open_<planId>` "Review plan". No aparece "Permission needed: ExitPlanMode". La sesión queda en `waiting_permission` |
| 2 | Documento | "Review plan", o "Open plan" (`plan_panel_open_<planId>`) en la pestaña `tab_plan` del panel derecho | Vista `plan_doc` en el centro: "Back to chat" (`plan_back`), título, estado "Waiting for your review", versiones `plan_version_<n>` ("v1"); el markdown por bloques (encabezados, párrafos, cada paso de una lista de primer nivel con sus subpuntos, cada bloque de código), cada uno con su botón `plan_comment_btn_<i>` "Comment" |
| 3 | Comentar | `plan_comment_btn_<i>`, escribir en el campo "Comment on this block…", `plan_comment_send` "Comment" (`plan_comment_cancel` cierra) | El bloque se resalta mientras escribes; el hilo aparece en el margen a su altura, con "Not sent yet" y `plan_comment_delete_<id>` "Delete"; el bloque queda con una raya ámbar a la izquierda; el botón pasa a "Request changes (N)" |
| 4 | Editar | `plan_edit` "Edit" | Editor de markdown crudo `plan_editor`; `plan_edit_save` "Save as new version" crea vN+1 (autor "you"); `plan_edit_cancel` "Cancel" vuelve |
| 5 | Pedir cambios | `plan_request_changes` | El agente recibe un deny con cada bloque citado (`> …`) y su comentario; estado "Agent is revising…"; los hilos dicen "Sent to the agent"; Aprobar y Pedir cambios se desactivan con "The agent is not waiting for an answer on this plan." |
| 6 | Nueva versión | El agente vuelve a llamar a `ExitPlanMode` | Aparece `plan_version_2` "v2" y el documento salta a ella; estado "Waiting for your review"; los comentarios de v1 siguen en el margen bajo "From v1" con su cita |
| 7 | Diff | `plan_compare` "Compare with v1" | Resumen "v1 → v2: N lines added, M removed" y `plan_diff` con líneas añadidas (verde, `+`) y quitadas (rojo, `-`); al lado, los comentarios de v1 |
| 8 | Aprobar | `plan_approve` "Approve" | Estado "Approved"; el agente recibe "User has approved your plan" y sale de plan mode con la última versión (si es tuya, con tu texto); `plan_edit` se desactiva; la tarjeta del chat dice "Plan approved" |
| 9 | Caducado | Se detiene la sesión o se interrumpe mientras espera | `plan_status` "Expired"; Aprobar y Pedir cambios desactivados |
| 10 | Error | Aprobar algo que ya no espera (`not_pending`) | El mensaje del hub, en rojo, en la barra de decisión |

## Evidencia
Prueba de punta a punta con Claude real (Sonnet, modo plan) contra un hub local y GPUI en una salida headless: `docs/evidence/plan-review/` (01 tarjeta → 02 documento v1 → 03 caja de comentario → 05 cambios pedidos → 06 v2 → 07 diff → 08 editor → 09 aprobado → 10 tarjeta "Plan approved").

## Fuera de alcance
- Comentarios anclados a un rango dentro del bloque (se ancla el bloque entero) y respuestas dentro de un hilo.
- Pantalla de Android (el modelo y el repositorio en `app/shared` ya están).
- Notificación push del plan (la sesión sí queda en `waiting_permission`).
- Planes de runtimes sin `ExitPlanMode` (opencode, agy).
