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
  - `gpui/src/ui/plan/`: `document.rs` (cabecera y barra de decisión), `body.rs` (lectura, diff y editor), `blocks.rs` (bloques del markdown), `diff.rs` (diff por líneas), `comments.rs` (comentarios bajo el bloque y caja de comentario), `card.rs` (tarjeta en el chat), `status.rs` (textos y colores del estado)
  - El plan vive en la pestaña Agent del panel derecho: `docs/features/panel-agente.md`
  - `gpui/src/ui/plan/view.rs` y `view_actions.rs` (entidad `PlanView`) con `gpui/src/client/plan_api.rs`: llamadas al hub; `gpui/src/ui/shell_plan_actions.rs`: abrir el plan desde el chat y el panel
  - tests: `gpui/src/ui/plan/plan_test.rs`, `blocks.rs`, `diff.rs`
- Android / Compose
  - `app/shared/.../protocol/PlanReview.kt`, `app/shared/.../data/PlanReviewRepository.kt` (`graph.plans`)
  - `app/ui/.../plan/`: `PlanBlocks.kt` y `PlanDiff.kt` (lo mismo que `blocks.rs` y `diff.rs`), `PlanCard.kt` (tarjeta en el chat), `PlanReviewView.kt` (documento), `PlanBody.kt` (bloques, comentarios, diff, editor), `PlanSummary.kt` (sección Plan de la vista Agent)
  - `app/ui/.../panel/PanelContent.kt`: la vista Agent abre el plan; en el móvil es la hoja inferior
  - tests: `app/ui/src/commonTest/.../PlanBlocksTest.kt`, `app/desktopApp/src/test/.../PlanReviewTest.kt`

## Datos de prueba
- Fixture `protocol/examples/plan-reviews.json`: un plan `plan-1` de la sesión `s-1` (Kai) con dos versiones (v1 del agente, v2 del agente tras los comentarios), un comentario enviado en v1 y estado `pending`.
- De punta a punta: una persona con `permissionMode: plan` en un proyecto de prueba, con un prompt como "Planea añadir un README con tres secciones". El hub escribe `.potion/plans/<sesión>-v1.md` en ese proyecto.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Plan listo | El agente llama a `ExitPlanMode` | Encima del compositor, tarjeta con "Plan ready for review", el título, "v1 · 0 comments" y el botón `plan_open_<planId>` "Review plan". No aparece "Permission needed: ExitPlanMode". La sesión queda en `waiting_permission` |
| 2 | Documento | "Review plan" en la tarjeta, o `agent_plan_row` en la pestaña Agent del panel derecho | El plan se abre **en el panel derecho** (pestaña Agent), con el chat al lado: "Agent" (`plan_back`) vuelve al resumen; título, estado "Waiting for your review", versiones `plan_version_<n>` ("v1"); el markdown por bloques (encabezados, párrafos, cada paso de una lista de primer nivel con sus subpuntos, cada bloque de código). Al pasar el ratón por un bloque **sin comentarios** aparece `plan_comment_btn_<i>` "Comment" |
| 3 | Comentar | `plan_comment_btn_<i>`, escribir en el campo "Comment on this block…", `plan_comment_send` "Comment" (`plan_comment_cancel` cierra) | El bloque se resalta mientras escribes; el comentario queda **debajo del bloque**, en cursiva y con una raya a la izquierda (ámbar si no se ha enviado), con "Not sent yet" y `plan_comment_delete_<id>` "Delete"; un bloque comentado ya no muestra el botón al pasar el ratón, sino `plan_comment_add_<i>` "Add comment" bajo sus comentarios; el botón pasa a "Request changes (N)" |
| 4 | Editar | `plan_edit` "Edit" | Editor de markdown crudo `plan_editor`; `plan_edit_save` "Save as new version" crea vN+1 (autor "you"); `plan_edit_cancel` "Cancel" vuelve |
| 5 | Pedir cambios | `plan_request_changes` | El agente recibe un deny con cada bloque citado (`> …`) y su comentario; estado "Agent is revising…"; los hilos dicen "Sent to the agent"; Aprobar y Pedir cambios se desactivan con "The agent is not waiting for an answer on this plan." |
| 6 | Nueva versión | El agente vuelve a llamar a `ExitPlanMode` | Aparece `plan_version_2` "v2" y el documento salta a ella; estado "Waiting for your review"; los comentarios de v1 siguen al final, bajo "From v1", con su cita |
| 7 | Diff | `plan_compare` "Compare with v1" | Resumen "v1 → v2: N lines added, M removed" y `plan_diff` con líneas añadidas (verde, `+`) y quitadas (rojo, `-`); debajo, los comentarios de v1 |
| 8 | Aprobar | `plan_approve` "Approve" | Estado "Approved"; el agente recibe "User has approved your plan" y sale de plan mode con la última versión (si es tuya, con tu texto); `plan_edit` se desactiva; la tarjeta del chat dice "Plan approved" |
| 9 | Caducado | Se detiene la sesión o se interrumpe mientras espera | `plan_status` "Expired"; Aprobar y Pedir cambios desactivados |
| 10 | Error | Aprobar algo que ya no espera (`not_pending`) | El mensaje del hub, en rojo, en la barra de decisión |

