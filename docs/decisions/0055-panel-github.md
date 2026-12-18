# 0055 · Panel de GitHub, GitHub manager y PRs en las tasks

**Estado:** propuesta · 2026-12-18 · pendiente de que el usuario elija la alternativa de acceso a GitHub antes de implementar (recomendada: A, `gh` CLI desde el hub) y confirme el punto de conflictos de §5 (por defecto se sigue USER.md: sin task ni revisión, lo lleva el GitHub manager)

## Contexto

Hoy los PRs del proyecto se llevan a mano fuera de Potion: Remy (integradora) abre el PR de una rama con PASS, mira si se puede fusionar con `gh pr view`, resuelve conflictos con merge y fusiona solo cuando el coordinador se lo pide porque el usuario aprueba cada merge. El hub no sabe qué PR pertenece a cada task, el tablero no enseña el estado del PR y `docs/decisions/0027-pipeline-de-gates-visible.md` dejó anotado que el CI remoto (`gh pr checks`) se haría «cuando las tasks sepan su PR».

El usuario quiere todo eso dentro de Potion:

- ver las PRs abiertas del proyecto (checks, si se puede fusionar, conflictos, task enlazada y su veredicto);
- fusionar una PR o varias de una vez;
- ver el histórico de PRs fusionadas y cerradas;
- si hay conflictos, mandar al agente de conflictos a resolverlos (ver §5 y la nota sobre USER.md);
- formalizar el rol **GitHub manager** (hoy Remy, Integradora): qué hace, desde dónde se le habla (chat y tasks) y qué requiere aprobación del usuario;
- estados de PR en las tasks del tablero (sin PR, PR abierto, mergeable/conflicto, merged, closed);
- chips de PR en el chat y en las tasks como en Claude Code desktop (verde open, gris closed, púrpura merged; clic abre el navegador);
- review, merge y close del PR dentro de Potion, desde el chat o el tablero, y poder pedirle cosas al GitHub manager desde ahí.

Esta tarjeta es solo documentación. El código va en las tarjetas de implementación que se proponen al final. La UI es la web única (0054); no hay paridad Android/GPUI que mantener.

Términos: **task** es la tarjeta del tablero (el renombre de `card` a `task` en código y protocolo va en su propia tarjeta; esta decisión ya usa «task» al hablar del concepto). **PR** es un pull request de GitHub.

**USER.md (2026-12-16)** dice: «Un merge o un conflicto no necesita task ni revisión: lo lleva Remy (GitHub manager).» Esta decisión lo respeta. El encargo original de la tarjeta pedía una task nueva con worktree, gates y revisión para conflictos; esa parte queda sustituida por USER.md en §5 (la variante con task se descarta y queda listada en «Decisiones para el usuario» por si quiere cambiar USER.md).

## Alternativas de acceso a GitHub

| Alternativa | Cómo funciona | Ventajas | Inconvenientes |
|---|---|---|---|
| **A. `gh` CLI desde el hub** (recomendada) | El hub ejecuta `gh` con la sesión que el usuario ya tiene en la máquina del proyecto, igual que `GithubRepos` (`hub/src/workspace/github-repos.ts`). El hub pide JSON (`gh pr list/view/checks/review/merge/close`, `gh api` para el histórico) y normaliza la respuesta. | Cero secretos nuevos en Potion: el token lo guarda `gh` y nunca pasa por el hub ni por los clientes. Reutiliza el flujo y los permisos de Remy. Menos código que una API propia. | Requiere `gh` instalado y autenticado en la máquina del proyecto (`gh auth login`). Un proceso por consulta (se cachea y agrupa). Si el proyecto vive en un nodo, el nodo necesita `gh`; si no lo tiene, el panel queda ilegible con error claro. |
| **B. API REST/GraphQL con token** | El hub guarda un PAT (config o store) y llama a la API de GitHub con `fetch`. | No depende de `gh`; control fino de la respuesta GraphQL (checks, reviews, mergeability en una llamada). | Hay que guardar, rotar y limitar un token de Potion; reproducir merge, reviews, resolución de conflictos y paginación que `gh` ya resuelve; más superficie de fuga. |
| **C. GitHub App** | App registrada con clave privada; el hub pide installation tokens y habla con la API. | Permisos finos y varios repos/orgs; tokens cortos. | Demasiado montaje para una instalación local de un usuario (app id, clave, callback/webhook, instalación por repo). Aporta poco sobre A/B. |

### Decisión de autenticación (si se elige A)

