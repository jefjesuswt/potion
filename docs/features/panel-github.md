# Feature: panel de GitHub

> Decisión: `docs/decisions/0055-panel-github.md` (propuesta). Contrato de la UI única web (0054); no hay versión Android/GPUI que mantener. Lo usan los verificadores (skill `verify-feature`). Textos de UI solo en inglés.

## Propósito

Ver y operar las PRs de GitHub del proyecto dentro de Potion: listar las abiertas con checks, conflictos y task enlazada; fusionar una o varias con confirmación humana; ver el histórico de fusionadas y cerradas; abrir/cerrar/revisar PRs; lanzar una task de agente para resolver conflictos; y enseñar el estado del PR en las tasks y como chips en el chat. El rol GitHub manager (hoy Remy) atiende chat y tasks, propone merges/close y solo el usuario los confirma. Ningún token de GitHub llega al cliente.

## Archivos

- Hub, GitHub: `hub/src/github/` (nuevo: `github-service.ts` con `gh` inyectable, `pr-model.ts` de normalización, `pr-link.ts`, `merge-batch.ts` con orden y revalidación, `gh-errors.ts`), `hub/src/protocol/github.ts` (mensajes y DTO `PullRequest`, `PrLink`, `PrStatus`), `hub/src/protocol/client-messages.ts`, `client-responses.ts`, `hub-messages.ts` (`github.changed`, `github.mergeProgress`).
- Hub, tasks: `hub/src/board/board-service.ts` (`pr`/`prStatus`, vínculo por rama `potion/<8>`, `done` automático al fusionar solo con `verified` + head coincidente, `task_pr_*`), `hub/src/board/card-rules.ts`, `hub/src/coordinator/tools/board-tools.ts` (`card_link_pr`), `hub/src/coordinator/tools/github-tools.ts` si el manager tiene alguna herramienta de lectura (nunca merge/close).
- Hub, rol: `roles/github-manager.yaml` (contrato, `hubTools`, `denyTools`), `hub/src/roles/` si hace falta un rol nuevo en el registro; `hub/src/personas/prompt-composer.ts` para el contexto de task/PR en `github.ask`.
- Web, panel: `web/src/github/` (nuevo: `GithubPanel.tsx`, `PrRow.tsx`, `PrDetailSheet.tsx`, `MergeConfirmSheet.tsx`, `ReviewSheet.tsx`, `CloseConfirmSheet.tsx`, `ResolveConflictsSheet.tsx`, `AskManagerSheet.tsx`, `useGithub.ts`, `githubModel.ts`, `github.css`), entrada `nav_github` en el sidebar/rutas.
- Web, chips y task: `web/src/kit/PrChip.tsx` (o `web/src/github/PrChip.tsx`), `web/src/board/CardDetail.tsx` + `CardSections.tsx` (`task_pr`), `web/src/board/Tiles.tsx`, `web/src/chat/Markdown.tsx` / `chatModel.ts` (URLs de PR → chip), `web/src/bridge/types.ts` + implementaciones (`open_url` en capacidad `links`, solo https de github.com), `web/src/state/board.ts` / `client` (`github.changed`, campos `pr`).
- Fixtures y tests: `protocol/examples/github-prs.json` (open con checks passing/failing/pending, conflicto, draft, bloqueada, task enlazada con y sin PASS, merged y closed del histórico), `hub/test/github.test.ts`, `hub/test/github-merge.test.ts`, `hub/test/github-resolve-task.test.ts`, `hub/test/github-manager-role.test.ts`, `web/src/github/githubModel.test.ts`, `web/src/github/PrChip.test.tsx`, `web/e2e/github.spec.ts`, `web/e2e/visual-github.spec.ts`.
- `docs/features/archivo-de-tarjetas.md` y `docs/features/pipeline.md` se actualizan al implementar el campo `pr_merged` (hoy lo piden como cambio de hub).

## Datos de prueba

