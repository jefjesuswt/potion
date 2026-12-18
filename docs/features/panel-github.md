# Feature: panel de GitHub

> Decisión: `docs/decisions/0055-panel-github.md` (propuesta). Contrato de la UI única web (0054); no hay versión Android/GPUI que mantener. Lo usan los verificadores (skill `verify-feature`). Textos de UI solo en inglés.

## Propósito

Ver y operar las PRs de GitHub del proyecto dentro de Potion: listar las abiertas con checks, conflictos y task enlazada; fusionar una o varias con confirmación humana; ver el histórico de fusionadas y cerradas; abrir/cerrar/revisar PRs; pedir al GitHub manager que resuelva conflictos o actualice ramas (sin task ni revisión, USER.md); y enseñar el estado del PR en las tasks y como chips en el chat, con acciones de review/merge/close también desde el chat. El rol GitHub manager (hoy Remy) atiende chat y tasks, propone merges/close y solo el usuario los confirma. Ningún token de GitHub llega al cliente.

## Archivos

- Hub, GitHub: `hub/src/github/` (nuevo: `github-service.ts` con `gh` inyectable, `pr-model.ts` de normalización con `mergeable`/`mergeStateStatus`/`checks`, `pr-link.ts`, `merge-batch.ts` con orden, reintento de `UNKNOWN` y parada por `BEHIND`, `resolution-gates.ts` (validación del grafo de commits del push y cola secuencial del harness sobre el head empujado), `gh-errors.ts`), `hub/src/protocol/github.ts` (mensajes y DTO `PullRequest`, `PrLink`, `PrStatus`, `ResolutionGateRun`), `hub/src/protocol/client-messages.ts`, `client-responses.ts`, `hub-messages.ts` (`github.changed`, `github.mergeProgress`, `github.resolved`).
- Hub, tasks: `hub/src/board/board-service.ts` (`pr`/`prStatus`, vínculo por rama `potion/<8>`, `done` automático al fusionar con `verified` + head probado o `resolutionGateRun` verde del head fusionado, `task_pr_*`), `hub/src/board/card-rules.ts`, `hub/src/coordinator/tools/board-tools.ts` (`card_link_pr`), `hub/src/coordinator/tools/github-tools.ts` si el manager tiene alguna herramienta de lectura (nunca merge/close).
- Hub, rol: `roles/github-manager.yaml` (contrato, `denyTools` como **freno** con `gh pr merge/close/reopen`, `gh api`, `gh alias`, `gh extension`, `gh repo`, `git push --force`, push a main/master/HEAD:main; sin comodín `Bash(gh pr *)`), persona de Remy (`tools.deny` con las mismas reglas porque opencode solo lee `persona.tools.deny`; `tools.allow` explícito con solo `gh pr view/list/checks/diff/status/create/comment/review/edit/ready/checkout` y git seguro), `hub/src/personas/prompt-composer.ts` para el contexto de task/PR en `github.ask` y `github.resolveConflicts`; test de hub que lee rol y persona y comprueba que están las reglas de freno (no las vende como barrera).
- Web, panel: `web/src/github/` (nuevo: `GithubPanel.tsx`, `PrRow.tsx`, `PrDetailSheet.tsx` con modo lectura para histórico, `MergeConfirmSheet.tsx`, `ReviewSheet.tsx`, `CloseConfirmSheet.tsx`, `ResolveConflictsSheet.tsx`, `AskManagerSheet.tsx`, `useGithub.ts`, `githubModel.ts`, `github.css`), entrada `nav_github` en el sidebar/rutas.
- Web, chips y task: `web/src/github/PrChip.tsx` (clic → navegador; botón `pr_chip_actions_<n>` → `PrDetailSheet` con acciones), `web/src/board/CardDetail.tsx` + `CardSections.tsx` (`task_pr`), `web/src/board/Tiles.tsx`, `web/src/chat/Markdown.tsx` / `chatModel.ts` (URLs de PR → chip; `#N` en chat del manager), `web/src/bridge/types.ts` + implementaciones (`open_url` en capacidad `links`, valida `https://github.com/<owner>/<repo>/pull/<n>`), `web/src/state/board.ts` / `client` (`github.changed`, `github.watch`, campos `pr`).
- Fixtures y tests: `protocol/examples/github-prs.json` (ver datos de prueba), `hub/test/github.test.ts`, `hub/test/github-merge.test.ts`, `hub/test/github-done.test.ts` (incluye merge externo), `hub/test/github-resolve.test.ts` (push elegible/rechazado, worktree, cola de gates, worktree_busy), `hub/test/github-manager-role.test.ts`, `web/src/github/githubModel.test.ts`, `web/src/github/PrChip.test.tsx`, `web/e2e/github.spec.ts`, `web/e2e/visual-github.spec.ts`.
- `docs/features/archivo-de-tarjetas.md` y `docs/features/pipeline.md` se actualizan al implementar el campo `pr_merged` (hoy lo piden como cambio de hub).