- El hub es el único que ejecuta `gh` para el panel, con `cwd` en la carpeta del proyecto (o del entorno/task). **Ningún token, header `Authorization` ni salida cruda de autenticación viaja a los clientes**: el protocolo solo manda DTOs normalizados y errores legibles.
- Los clientes nunca llaman a GitHub: piden `github.*` al hub por el WebSocket autenticado de siempre. Es el mismo límite de confianza que el navegador y la terminal (0042).
- Comprobación al abrir el panel: `gh --version` y `gh auth status`. Si falta `gh` → `gh_unavailable`; si no hay sesión → `gh_auth_required`. Los textos están en el feature map. No se pide login desde la app: se dice qué hacer en la máquina del hub.
- Los comandos se ejecutan sin shell interactiva, con timeout, `--json`/`--jq` cuando aplique y sin `--web`. Los errores de GitHub se traducen a códigos estables (`not_mergeable`, `head_changed`, `checks_failed`, `behind`, `mergeability_unknown`, `pr_not_found`, `forbidden`, `gh_failed`) con un mensaje legible; nunca se enseña stderr con tokens.
- Si el proyecto está en un nodo, el `gh` corre en el nodo dueño de la carpeta (mismo reparto que las sesiones); si el nodo no tiene `gh`, el error es el mismo que local. **Las acciones `github.review` y `github.close` llevan `projectDir`** para que el hub sepa en qué máquina/nodo ejecutar `gh` (igual que `github.merge`, `github.list` y `github.resolveConflicts`).

## Decisión

### 1. Task ↔ PR

- La task gana un vínculo opcional `pr`: `{ repo, number, url, linkedAt }`. El vínculo no guarda estado vivo: el estado (open/closed/merged, checks, mergeability, conflictos, reviews) viene de la instantánea de GitHub del hub.
- El vínculo se crea solo:
  - automático: un PR con rama head `potion/<8 hex>` se enlaza a la task cuyo id empieza por esos 8 hex en ese proyecto;
  - explícito: el GitHub manager o el hub pueden enlazar otra rama (`github.linkPr` / herramienta `card_link_pr`) cuando no sigue la convención.
- Un PR solo se enlaza a una task y una task a un PR. Si hay colisión o la task ya tenía PR, se rechaza con `pr_already_linked` y se pide desenlazar a mano.
- La task no cambia de estado por tener PR: el estado del PR es información adicional (`prStatus`, `pr_merged`) para el tablero, el chip y la regla de `done` automático. `archivo-de-tarjetas.md` ya pedía `pr_merged` para archivar: este campo lo cubre.
- **Mergeabilidad y checks:** el DTO guarda `mergeable` (`clean` / `conflicting` / `blocked` / `behind` / `unknown`), `mergeStateStatus` crudo de GitHub y `checks` (`passing` / `failing` / `pending` / `none`). Una PR se puede fusionar desde Potion solo si está abierta, no es draft, `mergeable == clean`, `mergeStateStatus == CLEAN` (o equivalente limpio) y `checks` es `passing` **o `none`**. `none` (el repo no configura checks) cuenta como verde: se muestra «No checks» y deja fusionar si GitHub la da por mergeable. `unknown` no es un fallo: es que GitHub está recalculando (se trata en §3). `behind` (rama atrasada respecto a la base) no se fusiona desde Potion: bloquea con «Behind main» y se resuelve actualizando la rama con el GitHub manager (§5).
- La instantánea se refresca al abrir/pedir el panel, tras cada acción y con un sondeo ligero mientras haya un cliente que pida `github.watch` para ese proyecto (panel abierto, una task abierta **o el tablero visible con tasks que tengan PR**, porque el tile pinta el chip con estado). El watch caduca solo (~60 s, el cliente lo renueva como el navegador compartido); como máximo una consulta por proyecto cada ~30 s; los cambios se difunden con `github.changed`. GitHub sigue siendo la fuente de verdad.

### 2. Panel de GitHub (solo web)

- Entrada nueva en la navegación (`nav_github`, «GitHub») y ruta `/github`; también se llega desde la sección PR de una task y desde el chip de una PR.
- Tres pestañas: **Open** (por defecto), **Merged** y **Closed**. Open lista las PRs abiertas del proyecto; Merged/Closed, el histórico (últimas ~50 o paginado, con enlace a GitHub para el resto). Cada fila es una `ListRow`/`Card` del kit web (no se dibuja a mano) con:
  - número y título, autor, rama head → base y tiempo de actualización;
  - estado de checks: `passing` (verde), `failing` (rojo), `pending` (ámbar), `none` (neutro); resumen legible («3/3 checks», «1 failing», «Checks running», «No checks»);
  - mergeabilidad: **Mergeable** (`clean`+`passing`/`none`), **Conflicts** (`conflicting`), **Behind main** (`behind`), **Checking mergeability…** (`unknown`, con spinner y deshabilitado), o **Merge blocked** (checks fallidos/en curso, draft, protección de rama, revisión pendiente); en el histórico, **Merged** o **Closed**;
  - task enlazada (chip de task) y su veredicto (PASS/FAIL/BLOCKED o «No verdict»), o «No task»;
  - chip de PR reutilizable (`pr_chip_<n>`) que abre GitHub en el navegador.
