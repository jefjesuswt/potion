# 0038 — Revisión de planes: `ExitPlanMode` como documento con versiones

- **Fecha**: 2026-11-25
- **Estado**: aceptado

## Contexto
Un agente en modo plan termina llamando a `ExitPlanMode`. Hasta ahora eso pasaba por el puente genérico de permisos (`canUseTool` → `PermissionBroker`), y la app mostraba "Permission needed: ExitPlanMode" con Permitir/Denegar: ni se leía bien el plan, ni se podía comentar, editar o comparar con la vuelta anterior. La vista de planes de Antigravity sirve de referencia, pero se queda corta.

## Decisión
- **Dónde se intercepta**: en `RuntimeEventBridge.askPermission`, no dentro de `ClaudeRuntime`. El bridge recibe un puerto opcional `PlanGate { handles(toolName); review(...) }` que implementa `PlanReviewService`. Así el runtime de Claude solo cambia en una línea (pasar `updatedInput`) y la pieza no depende del SDK. El estado de la sesión pasa a `waiting_permission` igual que con un permiso.
- **Qué espera el SDK** (0.3.330, comprobado en la documentación vía Context7 y en el propio `ExitPlanModeV2Tool` del CLI):
  - Aprobar = `{ behavior: "allow", updatedInput }`. El CLI lee `updatedInput.plan` si existe: si es distinto del original lo guarda en el archivo del plan y marca `planWasEdited`, que hace que el resultado de la herramienta le devuelva el plan editado al agente. Por eso, si la última versión es tuya, se aprueba con `updatedInput = { ...input, plan: <tu texto> }`.
  - Pedir cambios = `{ behavior: "deny", message }`. El agente sigue en modo plan, revisa y vuelve a llamar a `ExitPlanMode` → versión N+1 del mismo plan.
- **Un plan por sesión**, con versiones 1..N (las del agente y las tuyas al editar). Comentarios anclados a un **bloque** (índice del bloque de markdown de primer nivel + cita del texto), porque el bloque es la unidad que la app sabe pintar y citar. Cada comentario se manda una sola vez (`sent`).
- **Mensaje de "Pedir cambios"** (`plan-feedback.ts`): cada bloque comentado citado con `>` y su comentario debajo, más el mensaje general opcional; si la última versión la editaste tú, se incluye entera como base.
- **Persistencia**: SQLite (`plan_reviews` con el JSON del plan y los comentarios, `plan_versions` con el texto) y una copia legible en `<proyecto>/.potion/plans/<sesión>-vN.md`. Si la copia falla (carpeta de solo lectura) no se bloquea la revisión.
- **Diff entre versiones**: lo calcula el cliente (diff por líneas, LCS) con los dos textos de `plan.version`; el hub no necesita git para esto.
- **Protocolo `0.25.0`**: `plans.list`, `plan.version`, `plan.comment`, `plan.comment.delete`, `plan.edit`, `plan.approve`, `plan.requestChanges` y el evento `plan.changed`.
- **Bloques**: encabezados, párrafos, bloques de código y **cada paso de una lista de primer nivel** (con sus subpuntos). Los planes suelen ser una lista numerada sin líneas en blanco; sin esto, todo el plan era un solo bloque comentable.
- **GPUI**: el documento se abre en el panel derecho, dentro de la pestaña **Agent** (el resumen de la sesión: estado, entorno, contexto, plan, cambios y tareas; docs/features/panel-agente.md), y el chat sigue a la vista. Los comentarios van **debajo de su bloque** con otra tipografía (cursiva, raya lateral), no en un margen: el panel es estrecho y así se leen en orden. El botón "Comment" solo aparece al pasar el ratón por un bloque sin comentarios. El markdown se pinta por bloques con el mismo `ui/markdown.rs`. Los errores del hub (p. ej. `not_pending`) se ven en la barra de decisión.

## Alternativas descartadas
- **Reusar `PermissionBroker`** con un tipo de permiso especial: mezclaría versiones y comentarios en algo que solo sabe "allow/deny".
- **Anclar comentarios a rangos de texto**: GPUI no expone selección dentro de `TextView`; el bloque basta para citar con precisión.
- **Diff en el hub con `git diff --no-index`**: dependería de git y de los archivos de `.potion/plans`.

## Verificación
- `hub/test/plan-review.test.ts`: versión 1 al interceptar, comentarios, pedir cambios (mensaje con cita), versión 2, editar y aprobar con `updatedInput.plan`, caducar al abortar; fixtures en `protocol-fixtures.test.ts`.
- GPUI: tests de bloques, diff, estado, documento y tarjeta (`gpui/src/ui/plan/`).
- Punta a punta con Claude real (SDK 0.3.330): el `canUseTool` de `ExitPlanMode` trae `plan` en la entrada; el deny con las citas hizo que el agente rehiciera los dos pasos comentados y volviera a llamar a `ExitPlanMode` (v2); el allow devolvió "User has approved your plan". Capturas en `docs/evidence/plan-review/`.

## Pendiente
- **Android / Compose**: hecho en esta rama. Tarjeta en el chat y el plan en la vista Agent (en el móvil, la hoja inferior). Sin hover: tocar un bloque ofrece "Comment", y la caja de comentario va fija al pie, sobre el teclado. `splitPlanBlocks` y `planDiff` replican `blocks.rs` y `diff.rs`, porque el índice de bloque es parte del contrato.
- Abiertos: #45 (modo tras aprobar), #46, #47, #51 (push), #52 (verificar en el emulador), #53, #54.