## Datos de prueba

- Hub de demo con `gh` falso inyectable (sin red) que responde como el repo `jefjesuswt/potion`:
  - `#41` «Login validates the email»: checks 3/3 `passing`, `mergeable: clean`, task `t-login` en `verified` con PASS ajeno y `gateRun.head` = head de #41, sin `after`.
  - `#42` «Add CSV export»: checks 1 `failing`, `mergeable: blocked`, task `t-export` en `review` (sin PASS), `after: [t-login]`.
  - `#43` «Refactor settings»: checks `pending` (`Checks running`), `mergeable: clean`, task `t-settings` en `ready`; **no** seleccionable para merge.
  - `#44` «Import tasks»: `mergeable: conflicting`, task `t-import` en `in_progress`.
  - `#45` «Draft docs»: draft, `mergeable: blocked`, sin task.
  - `#40` «Login audit log»: checks 2/2 `passing`, `mergeable: clean`, task `t-audit` en `verified` con PASS ajeno y head coincidente, `after: [t-login]` (para probar el orden topológico: va **después** de #41 aunque su número sea **menor**; ordenar solo por número daría #40 primero).
  - `#47` «Docs typo»: checks `none` (`No checks`), `mergeable: clean`, sin task (prueba checks `none` = verde).
  - `#48` «Settings migration»: `mergeable: conflicting`, sin task (para resolver un lote de dos conflictos con #44).
  - `#49` «Mismatch demo»: checks 1/1 `passing`, `mergeable: clean`, task `t-mismatch` en `verified` con PASS pero `gateRun.head` distinto al head del PR (para el aviso de task no verificada).
  - `#50` «Behind demo»: checks `passing`, `mergeable: behind` / `mergeStateStatus: BEHIND`, task `t-behind` en `verified`; no mergeable hasta actualizar rama.
  - `#51` «Unknown demo»: `mergeable: unknown`; el `gh` falso lo mantiene `unknown` hasta el timeout (para el error `mergeability_unknown`), o lo resuelve a `clean` a la segunda consulta para probar el reintento.
- Dependencias del tablero: `t-audit` con `after: [t-login]`, `t-export` con `after: [t-login]`. `t-mismatch` y `t-behind` sin `after`.
- Histórico: `#38` merged (con task done), `#37` merged (sin task), `#36` closed sin fusionar (task en backlog), `#35` closed.
- Persona Remy con rol `github-manager` (allowlist/deny de §6), una sesión de chat con ella y una task cualquiera con PR enlazado.
- Para error: un hub sin `gh` en PATH, uno con `gh` sin sesión (`gh auth status` falla), uno con hub viejo sin mensajes `github.*`, y una PR cuyo head cambia entre abrir la confirmación y pulsar merge.

## Protocolo

- `github.watch { projectDir }` / `github.unwatch { projectDir }` (arriendo ~60 s renovable; el cliente lo usa con el panel abierto, una task abierta o el tablero visible con tasks con PR).
- `github.list { projectDir, scope: "open"|"merged"|"closed", limit? }` → `PullRequest[]` con `{ repo, number, title, url, author, headRef, baseRef, state, isDraft, mergeable: "clean"|"conflicting"|"blocked"|"behind"|"unknown", mergeStateStatus, checks: "passing"|"failing"|"pending"|"none", checksSummary, reviewDecision?, task?: { id, title, verdict? }, resolutionGateRun?, updatedAt, mergedAt?, closedAt? }`.
- `github.merge { projectDir, items: [{ repo, number, headOid }] }` → `{ merged: number[], failed: [{ number, code, message }], skipped: number[] }`; eventos `github.mergeProgress { projectDir, number, state: "merging"|"merged"|"failed"|"skipped", message? }` y `github.changed`.
- `github.review { projectDir, repo, number, event: "comment"|"approve"|"request_changes", body? }`; `github.close { projectDir, repo, number, comment? }`.
- `github.resolveConflicts { projectDir, prs: [{ repo, number }], note? }` → `{ sessionId }` de la sesión del GitHub manager (sin task; abre/actualiza ramas con merge).
- `github.ask { projectDir, text, taskId?, pr?: { repo, number } }` → `{ sessionId }` de una sesión normal del GitHub manager con el contexto inyectado en el prompt.
- `github.linkPr { taskId, repo, number }` / `github.unlinkPr`; herramienta `card_link_pr` para agentes. No hay mensaje de cliente para declarar un push: el hub detecta el cambio de head (sondeo propio ~5 s mientras la sesión de `github.resolveConflicts` está viva, y el `previousHead` registrado vale aunque la sesión se cierre antes de detectarlo) y valida el grafo de commits (`previousHead..newHead`: solo merges de dos padres con el segundo en la base; en rutas no conflictivas el árbol debe coincidir con `git merge-tree --write-tree`, solo las conflictivas pueden diferir) antes de encolar `resolutionGateRun` (cola secuencial, uno a la vez).
- `github.changed { projectDir, reason }` invalida la lista y el estado de las tasks; `github.resolved { projectDir, repo, number, head, gateRun? }`.
- Errores estables: `gh_unavailable`, `gh_auth_required`, `not_mergeable`, `checks_failed`, `head_changed`, `behind`, `mergeability_unknown`, `pr_not_found`, `forbidden`, `pr_already_linked`, `worktree_busy`, `gh_failed`.
- Actor: `github.merge`, `github.close` y las acciones de cambio desde las hojas solo aceptan `human`; cualquier sesión/agente recibe `forbidden`. `github.review` desde la UI es humano; el GitHub manager revisa en GitHub desde su propia sesión cuando el usuario se lo pide.

## Estados esperados

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Panel vacío | Abrir `nav_github` «GitHub» en un proyecto sin PRs abiertas | Cabecera «GitHub» y pestañas `github_tab_open` (elegida), `github_tab_merged`, `github_tab_closed`; `github_empty` «No open pull requests.» con pista «Open PRs in this project will show up here.»; sin filas; `github_refresh` «Refresh» |
| 2 | Lista de PRs abiertas | Abrir el panel con los datos de prueba | Filas `github_pr_40`…`github_pr_51`: número y título, `#N · head → base`, autor y hora; `github_checks_<n>` con pill verde/rojo/ámbar/neutro y resumen («3/3 checks», «1 failing», «Checks running», «No checks»); `github_mergeable_<n>` «Mergeable»/«Conflicts»/«Behind main»/«Merge blocked»/«Checking mergeability…»; `github_task_<n>` con chip de task enlazada y veredicto (`PASS`, `FAIL`, `BLOCKED` o «No verdict»), o «No task»; `pr_chip_<n>` |
| 3 | Checks en curso o fallidos | PR #43 con checks `pending` y #42 con uno fallido | En #43 `github_checks_43` ámbar «Checks running» y `github_merge_disabled_43` «Checks haven't finished»; su casilla `github_select_43` está deshabilitada (`aria-disabled="true"`) y su `github_merge_43` no se puede pulsar. En #42 pill rojo «1 failing», `github_mergeable_42` «Merge blocked», detalle con el nombre del check al abrir la fila; casilla deshabilitada. Ninguna de las dos entra en merge ni en selección |
| 4 | Conflicto | PR #44 y #48 con conflictos | Cada fila con `github_conflict_<n>` «Conflicts with main» (y `github_mergeable_<n>` «Conflicts»), botón `github_resolve_<n>` «Resolve conflicts…»; se pueden marcar (`github_select_<n>`) para resolver el lote, no para merge |
| 5 | Selección múltiple | Marcar #40 y #41 en `github_select_<n>` (círculo propio, `role="checkbox"`) | Cada una con contorno de elegida; barra `github_selection_bar` «2 selected» con `github_merge_selected` habilitado «Merge 2 PRs» y `github_resolve_selected` deshabilitado («Resolve conflicts»); si además se marca #44, `github_merge_selected` se deshabilita y aparece `github_mixed_selection` «Resolve conflicts first», mientras `github_resolve_selected` se habilita «Resolve conflicts (1)»; #43 no se puede marcar |
| 6 | Confirmación de merge (una) | En #41, `github_merge_41` «Merge PR» | Hoja `github_merge_confirm` con `#41`, «Mergeable», checks «3/3 passing», head SHA corto, task `t-login` y su veredicto PASS; aviso «Merging will mark this verified task as done.»; botones `github_merge_confirm_cancel` y `github_merge_confirm_go` «Merge PR» |
| 7 | Confirmación de merge en lote y orden | Seleccionar #40 y #41 (ambas mergeables) y pulsar `github_merge_selected` «Merge 2 PRs» | Hoja `github_merge_confirm` con las dos en orden: **1) #41**, **2) #40** (t-audit tiene `after: [t-login]`, aunque #40 tenga número **menor**; ordenar por número daría #40 primero y fallaría); cada fila numerada con head SHA y task; `github_merge_confirm_go` «Merge 2 PRs» |
| 8 | Task no verificada en la confirmación | Fusionar #49 (`t-mismatch`, `gateRun.head` distinto) | Hoja `github_merge_confirm` con aviso ámbar `task_unverified_warning` «The task has no PASS on this commit» (`task_unverified_warning` con «This task isn't verified for this commit» cuando no está `verified`), casilla `github_unverified_confirm` «Merge anyway» obligatoria para habilitar `github_merge_confirm_go`; si se fusiona, la task no pasa a done y queda `task_pr_merged_unverified` |
| 9 | Fusionando (en curso) | Confirmar el lote #41 + #40 | `github_merging` con el número en curso «Merging #41…», lista `github_merge_progress_row_<n>` con estado (merged/failed/skipped); botones, casillas y acciones deshabilitados; el segundo merge (#40) arranca al terminar el primero y la lista se refresca entre ambos |
| 10 | Resultado parcial / fallo | En el lote, la segunda PR pasa a conflicto, cambia su head o queda `BEHIND`/`UNKNOWN` entre la confirmación y el merge | Termina con `github_merge_result`: «Merged 1 · Failed 1 · Skipped 0»; la fallida con su motivo: `head_changed` «The PR changed while you were confirming», `not_mergeable` «The PR can't be merged now: conflicts with main», `behind` «The branch is behind main; ask the GitHub manager to update it», `mergeability_unknown` «GitHub is still computing mergeability; try again in a moment.»; las posteriores `skipped` no se tocan; la fusionada sale de Open |
| 11 | Error de gh | Hub sin `gh` en PATH o `gh auth status` falla | `github_error` con el motivo: `github_gh_missing` «GitHub CLI (gh) isn't installed on the hub machine.» o `github_auth_required` «Sign in with gh auth login on the hub machine.» (nunca token ni stderr crudo); botón `github_retry` «Retry»; el resto de Potion sigue usable |
| 12 | Histórico | Pestaña `github_tab_merged` y `github_tab_closed` | Filas `github_history_row_<n>` con título, `#N`, fecha y autor, chip de task o «No task»; en Merged la pill `github_merged_<n>` «Merged» (púrpura) y en Closed `github_closed_<n>` «Closed» (gris); vacío: `github_history_empty` «No merged pull requests.» / «No closed pull requests.»; al tocar una fila se abre `github_pr_detail` en modo lectura |
| 13 | Detalle de PR abierta y detalle de histórico | Tocar `github_pr_<n>` (abierta) y `github_history_row_<n>` (histórico) | Abierta: hoja `github_pr_detail` con resumen, lista de checks `github_check_<nombre>` (estado y enlace), reviews, task enlazada y acciones `github_review_btn` «Review…», `github_merge_btn` «Merge…» (deshabilitado si no mergeable), `github_close_btn` «Close…», `pr_ask_btn` «Ask GitHub manager», `github_open_external` «Open on GitHub». Histórico: misma hoja **sin** Review/Merge/Close, solo resumen, checks/reviews y `github_open_external` |
| 14 | Review dentro de Potion | `github_review_btn` en una PR abierta | Hoja `github_review_sheet` con `github_review_event_comment` / `github_review_event_approve` / `github_review_event_request_changes` (solo una elegida), `github_review_body` opcional, `github_review_submit` «Submit review»; al enviar se actualiza la PR sin salir de Potion; si GitHub lo rechaza, `github_review_error` con el motivo y la hoja sigue abierta con el texto |
| 15 | Close dentro de Potion | `github_close_btn` en una PR abierta | Hoja `github_close_confirm` con aviso «This closes the pull request without merging it.», `github_close_comment` opcional, `github_close_confirm_go` «Close PR»; al cerrar sale de Open y aparece en Closed; la task no cambia y enseña `task_pr_closed` «PR closed without merging»; chip de la task gris |
| 16 | Clic en chip de PR | Pulsar `pr_chip_<n>` en el panel, una task o el chat | Abre la URL `https://github.com/<repo>/pull/<n>` en el navegador del sistema (puente `open_url` en Tauri/Android; nueva pestaña en navegador dev), nunca dentro de la WebView de Potion; también con Enter si el chip tiene foco; `open_url` acepta URLs de PR válidas de cualquier repo mostradas como chip |
| 17 | Chip en el chat: 3 colores y acciones | Mensaje de agente con URLs de PR abierta, cerrada y fusionada (de este u otro repo, y un enlace markdown) | `pr_chip_<n>` en lugar del enlace pelado: abierta verde, cerrada gris, fusionada púrpura; etiqueta accesible «PR #N · Open»/«· Closed»/«· Merged» (+ repo si es de otro); dentro de bloque de código cercado no se convierte; `#N` suelto en el chat del GitHub manager se resuelve si es del repo del proyecto; estado desconocido queda neutro `pr_chip_loading`; cada chip lleva `pr_chip_actions_<n>` |
| 18 | Task sin PR | Abrir el detalle de una task sin PR y su tile | Sin sección `task_pr` ni chip de PR; todo lo demás igual |
| 19 | Task con PR abierto | Abrir la task `t-login` con PR #41 mergeable y `t-import` con #44 en conflicto | Sección `task_pr` con `pr_chip_41` verde y `task_pr_status` «Open · Mergeable»; en `t-import` aviso «Open · Conflicts»; botones `pr_review_btn`, `pr_merge_btn`, `pr_close_btn`, `pr_ask_btn`; en el tile del tablero, `pr_chip_<n>` compacto con el mismo color y estado; el chip abre GitHub |
| 20 | Task con PR fusionado verificado | Fusionar #41 con task `t-login` `verified` y head coincidente | La task pasa sola a `done` con comentario «PR #41 merged»; chip púrpura `pr_chip_41` y `task_pr_status` «Merged»; `pr_merged: true` en la task (el archivado y el tablero lo usan); la dependencia `after` que esperaba a `t-login` se cumple |
| 21 | Task con PR fusionado sin verificar | Fusionar #49 (`t-mismatch`, confirmando «Merge anyway») | La task no cambia de estado; `task_pr_merged_unverified` «PR merged, but the task isn't verified for this commit»; chip púrpura; el humano puede seguir con la task |
| 22 | Task con PR cerrado | Cerrar #44 sin fusionar | Chip gris `pr_chip_44`, `task_pr_status` «Closed», nota `task_pr_closed` «PR closed without merging»; la task sigue en su estado; sin acciones de merge sobre una PR cerrada (`pr_merge_btn` no aparece; `pr_ask_btn` sí) |
| 23 | Resolve conflicts (sin task) | En #44 pulsar `github_resolve_44` (o seleccionar #44 y #48 y pulsar `github_resolve_selected` «Resolve conflicts (2)») | Hoja `github_resolve_sheet` con la lista de PRs, `github_resolve_note` opcional y `github_resolve_go` «Ask GitHub manager to resolve»; **no** pide persona worker ni crea task; al confirmar se abre el chat de la sesión del GitHub manager del proyecto con el contexto de las PRs (incluida la ruta del worktree de cada rama: la de la task si no tiene sesión viva, o una temporal si no existe) y se navega a él; `github_resolve_started` «Opening GitHub manager…»; la fila de la PR muestra `github_resolving_<n>` «GitHub manager is resolving conflicts…» con enlace a ese chat. Si la sesión viva de la task usa el worktree, el hub rechaza con `worktree_busy`: `github_resolve_error` «The task's worker session is still using the branch; stop it and try again.» y no abre sesión |
| 24 | GitHub manager resuelve y gates del head | La sesión del manager resuelve conflictos/actualiza ramas y hace push a la rama de cada PR (merge de la base, solo commits merge; en rutas no conflictivas el árbol coincide con `git merge-tree` y solo las conflictivas pueden diferir) | No se crea task ni veredicto; el hub valida el push (§5) y encola el harness del proyecto sobre el head exacto empujado en un worktree temporal, **uno a la vez** (16 GB): mientras espera o corre la PR muestra `github_resolving_<n>` «Running gates on the resolved head…» y no se puede fusionar; si verde guarda `resolutionGateRun` y la PR queda mergeable (al fusionar, la task original `verified` pasa a `done` con ese head probado); si rojo se ve `github_resolution_failed_<n>` «Conflict resolution failed gates» con enlace a la salida y no se puede fusionar hasta corregir; si un conflicto pide decidir comportamiento, el manager para y lo dice en el chat, la PR sigue en Conflicts |
| 25 | Ask GitHub manager desde PR, task o panel | `pr_ask_btn` en el detalle de la task, en la hoja de PR o en el panel | Hoja `github_ask_sheet` con `github_ask_field` y `github_ask_send` «Send»; al enviar se abre el chat de la persona GitHub manager del proyecto (`startedBy: you`) con el contexto de la task/PR inyectado; el mensaje visible es el escrito; la sesión no cambia `ownerSessionId` ni el estado de la task |
| 26 | GitHub manager en chat | Abrir un chat con la persona de rol `github-manager` y pedir «merge #41» o «cierra #45» | El manager responde con la propuesta/estado (checks, head, task) y no fusiona ni cierra; enseña el chip/acción al panel o task. El rol y `persona.tools.deny` de Remy llevan reglas de freno (`gh pr merge/close/reopen`, `gh api`, `gh alias/extension`, push force/main sin comodín `Bash(gh pr *)` en allow; test de hub), pero el doc y el test dicen que es un freno, no barrera: se puede saltar con `bash -c`, `env`, `git push -f`, refspec a main o `gh auth token` + `curl`. La garantía del flujo soportado: si intenta `github.merge`/`github.close` por el hub responde `forbidden` y solo el clic humano en `github_merge_confirm_go` / `github_close_confirm_go` ejecuta; para barrera dura, protección de rama en `main` + credencial separada sin escritura en `main` |
| 27 | Cerrar una PR desde la task | `pr_close_btn` en `task_pr` | Misma hoja `github_close_confirm` que el panel; al confirmar el chip queda gris y la task enseña `task_pr_closed`; nada de acciones de merge en una PR cerrada |
| 28 | Hub viejo | Conectar la web a un hub anterior sin mensajes `github.*` | El panel muestra `github_outdated` «This hub doesn't support GitHub yet.» con enlace `github_update_hub` «Update the hub»; las tasks y el chat sin chips de PR siguen funcionando; el botón `nav_github` no rompe la navegación |
| 29 | Nodo sin gh | Proyecto en un nodo sin `gh` o sin sesión | Mismo error `github_gh_missing` / `github_auth_required` que en el hub local, con el texto claro; no se intenta caer al `gh` del principal |
| 30 | Unlink / link manual de PR | Task con rama que no sigue `potion/<8>`; PR enlazada a mano o desenlazada | `github.linkPr` (o `card_link_pr` del manager) la enlaza y aparece `task_pr`; si la task ya tenía PR distinto responde `pr_already_linked` «This task already has a pull request.»; `github.unlinkPr` quita la sección y el chip sin tocar la PR en GitHub |
| 31 | Review, merge y close desde el chat | En el chat, pulsar `pr_chip_actions_<n>` de un chip de PR abierta | Se abre `github_pr_detail` dentro de Potion con `github_review_btn`, `github_merge_btn` y `github_close_btn` (mismas hojas que panel/task); Review… envía `github.review`; Merge… abre `github_merge_confirm` y al confirmar fusiona (y mueve la task si toca); Close… abre `github_close_confirm`; sobre un chip de PR cerrada/fusionada la hoja es de solo lectura con `github_open_external` |
| 32 | UNKNOWN y BEHIND en el lote | Confirmar un lote y que la siguiente PR devuelva `unknown` o `behind`; o abrir una PR `#51` unknown y `#50` behind | Con `unknown` la fila muestra `github_mergeable_51` «Checking mergeability…» con spinner y `github_merge_51` deshabilitado; el hub reintenta ~8 s y si sigue unknown falla con `mergeability_unknown` (texto en el estado 10). Con `behind`, `#50` muestra `github_mergeable_50` «Behind main» y no se puede marcar para merge; en el lote la PR `behind` falla con `behind` y las posteriores quedan `skipped` |
| 33 | Checks `none` | PR #47 sin checks configurados y `mergeable: clean` | `github_checks_47` neutro «No checks»; `github_mergeable_47` «Mergeable»; se puede marcar y fusionar; en la confirmación dice «No checks» y deja confirmar |
| 34 | Merge hecho fuera de Potion | Fusionar #41 desde GitHub (fuera de Potion) con head probado; y fusionar fuera una PR con push no probado (#49 o tras rechazo) | Ambas quedan con chip púrpura; con head probado + task `verified` + PASS ajeno la task pasa a `done` con comentario «PR #41 merged on GitHub» (misma regla que dentro de Potion); sin head probado la task no se mueve y queda `task_pr_merged_unverified` «PR merged outside Potion, but the task isn't verified for this commit» |
| 35 | Push de resolución aceptado / rechazado | Aceptado: sesión de resolución abierta, `main` cambia `a.ts` no conflictivo, la rama `b.ts`, hay conflicto en `c.ts` y un archivo que ambos cambian en trozos distintos se fusiona limpio; el push consta de solo merges con el segundo padre en la base y las rutas no conflictivas coinciden con `git merge-tree`. Rechazado: commits normales (no solo merges), force push, merge con padre fuera de la base o cambio en ruta no conflictiva distinto del árbol de `merge-tree` | Aceptado: el hub encola el harness sobre ese head y la PR pasa a «Running gates on the resolved head…» (estado 24). Rechazado: el hub no corre el harness ni da el head por probado; la PR muestra `github_resolution_rejected_<n>` «The latest push isn't a conflict resolution merge» con enlace al chat; la task enlazada queda con `task_pr_head_unverified` si estaba `verified`; al fusionar (en Potion o fuera) no pasa a `done` y queda `task_pr_merged_unverified` |
| 36 | Errores de acciones | Forzar `checks_failed`, `pr_not_found`, `forbidden` (agente por hub) o `gh_failed` en merge/review/close | Se muestran los textos: `checks_failed` «Required checks haven't passed», `pr_not_found` «That pull request no longer exists», `forbidden` «Only you can merge or close a pull request», `gh_failed` «GitHub returned an error: {message}»; la lista se refresca y la hoja sigue abierta donde aplica |

## Textos

| en |
|---|
| GitHub |
| Open · Merged · Closed |
| No open pull requests. |
| Open PRs in this project will show up here. |
| No merged pull requests. · No closed pull requests. |
| Refresh |
| Retry |
| Mergeable · Conflicts · Behind main · Checking mergeability… · Merge blocked · Merged · Closed |
| Conflicts with main |
| Checks running · Checks failing · Checks haven't finished · No checks · {passed}/{total} checks · {passed}/{total} passing · {n} failing |
| No task · No verdict |
| Merge PR · Merge N PRs |
| Review… · Merge… · Close… |
| Open on GitHub |
| Resolve conflicts… · Resolve conflicts ({n}) |
| Resolve conflicts first |
| {n} selected |
| Merge N PRs |
| Merge PR · Cancel |
| This task isn't verified for this commit · The task has no PASS on this commit |
| Merging will mark this verified task as done. |
| Merge anyway |
| This closes the pull request without merging it. |
| Merging #{n}… |
| Merged {merged} · Failed {failed} · Skipped {skipped} |
| The PR changed while you were confirming |
| The PR can't be merged now: conflicts with main |
| The branch is behind main; ask the GitHub manager to update it |
| GitHub is still computing mergeability; try again in a moment. |
| Submit review |
| Comment · Approve · Request changes |
| Close PR |
| PR closed without merging |
| PR merged, but the task isn't verified for this commit |
| Ask GitHub manager |
| Ask GitHub manager to resolve |
| Opening GitHub manager… |
| GitHub manager is resolving conflicts… |
| Conflict resolution failed gates |
| Send |
| Open · Mergeable |
| Open · Conflicts |
| Open · Behind main |
| Open · Checks running |
| Open · Checks failing |
| Open · Merge blocked |
| GitHub CLI (gh) isn't installed on the hub machine. |
| Sign in with gh auth login on the hub machine. |
| This hub doesn't support GitHub yet. |
| This task already has a pull request. |
| PR #{n} · Open |
| PR #{n} · Closed |
| PR #{n} · Merged |
| Resolve conflicts |
| Draft · Behind main · Checking mergeability… · Checks failing · Checks haven't finished |
| Update the hub |
| PR #{n} merged |
| PR #{n} merged on GitHub |
| PR merged outside Potion, but the task isn't verified for this commit |
| Required checks haven't passed |
| That pull request no longer exists |
| Only you can merge or close a pull request |
| GitHub returned an error: {message} |
| Running gates on the resolved head… |
| The latest push isn't a conflict resolution merge |
| The task's worker session is still using the branch; stop it and try again. |

## Seguridad

- Ningún token/header de `gh` viaja al cliente; el hub solo devuelve DTOs y errores traducidos. Los comandos `gh` corren en la máquina del proyecto sin `--web` ni shell interactiva.
- Merge y close exigen actor humano en el hub; el rol del agente no tiene esas acciones y las herramientas MCP no las exponen. El deny de shell en `roles/github-manager.yaml` (`denyTools`) y en `persona.tools.deny` de Remy (opencode solo lee el de la persona) con `Bash(gh pr merge/close/reopen *)`, `Bash(gh api *)`, `Bash(gh alias/extension/repo *)` y push a `main`/`master`/`HEAD:main`/force (sin comodín `Bash(gh pr *)` en allow) es un **freno**, no una barrera: se salta con `git push -f`, refspecs a main, `bash -c`, `env` o `gh auth token` + `curl`; un test comprueba que está configurado y el doc no promete que bloquee. La garantía del flujo soportado es el actor humano en el hub; para barrera dura, protección de rama en `main` + credencial separada sin escritura en `main`. La confirmación muestra el head SHA y el hub lo revalida antes de ejecutar (`head_changed` si cambió). El push de resolución se valida por grafo de commits y sesión tracked, y el harness corre en cola secuencial; merge externo aplica la misma regla de head probado.
- `open_url` del puente solo acepta URLs `https://github.com/<owner>/<repo>/pull/<n>` sintácticamente válidas, incluidas las de otros repos que el chat haya convertido en chip; no abre URLs arbitrarias.
- Los chips del chat solo convierten URLs de PR de GitHub a un enlace que abre el navegador; no cargan contenido remoto dentro de Potion.

## Evidencia

Capturas/video en `.potion/runs/<task>/` (y filas e2e Playwright) de: panel vacío, abierto con checks/conflicto/behind/unknown, selección múltiple (merge y conflictos), confirmación con orden por `after` y aviso de task no verificada, fusionando/resultado parcial, error de gh, histórico, review/close, chip en chat con los tres colores y acciones de chat, task sin/con PR, merged verificado/no verificado, closed, resolución de conflictos por el manager con gates del head, ask al GitHub manager, checks `none`. Los tests de hub usan un `gh` falso inyectable y un `open_url` falso en e2e (sin red).

## Fuera de alcance

- Reabrir una PR cerrada desde Potion; editar título, cuerpo, rama o revisar el diff completo dentro de Potion (se abre en GitHub).
- Auto-merge, merge queues de GitHub, squash/rebase, borrar ramas o cerrar worktrees al fusionar.
- Task nueva, worktree y revisión para conflictos: USER.md dice que un merge o un conflicto no necesita task ni revisión; lo lleva Remy (GitHub manager). Si el usuario cambia USER.md, se actualiza §5/§3 y este mapa.
- Varias cuentas/organizaciones o monorepos con varios repos por proyecto.
- Webhooks de GitHub (sondeo al abrir/accionar y con `github.watch`, como máximo ~30 s).
- Notificaciones push de cambios de PR.
- Paridad Android/GPUI (congelados, 0054): esta feature solo vive en la web.
- Renombrar `card` a `task` en código/protocolo/docs (va en su propia tarjeta).