- Tocar una fila abierta abre su hoja de detalle: resumen, checks con nombres y enlace, reviews existentes, task enlazada, y acciones **Review…**, **Merge…**, **Close…**, **Ask GitHub manager** y **Open on GitHub**. En el histórico la hoja es **solo lectura**: sin Review/Merge/Close, solo resumen, checks/reviews y «Open on GitHub». Tocar un chip del chat abre esta misma hoja (ver §7).
- **Selección múltiple** en Open: círculo propio (`role="checkbox"`), nunca checkbox nativo. Solo se pueden marcar las PRs **accionables**: `clean` con checks `passing`/`none` (para merge) o `conflicting` (para conflictos). Las `pending`, `failing`, `blocked`, `draft`, `behind` y `unknown` tienen la casilla deshabilitada con su motivo. La barra inferior `github_selection_bar` dice cuántas hay:
  - **Merge N PRs**: habilitado solo si todas las marcadas son `clean` y con checks verdes/none; si hay alguna en conflicto, el botón de merge se queda deshabilitado y aparece `github_mixed_selection` «Resolve conflicts first».
  - **Resolve conflicts (n)**: habilitado si hay al menos una marcada en conflicto; actúa sobre las conflictivas marcadas (§5). Las marcadas mergeables no entran en esa acción.

### 3. Fusionar: una o varias (orden y reglas)

- **Solo el humano fusiona** (y cierra): el hub valida el actor `human` en `github.merge` y `github.close`. Las herramientas del hub de cualquier agente no incluyen esas acciones. Además, al rol `github-manager` se le **deniegan las herramientas de shell que fusionan o cierran** tanto en `roles/github-manager.yaml` (`denyTools`, para Claude) como en `persona.tools.deny` de Remy (para opencode; ver §6): `Bash(gh pr merge *)`, `Bash(gh pr close *)`, `Bash(gh pr reopen *)`, `Bash(gh api *)`, `Bash(gh alias *)`, `Bash(gh extension *)`, `Bash(gh repo *)` y `Bash(git push origin main *)`/`master *`/force/HEAD:main; no basta con el contrato del prompt. Un intento de agente por el hub recibe `forbidden`; un intento por shell choca con el deny del rol/persona.
- Antes de fusionar se abre una hoja de confirmación (`github_merge_confirm`) con la lista **en el orden exacto** en que se fusionarán, el head SHA de cada una, checks y veredicto de la task. Si la task enlazada no está `verified`, no tiene PASS ajeno, sus gates no están verdes o su `gateRun.head` no coincide con el head probado del PR, la hoja lo avisa (`task_unverified_warning`) y exige marcar la casilla `github_unverified_confirm` («Merge anyway»); el usuario sigue pudiendo fusionar (es su decisión), pero la task no pasa sola a `done`. Si la task está `verified` con PASS en ese head, la hoja dice que al fusionar pasará a `done`.
- **Orden en lote** (determinista y visible):
  1. Las tasks enlazadas se ordenan topológicamente por sus dependencias `after` (primero las que no esperan a otra del lote, luego sus dependientes; 0053). Un par sin dependencia entre sí empata en el siguiente criterio.
  2. PRs sin task o empatados: primero por número de PR ascendente (más antiguo primero).
  3. Las que no sean mergeables (conflicto, checks pendientes/fallidos, draft, blocked, behind, unknown) no entran en el lote de merge: se avisa antes.
- **Ejecución secuencial**, nunca en paralelo. Antes de cada merge se revalida contra GitHub que la PR sigue abierta, `mergeable == clean`, con checks en verde/none y el **mismo head SHA** que el usuario confirmó.
  - **`UNKNOWN`**: GitHub recalcula la mergeabilidad durante unos segundos tras moverse `main` o tras un push. El hub reintenta `gh pr view --json mergeable,mergeStateStatus` con espera corta (~0.5 s, 1 s, 2 s, 2 s, 2 s; hasta ~8 s) sin dar la PR por fallida. En la UI se ve «Checking mergeability…» con spinner y la acción deshabilitada; si tras el margen sigue `UNKNOWN`, esa PR falla con `mergeability_unknown` («GitHub is still computing mergeability; try again in a moment.») y el lote se para ahí. Nunca se fusiona a ciegas.
  - **`BEHIND`**: si la rama protección exige estar al día con la base, tras fusionar la primera PR las demás pasan a `behind`. No se hace auto-update ni merge silencioso (cambiaría el head sin pruebas). La PR queda «Behind main», no cuenta como mergeable y el lote se para marcándola fallida con `behind` («The branch is behind main; ask the GitHub manager to update it»); las posteriores quedan `skipped`. El usuario puede pedir al manager que actualice la rama (§5) y volver a fusionar. En repos sin esa regla las siguientes siguen `CLEAN` y el lote continúa.