## Móvil (Android)
Los mismos datos y textos; cambia cómo se llega y cómo se comenta, porque no hay ratón:

| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| M1 | Plan listo | El agente presenta el plan | En el chat, tarjeta `plan_card` con "Plan ready for review", el título, "v1 · 0 comments" y "Review plan" |
| M2 | Documento | "Review plan" | Se abre la hoja inferior (`PanelSheet`) en la pestaña Agent con el plan (`plan_doc`): "‹ Agent", estado, versiones, Compare / Edit, los bloques y, fijos abajo, "Request changes" y "Approve" |
| M3 | Elegir bloque | Tocar un bloque sin comentarios | El bloque se resalta y debajo aparece "Comment" (`plan_comment_btn_<i>`); tocarlo abre la caja de comentario (`plan_comment_field`) con "Cancel" y "Comment" |
| M4 | Comentado | Enviar un comentario | Debajo del bloque, en cursiva con raya lateral, el texto, "Not sent yet" y "Delete"; el bloque ofrece "Add comment" |
| M5 | Resumen | "‹ Agent" | La vista Agent con la sección "Plan" (`agent_plan_row`): título, estado y "v2 · 2 comments"; tocarla vuelve al documento |
| M6–M10 | Pedir cambios, v2, diff, aprobar, caducado | Como 5–9 | Igual que en escritorio |


Punta a punta con Claude real (Sonnet, modo plan) contra un hub local y GPUI en una salida headless, en `docs/evidence/plan-review/`: 01 tarjeta en el chat → 02 pestaña Agent → 03 plan en el panel → 04 "Comment" al pasar el ratón → 05 caja de comentario y comentarios bajo el bloque → 06 v2 con "From v1" y diff → 07 diff con la barra de decisión → 08 aprobado y resumen del agente → 10 tarjeta "Plan approved".

Android (`emulator-5556`, build de esta rama): `android-01-chat-card` (M1), `android-02-plan-sheet` (M2), `android-03-tap-block-comment` (M3). La caja de comentario fija al pie y M4–M5 quedan cubiertos por `PlanReviewTest` pero sin verificar en el dispositivo (#52).

## Push
Con push configurado y la app en segundo plano, cuando el agente se queda esperando un plan llega «<Persona> has a plan for you». En modo `full` lleva el título del plan, y al tocarla se abre la sesión (`potion://session/<id>`). Se retira al aprobar o pedir cambios, y vuelve a llegar con cada versión nueva que espera. No trae botones: el plan se revisa en la app.

## Fallos conocidos
- #45 al aprobar, la sesión sigue en modo "Plan"
- #46 Android: `not_pending` de un plan dice "That permission was already answered."
- #47 Android: la Intro del teclado en pantalla no envía en `PromptField`
- #52 verificar en el emulador M3–M5
- #53 "1 lines added" sin singular
- #54 pestaña Agent de GPUI sin Outputs ni Connectors

## Fuera de alcance
- Comentarios anclados a un rango dentro del bloque (se ancla el bloque entero) y respuestas dentro de un hilo.
- Pantalla de Android (el modelo y el repositorio en `app/shared` ya están).
- Planes de runtimes sin `ExitPlanMode` (opencode, agy).