- Hub de demo con `gh` falso inyectable (sin red) que responde como el repo `jefjesuswt/potion`: PRs abiertas #41 («Login validates the email», checks 3/3 passing, mergeable, task `t-login` en `verified` con PASS ajeno y head coincidente), #42 («Add CSV export», checks 1 failing, merge blocked, task en review), #43 («Refactor settings», checks running, mergeable), #44 («Import tasks», conflictos con `main`, task `t-import` en in_progress), #45 («Draft docs», draft, merge blocked, sin task), y una PR con conflictos y sin task.
- Task `t-login` (`verified`, PASS, `gateRun.head` = head de #41); task `t-review` en `review` enlazada a #42; task `t-import` enlazada a #44; task `t-mismatch` `verified` pero con head distinto al de su PR.
- Histórico: #38 merged (con task done), #37 merged (sin task), #36 closed sin fusionar (task en backlog), #35 closed.
- Persona Remy con rol `github-manager`; una persona worker (Kai) para la task de conflictos.
- Para error: un hub sin `gh` en PATH, uno con `gh` sin sesión (`gh auth status` falla), uno con hub viejo sin mensajes `github.*`, y una PR cuyo head cambia entre abrir la confirmación y pulsar merge.

## Protocolo

- `github.list { projectDir, scope: "open"|"merged"|"closed", limit? }` → `PullRequest[]` con `{ repo, number, title, url, author, headRef, baseRef, state, isDraft, mergeable: "clean"|"conflicting"|"blocked"|"unknown", checks: "passing"|"failing"|"pending"|"none", checksSummary, reviewDecision?, task?: { id, title, verdict? }, updatedAt, mergedAt?, closedAt? }`.
- `github.merge { projectDir, items: [{ repo, number, headOid }] }` → `{ merged: number[], failed: [{ number, code, message }], skipped: number[] }`; eventos `github.mergeProgress { projectDir, number, state: "merging"|"merged"|"failed"|"skipped", message? }` y `github.changed`.
- `github.review { repo, number, event: "comment"|"approve"|"request_changes", body? }`; `github.close { repo, number, comment? }`.
- `github.resolveConflicts { projectDir, prs: [{ repo, number }], personaId }` → task creada (`status: ready` si hay persona, `backlog` si no; `feature: panel-github`; `prs`).
- `github.ask { projectDir, text, taskId?, pr?: { repo, number } }` → `{ sessionId }` de una sesión normal del GitHub manager con el contexto inyectado en el prompt.
- `github.linkPr { taskId, repo, number }` / `github.unlinkPr`; herramienta `card_link_pr` para agentes.
- `github.changed { projectDir, reason }` invalida la lista y el estado de las tasks.
- Errores estables: `gh_unavailable`, `gh_auth_required`, `not_mergeable`, `checks_failed`, `head_changed`, `pr_not_found`, `forbidden`, `pr_already_linked`, `gh_failed`.
- Actor: `github.merge` y `github.close` solo aceptan `human`; cualquier sesión/agente recibe `forbidden`. `github.review` desde la UI es humano; el GitHub manager revisa en GitHub desde su propia sesión cuando el usuario se lo pide.

## Estados esperados

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Panel vacío | Abrir `nav_github` «GitHub» en un proyecto sin PRs abiertas | Cabecera «GitHub» y pestañas `github_tab_open` (elegida), `github_tab_merged`, `github_tab_closed`; `github_empty` «No open pull requests.» con pista; sin filas; `github_refresh` «Refresh» |
| 2 | Lista de PRs abiertas | Abrir el panel con los datos de prueba | Filas `github_pr_41`…`github_pr_45`: número y título, `#N · head → base`, autor y hora; `github_checks_<n>` con pill verde/rojo/ámbar/neutro y resumen («3/3 checks», «1 failing», «Checks running», «No checks»); `github_mergeable_<n>` «Mergeable»/«Conflicts»/«Merge blocked»; `github_task_<n>` con chip de task enlazada y veredicto (`PASS`, `FAIL`, `BLOCKED` o «No verdict»), o «No task»; `pr_chip_<n>` |
| 3 | Checks en curso o fallidos | PR #43 con checks `pending` y #42 con uno fallido | En #43 `github_checks_43` ámbar «Checks running» y la casilla/merge deshabilitados con `github_merge_disabled_43` «Checks haven't finished»; en #42 pill rojo «1 failing», `github_mergeable_42` «Merge blocked» y detalle con el nombre del check al abrir la fila; no se puede seleccionar para merge |
| 4 | Conflicto | PR #44 con conflictos y una PR de conflicto sin task | Fila con `github_conflict_44` «Conflicts with main» (y `github_mergeable_44` «Conflicts»), botón `github_resolve_44` «Resolve conflicts…»; no entra en merge; se puede seleccionar con otras en conflicto para resolver el lote |
| 5 | Selección múltiple | Marcar #41, #43 y #44 en `github_select_<n>` (círculo propio, `role="checkbox"`) | Cada una con contorno de elegida; barra `github_selection_bar` «3 selected» con `github_merge_selected` deshabilitado («Merge 3 PRs» no aplica porque #44 tiene conflictos) y `github_resolve_selected` «Resolve conflicts (1)»; al desmarcar #44 queda «Merge 2 PRs» habilitado |
| 6 | Confirmación de merge (una) | En #41, `github_merge_41` «Merge PR» | Hoja `github_merge_confirm` con `#41`, «Mergeable», checks «3/3 passing», head SHA corto, task `t-login` y su veredicto PASS; aviso de que al fusionar la task `verified` pasará a done; botones `github_merge_confirm_cancel` y `github_merge_confirm_go` «Merge PR» |
| 7 | Confirmación de merge en lote y orden | Seleccionar #41, #43 y #45 no aplica (draft); con #41 y #43 (ambas mergeables) pulsar «Merge 2 PRs» | Hoja `github_merge_confirm` con las dos en orden: primero la de task sin dependencias y luego la dependiente (si las tasks tienen `after`); empate por número de PR ascendente; se ve el orden numerado con head SHA de cada una; `github_merge_confirm_go` «Merge 2 PRs» |
| 8 | Task no verificada en la confirmación | PR de `t-review` (en review, sin PASS) o `t-mismatch` (head distinto) | Hoja `github_merge_confirm` con aviso ámbar `task_unverified_warning` «This task isn't verified for this commit» (o «The task has no PASS on this commit»), casilla `github_unverified_confirm` «Merge anyway» obligatoria para habilitar `github_merge_confirm_go`; si se fusiona, la task no pasa a done y queda `task_pr_merged_unverified` |
| 9 | Fusionando (en curso) | Confirmar un lote de 2 o más | `github_merging` con el número en curso «Merging #41…», lista `github_merge_progress_row_<n>` con estado (merged/failed/skipped); botones, casillas y acciones deshabilitados; el primer merge no recarga la página y el segundo arranca al terminar el primero |
| 10 | Resultado parcial / fallo | En el lote, el segundo PR pasa a conflicto o cambia su head entre la confirmación y el merge | Termina con `github_merge_result`: «Merged 1 · Failed 1 · Skipped 0»; la fallida con su motivo (`head_changed`: «The PR changed while you were confirming»; `not_mergeable`: «The PR can't be merged now: conflicts with main»); las posteriores `skipped` no se tocan; la lista se refresca y la fusionada sale de Open |
| 11 | Error de gh | Hub sin `gh` en PATH o `gh auth status` falla | `github_error` con el motivo: `github_gh_missing` «GitHub CLI (gh) isn't installed on the hub machine.» o `github_auth_required` «Sign in with gh auth login on the hub machine.» (nunca token ni stderr crudo); botón `github_retry` «Retry»; el resto de Potion sigue usable |
| 12 | Histórico | Pestaña `github_tab_merged` y `github_tab_closed` | Filas `github_history_row_<n>` con título, `#N`, fecha y autor, chip de task o «No task»; en Merged la pill `github_merged_<n>` «Merged» (púrpura) y en Closed `github_closed_<n>` «Closed» (gris); vacío: `github_history_empty` «No merged pull requests.» / «No closed pull requests.» |
| 13 | Abrir una PR y review | Tocar `github_pr_<n>` o `github_history_row_<n>` | Hoja `github_pr_detail` con resumen, lista de checks `github_check_<nombre>` (estado y enlace), reviews, task enlazada y acciones `github_review_btn` «Review…», `github_merge_btn` «Merge…» (deshabilitado si no mergeable), `github_close_btn` «Close…» |
| 14 | Review dentro de Potion | `github_review_btn` en una PR abierta | Hoja `github_review_sheet` con `github_review_event_comment` / `_approve` / `_request_changes` (solo una elegida), `github_review_body` opcional, `github_review_submit` «Submit review»; al enviar se actualiza la PR (y su review) sin salir de Potion; si GitHub lo rechaza, `github_review_error` con el motivo y la hoja sigue abierta con el texto |
| 15 | Close dentro de Potion | `github_close_btn` en una PR abierta | Hoja `github_close_confirm` con aviso, `github_close_comment` opcional, `github_close_confirm_go` «Close PR»; al cerrar sale de Open y aparece en Closed; la task no cambia y enseña `task_pr_closed` «PR closed without merging»; chip de la task gris |
| 16 | Clic en chip de PR | Pulsar `pr_chip_<n>` en el panel, una task o el chat | Abre la URL `https://github.com/<repo>/pull/<n>` en el navegador del sistema (puente `open_url` en Tauri/Android; nueva pestaña en navegador dev), nunca dentro de la WebView de Potion; también con Enter si el chip tiene foco |
| 17 | Chip en el chat: 3 colores | Mensaje de agente con URLs de PR abierta, cerrada y fusionada (y un enlace markdown a una PR) | `pr_chip_<n>` en lugar del enlace pelado: abierta verde, cerrada gris, fusionada púrpura; etiqueta accesible «PR #N · Open»/«· Closed»/«· Merged»; dentro de bloque de código cercado no se convierte; `#N` suelto en el chat del GitHub manager se resuelve si es del repo del proyecto; estado desconocido queda neutro `pr_chip_loading` |
| 18 | Task sin PR | Abrir el detalle de una task sin PR y su tile | Sin sección `task_pr` ni chip de PR; todo lo demás igual |
| 19 | Task con PR abierto | Abrir la task `t-login` con PR #41 mergeable y `t-import` con #44 en conflicto | Sección `task_pr` con `pr_chip_41` verde y `task_pr_status` «Open · Mergeable»; en `t-import` aviso «Open · Conflicts»; botones `pr_review_btn`, `pr_merge_btn`, `pr_close_btn`, `pr_ask_btn`; en el tile del tablero, `pr_chip_<n>` compacto con el mismo color; el chip abre GitHub |
| 20 | Task con PR fusionado verificado | Fusionar #41 con task `t-login` `verified` y head coincidente | La task pasa sola a `done` con comentario «PR #41 merged»; chip púrpura `pr_chip_41` y `task_pr_status` «Merged»; `pr_merged: true` en la task (el archivado y el tablero lo usan); la dependencia `after` que esperaba a `t-login` se cumple |
| 21 | Task con PR fusionado sin verificar | Fusionar la PR de `t-review` o `t-mismatch` confirmando «Merge anyway» | La task no cambia de estado; `task_pr_merged_unverified` «PR merged, but the task isn't verified for this commit»; chip púrpura; el humano puede seguir con la task |
| 22 | Task con PR cerrado | Cerrar #44 sin fusionar | Chip gris `pr_chip_44`, `task_pr_status` «Closed», nota `task_pr_closed` «PR closed without merging»; la task sigue en su estado; sin acciones de merge sobre una PR cerrada |
| 23 | Resolve conflicts | En #44 (o selección con conflicto) pulsar `github_resolve_44` / `github_resolve_selected` | Hoja `github_resolve_sheet` con la lista de PRs, selector de persona worker `github_resolve_persona` (por defecto una worker del proyecto), `github_resolve_go` «Send agent to resolve»; al confirmar se crea una task en `ready` asignada a esa persona, feature `panel-github`, con los números de PR en el cuerpo; `github_resolve_started` con chip de la task creada y «Agent task created»; la fila de la PR muestra `github_resolving_<n>` «Resolving conflicts…» con el chip de la task mientras siga abierta |
| 24 | Agente resolviendo conflictos | La task de conflictos arranca en su worktree | El worker hace merge de la base en cada rama, resuelve conservando los dos lados, push; la task pasa por gates → review → PASS; mientras tanto la PR sigue en Conflicts con `github_resolving_<n>`; si la task se bloquea, se ve el motivo y su chip; al quedar mergeable la fila cambia a «Mergeable» y desaparece `github_resolving_<n>`; el usuario fusiona después (no se auto-mergea) |
| 25 | Ask GitHub manager desde una PR o task | `github_ask_btn` en el detalle de la task (o en el panel/PR) | Hoja `github_ask_sheet` con `github_ask_field` y `github_ask_send` «Send»; al enviar se abre el chat de la persona GitHub manager del proyecto (`startedBy: you`) con el contexto de la task/PR inyectado; el mensaje visible es el escrito; la sesión no cambia `ownerSessionId` ni el estado de la task |
| 26 | GitHub manager en chat | Abrir un chat con la persona de rol `github-manager` y pedir «merge #41» o «cierra #45» | El manager responde con la propuesta/estado (checks, head, task) y no fusiona ni cierra; enseña el enlace/acción al panel o task; ningún intento de herramienta de agente sobre merge/close: el hub responde `forbidden` si se llama por API; solo el clic humano en `github_merge_confirm_go` / `github_close_confirm_go` ejecuta la acción |
| 27 | Cerrar una PR desde la task | `pr_close_btn` en `task_pr` | Misma hoja `github_close_confirm` que el panel; al confirmar el chip queda gris y la task enseña `task_pr_closed`; nada de acciones de merge en una PR cerrada |
| 28 | Hub viejo | Conectar la web a un hub anterior sin mensajes `github.*` | El panel muestra `github_outdated` «This hub doesn't support GitHub yet.» con enlace a actualizar; las tasks y el chat sin chips de PR siguen funcionando; el botón `nav_github` no rompe la navegación |
| 29 | Nodo sin gh | Proyecto en un nodo sin `gh` o sin sesión | Mismo error `github_gh_missing` / `github_auth_required` que en el hub local, con el texto claro; no se intenta caer al `gh` del principal |
| 30 | Unlink / link manual de PR | Task con rama que no sigue `potion/<8>`; PR enlazada a mano o desenlazada | `github.linkPr` (o `card_link_pr` del manager) la enlaza y aparece `task_pr`; si la task ya tenía PR distinto responde `pr_already_linked` («This task already has a pull request.»); `github.unlinkPr` quita la sección y el chip sin tocar la PR en GitHub |

## Textos

| en |
|---|
| GitHub |
| Open · Merged · Closed |
| No open pull requests. |
| No merged pull requests. · No closed pull requests. |
| Refresh |
| Mergeable · Conflicts · Merge blocked · Merged · Closed |
| Conflicts with main |
| Checks running · Checks haven't finished · No checks · {passed}/{total} checks · {n} failing |
| No task · No verdict |
| Merge PR · Merge N PRs |
| Review… · Merge… · Close… |
| Resolve conflicts… · Resolve conflicts ({n}) |
| {n} selected |
| Merge N PRs |
| Merge PR · Cancel |
| This task isn't verified for this commit · The task has no PASS on this commit |
| Merge anyway |
| Merging #{n}… |
| Merged {merged} · Failed {failed} · Skipped {skipped} |
| The PR changed while you were confirming |
| The PR can't be merged now: conflicts with main |
| Submit review |
| Comment · Approve · Request changes |
| Close PR |
| PR closed without merging |
| PR merged, but the task isn't verified for this commit |
| Send agent to resolve |
| Agent task created |
| Resolving conflicts… |
| Ask GitHub manager |
| Send |
| GitHub CLI (gh) isn't installed on the hub machine. |
| Sign in with gh auth login on the hub machine. |
| This hub doesn't support GitHub yet. |
| This task already has a pull request. |
| PR #{n} · Open · Closed · Merged |

## Seguridad

- Ningún token/header de `gh` viaja al cliente; el hub solo devuelve DTOs y errores traducidos. Los comandos `gh` corren en la máquina del proyecto sin `--web` ni shell interactiva.
- Merge y close exigen actor humano en el hub; el rol del agente no tiene esas acciones y el contrato del GitHub manager lo prohíbe. La confirmación muestra el head SHA y el hub lo revalida antes de ejecutar (`head_changed` si cambió).
- `open_url` del puente solo acepta URLs `https://github.com/<owner>/<repo>/pull/<n>` construidas desde la PR conocida; no abre URLs arbitrarias de un mensaje.
- Los chips del chat solo convierten URLs de PR de GitHub a un enlace que abre el navegador; no cargan contenido remoto dentro de Potion.

## Evidencia

Capturas/video en `.potion/runs/<task>/` (y filas e2e Playwright) de: panel vacío, abierto con checks/conflicto, selección múltiple, confirmación con orden y aviso de task no verificada, fusionando/resultado parcial, error de gh, histórico, review/close, chip en chat con los tres colores, task sin/con PR, merged verificado/no verificado, closed, task de conflictos creada y en curso, ask al GitHub manager. Los tests de hub usan un `gh` falso inyectable y un `open_url` falso en e2e (sin red).

## Fuera de alcance

- Reabrir una PR cerrada desde Potion; editar título, cuerpo, rama o revisar el diff completo dentro de Potion (se abre en GitHub).
- Auto-merge, merge queues de GitHub, squash/rebase, borrar ramas o cerrar worktrees al fusionar.
- Varias cuentas/organizaciones o monorepos con varios repos por proyecto.
- Webhooks de GitHub (sondeo al abrir/accionar y como máximo cada ~30 s con panel o task abierta).
- Notificaciones push de cambios de PR.
- Paridad Android/GPUI (congelados, 0054): esta feature solo vive en la web.
- Renombrar `card` a `task` en código/protocolo/docs (va en su propia tarjeta).