- Se para en el **primer fallo**: lo fusionado se queda fusionado, la que falla y las restantes se marcan `failed`/`skipped` con su motivo y no se tocan. La UI enseña el progreso por PR (`github_merging` con el número en curso) y al final el resultado (`github_merge_result`: cuántas se fusionaron, cuál falló y por qué, cuántas se saltaron). Cada paso emite `github.changed` y, si toca tasks, `board.changed`.
- **Método de merge:** merge commit (`--merge`), como ya hace Remy. Nada de squash ni rebase forzado; no se borran ramas automáticamente (worktrees/ramas siguen como en 0053). Si la rama protegida exige otro método, GitHub responde y se muestra su motivo.
- **`done` automático:** al fusionar una PR cuya task enlazada está `verified` con PASS ajeno y el commit probado coincide con el head fusionado, la task pasa **automáticamente a `done`** con comentario «PR #N merged» y actor humano (el clic de merge es el acto humano; esto ajusta 0008/0053 sin abrir un bypass para agentes). «Coincide con el head fusionado» significa:
  - `gateRun.head == head del PR`, o
  - el head del PR es un commit posterior que **solo** añade merges de la base + resolución de conflictos hecha por el GitHub manager, y el hub guardó un `resolutionGateRun` verde sobre **exactamente ese head** (§5).
  Si la task no estaba `verified`, falta PASS/evidencia o el head no está probado, **no** se mueve: queda con la nota `task_pr_merged_unverified` y el humano decide. Cerrar una PR sin fusionar no mueve la task; deja nota `task_pr_closed` y el chip gris.
- El `done` automático también sirve para cumplir `after` y archivado (0053); `done` manual sigue existiendo.

### 4. Review y close desde Potion

- Hoja **Review**: evento `comment` / `approve` / `request_changes` y texto opcional → `gh pr review` (`--approve`, `--request-changes`, `--comment` o `--body`). Requiere ser humano (el GitHub manager puede revisar cuando el usuario se lo pide por chat; eso va por su sesión/`gh`, con su allowlist de §6). Si GitHub rechaza (p. ej. aprobar tu propio PR), se muestra el motivo sin cerrar la hoja.
- Hoja **Close**: pide confirmación, con comentario opcional; `gh pr close`. La PR pasa a la pestaña Closed, el chip queda gris y la task no cambia de estado (nota `task_pr_closed`). Reabrir queda en GitHub por ahora (fuera de alcance).
- Hoja **Merge**: la de §3. Todas las acciones deshabilitan sus botones mientras están en vuelo, mandan `expectedHead` y `projectDir`, y vuelven a pedir la lista al terminar; si el head cambió, `head_changed` y no se fusiona.
- **Desde el chat:** las hojas de review, merge y close son las **mismas** que las del panel y del tablero. En el chat se abren desde el botón de acciones del chip de PR (`pr_chip_actions_<n>`, §7), que abre la hoja de detalle de la PR con Review… / Merge… / Close… / Ask GitHub manager / Open on GitHub. También se puede pedir por mensaje al GitHub manager, que responde con la propuesta (y el chip); pero la acción real se ejecuta en la hoja con el clic humano.

### 5. Conflictos (y ramas atrasadas): los lleva el GitHub manager, sin task ni revisión

- **USER.md manda:** «Un merge o un conflicto no necesita task ni revisión: lo lleva Remy (GitHub manager).» No se crea task nueva, no hay worktree nuevo, no hay gates-review-PASS para conflictos. Esto sustituye expresamente el punto del encargo original que pedía una task de agente con gates y revisión; queda anotado en «Decisiones para el usuario» por si quiere volver a ese flujo (tendría que cambiar USER.md).
- El botón **Resolve conflicts** (`github_resolve_btn` de una fila o `github_resolve_selected` del lote) llama a `github.resolveConflicts { projectDir, prs }`. El hub abre (o reutiliza la viva) una sesión normal del GitHub manager para ese proyecto con el contexto de las PRs en el prompt (números, ramas base/head, enlaces y tasks enlazadas) y navega a ese chat. La hoja `github_resolve_sheet` lista las PRs y tiene `github_resolve_go` «Ask GitHub manager to resolve» (y un texto opcional para el manager). No elige worker ni crea task.
- El GitHub manager (Remy) hace lo que ya hace: `git fetch origin`, integra la base (normalmente `main`, merge, nunca rebase ni force push) en la rama de cada PR y resuelve conservando los dos lados; si los dos lados arreglan lo mismo, gana `main`. Si un conflicto exige decidir comportamiento de producto, **para** y lo dice en el chat (no toca lógica de producto). Empuja la rama de cada PR con su `git push`.
- **Qué commit se prueba:** cuando el hub detecta un push del GitHub manager a una PR (o el manager avisa con `github.recordPush`/se detecta al refrescar), corre el harness del proyecto **sobre el head exacto empujado** en un worktree temporal limpio y guarda `resolutionGateRun { head, gateRun }` asociado a la PR. Si los gates fallan, la PR queda `github_resolution_failed_<n>` «Conflict resolution failed gates» con enlace a la salida y el manager/corrección lo ve; no se puede fusionar desde Potion hasta que ese head pase. El manager no corre `harness_run` (16 GB, su soul).
- **Qué task se cierra:** la task original enlazada a la PR (`t-import`, etc.) **no** se enlaza a otra task de conflictos. Al fusionar, el `done` automático de §3 acepta su `verified` + PASS ajeno + `resolutionGateRun` verde sobre el head fusionado. Si la task original no estaba `verified` o los gates del head resuelto no están verdes, no pasa a `done` y queda `task_pr_merged_unverified` (regla general). La sesión del GitHub manager no es una task y no recibe veredicto.
- Mientras el manager trabaja, la fila de la PR enseña `github_resolving_<n>` «GitHub manager is resolving conflicts…» con enlace a su chat; en ramas atrás («Behind main») el mismo flujo actualiza la rama. Al quedar mergeable, el estado se refresca y desaparece `Resolving`. Varias PRs seleccionadas se resuelven en la misma sesión/hilo, una rama después de otra.
- **Límite honesto:** no hay revisión humana del conflicto (USER.md). Lo que garantiza Potion es que lo que se fusiona pasó el harness en ese head exacto y que Remy no cambia comportamiento de producto; si el cambio de conflicto es semántico, para y lo dice.

### 6. Rol «GitHub manager»

- Nuevo rol de hub `github-manager` en `roles/github-manager.yaml` (id en inglés; se conserva el nombre visible «GitHub manager»). Remy pasa a tener ese rol (cambio de su `persona.yaml`/config, no de código de producto; se hace al aterrizar el rol). El contrato sustituye a la descripción libre «Integradora» y queda en el rol, no solo en el soul de una persona.
- **Qué hace:**
  - abrir el PR de una rama con PASS (`gh pr create`), comprobar mergeabilidad, etc. — lo que Remy ya hacía;
  - vigilar y contestar el estado de los PRs: checks, conflictos, ramas atrás, reviews, task enlazada y veredicto;
  - resolver conflictos y actualizar ramas ajenas con merge/push (sin task ni revisión, §5);
  - revisar/comentar un PR cuando el usuario se lo pide (review en GitHub);
  - proponer merge/close con su motivo y el head comprobado; el merge/close real lo ejecuta el **clic humano** en la hoja (`github.merge`/`github.close` del hub, actor `human`).
- **Herramientas (no solo contrato; se deniega de verdad en el rol Y en la persona):**
  - **`roles/github-manager.yaml`:** `denyTools` incluye `Bash(gh pr merge *)`, `Bash(gh pr close *)`, `Bash(gh pr reopen *)`, `Bash(gh api *)`, `Bash(gh alias *)`, `Bash(gh extension *)`, `Bash(gh repo *)`, `Bash(git push --force *)`, `Bash(git push origin main *)`, `Bash(git push origin master *)`, `Bash(git push * HEAD:main)`, `Bash(git push * HEAD:master)`, `Bash(rm -rf *)`. Esa lista llega como `extraDeniedTools` a Claude.
  - **Persona de Remy (`persona.yaml`, runtime opencode):** `tools.deny` lleva **las mismas reglas** además de las de arriba, porque opencode solo aplica `persona.tools.deny` (no `role.denyTools`) y permite todo lo demás por defecto. Su `tools.allow` deja de usar el comodín `Bash(gh pr *)` y enumera solo: `Bash(gh pr view *)`, `Bash(gh pr list *)`, `Bash(gh pr checks *)`, `Bash(gh pr diff *)`, `Bash(gh pr status *)`, `Bash(gh pr create *)`, `Bash(gh pr comment *)`, `Bash(gh pr review *)`, `Bash(gh pr edit *)`, `Bash(gh pr ready *)`, `Bash(gh pr checkout *)`, `Bash(git status)`, `Bash(git diff *)`, `Bash(git log *)`, `Bash(git fetch *)`, `Bash(git merge *)`, `Bash(git checkout *)`, `Bash(git commit *)`, `Bash(git push *)`, más `Read`, `Grep`, `Glob`, `Edit`, `Write` para resolver conflictos.
  - **Comprobación:** un test de hub lee `roles/github-manager.yaml` y la persona de Remy y falla si (a) aparece `Bash(gh pr *)` o `Bash(gh *)` como allow, o (b) falta alguna regla de deny de merge/close/reopen/api/alias/extension/repo/push a main/master/force en el rol o en `persona.tools.deny`. Si un runtime no sabe aplicar estas reglas de shell, no se usa ese runtime para el rol `github-manager` (se documenta y el test lo exige). Las herramientas MCP del hub no conceden `github.merge`/`github.close` a agentes; el endpoint del hub comprueba `actor.kind == "human"` y devuelve `forbidden` a cualquier sesión.
  - Las herramientas MCP del hub no conceden `github.merge`/`github.close` a agentes; el endpoint del hub comprueba `actor.kind == "human"` y devuelve `forbidden` a cualquier sesión.
- **Desde dónde se le habla:**
  - **Chat:** una sesión normal con la persona de rol GitHub manager, con el mismo compositor, chips y permiso de preguntas; se abre desde la portada/lista de personas o desde «Ask GitHub manager» (`pr_ask_btn`) en el panel, una PR, una task o el menú del chip del chat.
  - **Tasks:** desde el detalle de una task, `pr_ask_btn` abre `github_ask_sheet` con un mensaje; el hub crea una sesión de la persona GitHub manager para ese proyecto con el contexto de la task y su PR inyectado en el prompt (task id, título, PR, últimos veredictos) y navega a ese chat (`github.ask`). El mensaje visible del usuario es el que escribió; el contexto va como línea de contexto del turno, como el origen 0051. La sesión es una conversación normal (`startedBy: you`), no cambia `ownerSessionId` ni el estado de la task; puede leer la task y proponer, pero no la mueve ni la marca done.
- **Aprobación del usuario:** cualquier merge o close real necesita el clic humano en `github_merge_confirm`/`github_close_confirm` (o en el botón de la task/chat), con el head SHA visible. Un mensaje de chat pidiendo «mergea la #12» hace que el manager lo proponga; no fusiona. La UI de confirmación es la única puerta y el hub la hace cumplir por actor; el contrato y el deny/allowlist de herramientas impiden la vía de shell. Abrir PR, push a la rama y resolver conflictos/actualizar ramas no necesitan confirmación adicional (ya ocurre hoy con Remy); revisar/comentar se hace cuando el usuario lo pide.

### 7. Chips de PR (chat y tasks) y estados en la task

- Componente único `PrChip` en la web:
  - **open** (abierta, también draft) → verde; **closed** (cerrada sin fusionar) → gris; **merged** → púrpura. Mismo tamaño y forma que las pastillas del kit; icono de PR y `#N`.
  - Texto accesible: «PR #N · Open» / «· Closed» / «· Merged» (+ repositorio si no es el del proyecto).
  - **Clic principal** (o Enter con foco) abre `https://github.com/<repo>/pull/<N>` en el navegador del sistema: en Tauri/Android por el puente (`open_url`, capacidad `links`) y en navegador dev con `window.open(..., noopener)`. No navega dentro de Potion. `open_url` acepta cualquier URL de PR bien formada `https://github.com/<owner>/<repo>/pull/<n>` (venga del repo del proyecto o de otro que el chat haya pintado como chip), nunca URLs arbitrarias.
  - **Botón de acciones** (`pr_chip_actions_<n>`, icono ⋯ junto al chip) abre la hoja de detalle de la PR *dentro* de Potion con Review… / Merge… / Close… / Ask GitHub manager / Open on GitHub (solo en PRs abiertas las acciones de cambio). Así se puede hacer review, merge y close desde el chat.
  - Si el estado aún no se conoce, chip neutro `pr_chip_loading` «PR #N» y se resuelve al llegar `github.changed`; si la PR no existe o no se puede consultar, queda un enlace neutro, sin romper el mensaje.
- **En el chat:** los mensajes del agente (y los tuyos) reconocen URLs `https://github.com/<owner>/<repo>/pull/<N>` (también dentro de enlaces markdown, fuera de bloques de código cercados, igual que `card:` en `CardChips`) y las pintan como chip con su estado. En el chat de GitHub manager los números `#N` sueltos también se resuelven a chip si corresponden al repo del proyecto.
- **En las tasks:**
  - sin PR: no hay sección de PR ni chip;
  - con PR: sección `task_pr` en el detalle (debajo de la cabecera/estado, antes de gates o evidencias) con `pr_chip_<n>`, `task_pr_status` («Open · Mergeable», «Open · Conflicts», «Open · Behind main», «Open · Checks running», «Open · Checks failing», «Open · Merge blocked», «Merged», «Closed»), el veredicto de la task junto al chip y los botones `pr_review_btn`, `pr_merge_btn`, `pr_close_btn`, `pr_ask_btn` (mismos nombres y hojas que el panel; en PR cerrada/fusionada solo `pr_ask_btn` y abrir en GitHub). En el tile del tablero, el chip compacto `pr_chip_<n>` con el color del estado; el estado llega por la instantánea al abrir el tablero y se refresca con `github.watch` mientras el tablero esté visible.
  - tras merge: chip púrpura; si la task se movió sola a `done`, se ve `done` y el comentario «PR #N merged»; si no, `task_pr_merged_unverified` («PR merged, but the task isn't verified for this commit») y la task sigue donde estaba;
  - tras close: chip gris, `task_pr_closed` («PR closed without merging») y la task sigue.
- El campo `pr_merged` de la task (para `archivo-de-tarjetas.md` y el tablero) sale de esta instantánea: `true` cuando el PR enlazado está merged.

### 8. Protocolo (aditivo)

- Las tasks llevan `pr?: PrLink` y, cuando el hub tiene instantánea, `prStatus?: { state: "open"|"closed"|"merged", mergeable: "clean"|"conflicting"|"blocked"|"behind"|"unknown", mergeStateStatus?, checks: "passing"|"failing"|"pending"|"none", checksSummary?, taskVerdict?, resolutionGateRun? }`; `github.list` devuelve la misma información completa de cada PR. Los clientes viejos ignoran los campos nuevos.
- Mensajes cliente→hub:
  - `github.watch { projectDir }` / `github.unwatch { projectDir }` (arriendo ~60 s, como `browser.watch`) para el sondeo ligero cuando el panel, una task o el tablero con tasks con PR están visibles.
  - `github.list { projectDir, scope: "open"|"merged"|"closed", limit? }` → `PullRequest[]` (número, título, url, autor, ramas, estado, checks resumen, mergeable, mergeStateStatus, reviewDecision, task enlazada y veredicto, fechas); el histórico usa la misma forma.
  - `github.merge { projectDir, items: [{ repo, number, headOid }] }` → resultado `{ merged: number[], failed: { number, code, message }[], skipped: number[] }`; emite `github.mergeProgress` (número, estado `merging|merged|failed|skipped`) y `github.changed` tras cada paso.
  - `github.review { projectDir, repo, number, event: "comment"|"approve"|"request_changes", body? }`
  - `github.close { projectDir, repo, number, comment? }`
  - `github.resolveConflicts { projectDir, prs: [{ repo, number }], note? }` → `{ sessionId }` de la sesión del GitHub manager (sin task).
  - `github.ask { projectDir, text, taskId?, pr? }` → `{ sessionId }` de la sesión del GitHub manager con el contexto.
  - `github.linkPr { taskId, repo, number }` / `github.unlinkPr`; herramienta `card_link_pr`. `github.recordPush` (o detección al refrescar) dispara el `resolutionGateRun` del head empujado.
- Eventos hub→cliente `github.changed { projectDir, reason }`, `github.mergeProgress` y `github.resolved { projectDir, repo, number, head, gateRun? }`. Errores: `gh_unavailable`, `gh_auth_required`, `not_mergeable`, `checks_failed`, `head_changed`, `behind`, `mergeability_unknown`, `pr_not_found`, `forbidden`, `pr_already_linked`, `gh_failed`.
- La UI única web no necesita paridad con clientes nativos congelados; los mensajes desconocidos en un hub viejo se muestran como «This hub doesn't support GitHub yet» en vez de romper.

## Decisiones para el usuario

1. **Acceso a GitHub:** elegir A (`gh` CLI desde el hub, recomendada), B (API con token) o C (GitHub App) antes de implementar.
2. **Conflictos sin task ni revisión:** esta decisión sigue USER.md (2026-12-16: «Un merge o un conflicto no necesita task ni revisión: lo lleva Remy (GitHub manager)») y **sustituye** el punto del encargo original que pedía task nueva con worktree, gates y review. Si el usuario prefiere el flujo con task y revisión, hay que cambiar USER.md y §5/§3 (y el feature map) antes de implementar; por defecto se implementa lo de USER.md. Confirmar al revisar esta decisión.

## Consecuencias

- El tablero y el chat ganan información de GitHub sin que ningún cliente hable con GitHub; el token sigue solo en `gh` en la máquina del hub.
- Fusionar en lote es una operación secuencial con confirmación de head SHA, espera/reintento ante `UNKNOWN`, parada clara ante `BEHIND` y parada al primer fallo; no puede dejar merges a medias en paralelo ni mover tasks sin PASS.
- `done` automático al fusionar solo aplica a tasks `verified` con head probado (el original o el resuelto con `resolutionGateRun` verde); se conserva la regla de PASS ajeno y el `done` manual. El cierre de sesiones/cola de 0053 no cambia.
- Conflictos y ramas atrás se resuelven en una sesión del GitHub manager sin task ni revisión (USER.md); el hub prueba el head exacto que se va a fusionar con el harness. Si el conflicto pide decisión de producto, el manager para.
- El rol `github-manager` queda definido en `roles/` y Remy lo adopta; el contrato y el deny de herramientas (rol + `persona.tools.deny`) prohíben merge/close fuera de la confirmación humana y el hub lo hace cumplir por actor.
- Riesgo: `gh` no instalado/autenticado en un nodo o en la máquina; se mitiga con errores claros (`gh_unavailable`/`gh_auth_required`) y el resto de Potion sigue funcionando.
- Riesgo: sondeo a GitHub y límites de API; se cachea por proyecto y se refresca al abrir/accionar/watch, con ventana mínima ~30 s.

## Alternativas descartadas en UI

- **Abrir GitHub embebido (iframe/WebView)** para review/merge: GitHub prohíbe embeberse en iframe y duplicaría una UI que ya existe; los chips abren el navegador del sistema y las acciones viven en hojas propias abiertas desde el chip, el panel o la task.
- **Auto-merge al llegar a `verified`**: viola «solo el usuario fusiona» y la regla de aprobación humana; el agente propone y el usuario confirma.
- **Task nueva con worktree/gates/review para conflictos**: choca con USER.md y no podría probar varios heads de PR distintos en un solo worktree; se descarta a favor de la sesión del GitHub manager + gates del hub sobre el head empujado (§5).
- **Squash/rebase automáticos**: cambia el flujo actual de Remy (`--merge`, nunca force push); se mantiene el merge commit.
- **Auto-update de ramas atrás en el lote**: cambiaría el head sin pruebas; se para y se pide al manager.

## Verificación

- **Documentación (esta tarjeta):** existen `docs/decisions/0055-panel-github.md` y `docs/features/panel-github.md`, la decisión cita las alternativas, autenticación, orden de lote, `done` automático con PASS/head, conflictos según USER.md, rol y permisos con allowlist/deny de shell, actions desde chat, chips y estados; el feature map tiene todos los estados con test tags y textos coherentes; `bun scripts/invariants.ts` pasa.
- **Implementación:** cada tarjeta de abajo trae tests de hub con un `gh` falso inyectable (sin red) y e2e Playwright por fila de `## Estados esperados` + capturas/video en `.potion/runs/<task>/`. Tests específicos: `github.merge`/`github.close` rechazan actores no humanos (`forbidden`); `roles/github-manager.yaml` y `persona.tools.deny` de Remy tienen las prohibiciones concretas de `gh pr merge`/`close`/`reopen`/`api`/`alias`/`extension` y push a main/force (y no aparece el comodín `Bash(gh pr *)`); `UNKNOWN` reintenta y `BEHIND` para el lote; `done` automático con head original y con `resolutionGateRun` del head resuelto; `after` fija el orden del lote; chips/acciones desde el chat abren las mismas hojas.

## Fuera de esta versión

- Reabrir una PR cerrada desde Potion; editar título/cuerpo/rama de la PR; resolver comentarios línea a línea ni revisar el diff completo dentro de Potion (se abre en GitHub si hace falta).
- Auto-merge, merge queues de GitHub, squash/rebase, borrar ramas o cerrar worktrees al fusionar.
- Varias cuentas de GitHub u organizaciones por proyecto; submodules o monorepos con varios repos (se usa el repo del proyecto).
- Webhooks de GitHub: la v1 sondea con `gh` al abrir/accionar y con `github.watch` (como máximo cada ~30 s).
- Notificaciones push de cambios de PR; se verán al abrir la app/panel.
- Renombrar `card` a `task` en código, protocolo y docs: va en su propia tarjeta (aquí solo se usa «task» en el texto).
