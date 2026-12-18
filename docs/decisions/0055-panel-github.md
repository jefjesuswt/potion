# 0055 · Panel de GitHub, GitHub manager y PRs en las tasks

**Estado:** propuesta · 2026-12-18 · pendiente de que el usuario elija la alternativa de acceso a GitHub antes de implementar (recomendada: A, `gh` CLI desde el hub)

## Contexto

Hoy los PRs del proyecto se llevan a mano fuera de Potion: Remy (integradora) abre el PR de una rama con PASS, mira si se puede fusionar con `gh pr view`, resuelve conflictos con merge y fusiona solo cuando el coordinador se lo pide porque el usuario aprueba cada merge. El hub no sabe qué PR pertenece a cada task, el tablero no enseña el estado del PR y `docs/decisions/0027-pipeline-de-gates-visible.md` dejó anotado que el CI remoto (`gh pr checks`) se haría «cuando las tasks sepan su PR».

El usuario quiere todo eso dentro de Potion:

- ver las PRs abiertas del proyecto (checks, si se puede fusionar, conflictos, task enlazada y su veredicto);
- fusionar una PR o varias de una vez;
- ver el histórico de PRs fusionadas y cerradas;
- si hay conflictos, mandar a un agente (worker) a resolverlos; su resultado pasa por gates y revisión como cualquier task;
- formalizar el rol **GitHub manager** (hoy Remy, Integradora): qué hace, desde dónde se le habla (chat y tasks) y qué requiere aprobación del usuario;
- estados de PR en las tasks del tablero (sin PR, PR abierto, mergeable/conflicto, merged, closed);
- chips de PR en el chat y en las tasks como en Claude Code desktop (verde open, gris closed, púrpura merged; clic abre el navegador);
- review, merge y close del PR dentro de Potion, desde el chat o el tablero, y poder pedirle cosas al GitHub manager desde ahí.

Esta tarjeta es solo documentación. El código va en las tarjetas de implementación que se proponen al final. La UI es la web única (0054); no hay paridad Android/GPUI que mantener.

Términos: **task** es la tarjeta del tablero (el renombre de `card` a `task` en código y protocolo va en su propia tarjeta; esta decisión ya usa «task» al hablar del concepto). **PR** es un pull request de GitHub.

## Alternativas de acceso a GitHub

| Alternativa | Cómo funciona | Ventajas | Inconvenientes |
|---|---|---|---|
| **A. `gh` CLI desde el hub** (recomendada) | El hub ejecuta `gh` con la sesión que el usuario ya tiene en la máquina del proyecto, igual que `GithubRepos` (`hub/src/workspace/github-repos.ts`). El hub pide JSON (`gh pr list/view/checks/review/merge/close`, `gh api` para el histórico) y normaliza la respuesta. | Cero secretos nuevos en Potion: el token lo guarda `gh` y nunca pasa por el hub ni por los clientes. Reutiliza el flujo y los permisos de Remy (`Bash(gh pr *)`). Menos código que una API propia. | Requiere `gh` instalado y autenticado en la máquina del proyecto (`gh auth login`). Un proceso por consulta (se cachea y agrupa). Si el proyecto vive en un nodo, el nodo necesita `gh`; si no lo tiene, el panel queda ilegible con error claro. |
| **B. API REST/GraphQL con token** | El hub guarda un PAT (config o store) y llama a la API de GitHub con `fetch`. | No depende de `gh`; control fino de la respuesta GraphQL (checks, reviews, mergeability en una llamada). | Hay que guardar, rotar y limitar un token de Potion; reproducir merge, reviews, resolución de conflictos y paginación que `gh` ya resuelve; más superficie de fuga. |
| **C. GitHub App** | App registrada con clave privada; el hub pide installation tokens y habla con la API. | Permisos finos y varios repos/orgs; tokens cortos. | Demasiado montaje para una instalación local de un usuario (app id, clave, callback/webhook, instalación por repo). Aporta poco sobre A/B. |

### Decisión de autenticación (si se elige A)

- El hub es el único que ejecuta `gh`, con `cwd` en la carpeta del proyecto (o del entorno/task). **Ningún token, header `Authorization` ni salida cruda de autenticación viaja a los clientes**: el protocolo solo manda DTOs normalizados y errores legibles.
- Los clientes nunca llaman a GitHub: piden `github.*` al hub por el WebSocket autenticado de siempre. Es el mismo límite de confianza que el navegador y la terminal (0042).
- Comprobación al abrir el panel: `gh --version` y `gh auth status`. Si falta `gh` → `gh_unavailable`; si no hay sesión → `gh_auth_required`. Los textos están en el feature map. No se pide login desde la app: se dice qué hacer en la máquina del hub.
- Los comandos se ejecutan sin shell interactiva, con timeout, `--json`/`--jq` cuando aplique y sin `--web`. Los errores de GitHub se traducen a códigos estables (`not_mergeable`, `head_changed`, `checks_failed`, `pr_not_found`, `forbidden`, `gh_failed`) con un mensaje legible; nunca se enseña stderr con tokens.
- Si el proyecto está en un nodo, el `gh` corre en el nodo dueño de la carpeta (mismo reparto que las sesiones); si el nodo no tiene `gh`, el error es el mismo que local. En la v1 el histórico y las acciones usan el mismo camino.

## Decisión

### 1. Task ↔ PR

- La task gana un vínculo opcional `pr`: `{ repo, number, url, linkedAt }`. El vínculo no guarda estado vivo: el estado (open/closed/merged, checks, mergeability, conflictos, reviews) viene de la instantánea de GitHub del hub.
- El vínculo se crea solo:
  - automático: un PR con rama head `potion/<8 hex>` se enlaza a la task cuyo id empieza por esos 8 hex en ese proyecto;
  - explícito: el GitHub manager o el hub pueden enlazar otra rama (`github.linkPr` / herramienta `card_link_pr` en la tarjeta correspondiente) cuando no sigue la convención.
- Un PR solo se enlaza a una task y una task a un PR. Si hay colisión o la task ya tenía PR, se rechaza con `pr_already_linked` y se pide desenlazar a mano.
- La task no cambia de estado por tener PR: el estado del PR es información adicional (`pr_merged`, `pr_state`, `pr_mergeable`, `pr_checks`) para el tablero, el chip y la regla de `done` automático. `archivo-de-tarjetas.md` ya pedía `pr_merged` para archivar: este campo lo cubre.
- La instantánea se refresca al abrir/pedir el panel, tras cada acción y con un sondeo ligero mientras haya clientes con el panel o una task abierta (como máximo una consulta por proyecto cada ~30 s); los cambios se difunden con `github.changed`. GitHub sigue siendo la fuente de verdad.

### 2. Panel de GitHub (solo web)

- Entrada nueva en la navegación (`nav_github`, «GitHub») y ruta `/github`; también se llega desde la sección PR de una task y desde el chip de una PR.
- Tres pestañas: **Open** (por defecto), **Merged** y **Closed**. Open lista las PRs abiertas del proyecto; Merged/Closed, el histórico (paginado o últimas ~50, con enlace a GitHub para el resto). Cada fila es una `ListRow`/`Card` del kit web (no se dibuja a mano) con:
  - número y título, autor, rama head → base y tiempo de actualización;
  - estado de checks: `passing` (verde), `failing` (rojo), `pending` (ámbar), `none` (neutro); resumen legible («3/3 checks», «1 failing», «Checks running»);
  - mergeabilidad: **Mergeable**, **Conflicts** (rojo/aviso) o **Merge blocked** (checks fallidos, draft, protección de rama, revisión pendiente); en el histórico, **Merged** o **Closed**;
  - task enlazada (chip de task) y su veredicto (PASS/FAIL/BLOCKED o «No verdict»), o «No task»;
  - chip de PR reutilizable (`pr_chip_<n>`) que abre GitHub en el navegador.
- Tocar una fila abre su hoja de detalle: resumen, checks con nombres y enlace, reviews existentes, task enlazada, y acciones **Review…**, **Merge…** y **Close…**.
- **Selección múltiple** en Open: círculo propio (`role="checkbox"`), nunca checkbox nativo. La barra inferior `github_selection_bar` dice cuántas hay y ofrece «Merge N PRs» (solo si todas son mergeables) y «Resolve conflicts» (si alguna tiene conflictos). Mezclar PRs con conflicto y sin conflicto permite resolver los conflictos primero; las demás se pueden fusionar aparte.

### 3. Fusionar: una o varias (orden y reglas)

- **Solo el humano fusiona** (y cierra): el hub valida el actor `human` en `github.merge` y `github.close`. Las herramientas del hub de cualquier agente no incluyen esas acciones: un agente puede proponer y pedir confirmación, pero no fusionar ni cerrar. Un intento de agente recibe `forbidden`.
- Antes de fusionar se abre una hoja de confirmación (`github_merge_confirm`) con la lista **en el orden exacto** en que se fusionarán, el head SHA de cada una, checks y veredicto de la task. Si la task enlazada no está `verified` o su último PASS/gate no es del mismo head que el PR, la hoja lo avisa (`task_unverified_warning`) y exige marcar la casilla de confirmación; el usuario sigue pudiendo fusionar (es su decisión), pero la task no pasa sola a `done`.
- **Orden en lote** (determinista y visible):
  1. Las tasks enlazadas se ordenan topológicamente por sus dependencias `after` (primero las que no esperan a otra del lote, luego sus dependientes; 0053).
  2. PRs sin task o empatados: primero por número de PR ascendente (más antiguo primero).
  3. Las que no sean mergeables (conflicto, checks fallidos/en curso, draft) no entran en el lote de merge: se avisa antes y se quedan seleccionables solo para resolver conflictos.
- **Ejecución secuencial**, nunca en paralelo. Antes de cada merge se revalida contra GitHub que la PR sigue abierta, `mergeable`, con checks en verde y el **mismo head SHA** que el usuario confirmó. Después de cada merge se refresca la lista: las siguientes pueden volverse conflictivas porque `main` se movió.
- Se para en el **primer fallo**: lo fusionado se queda fusionado, la que falla y las restantes se marcan `skipped`/`failed` con su motivo y no se tocan. La UI enseña el progreso por PR (`github_merging` con el número en curso) y al final el resultado (`github_merge_result`: cuántas se fusionaron, cuál falló y por qué, cuántas se saltaron). Cada paso emite `github.changed` y, si toca tasks, `board.changed`.
- **Método de merge:** merge commit (`--merge`), como ya hace Remy. Nada de squash ni rebase forzado; no se borran ramas automáticamente (worktrees/ramas siguen como en 0053). Si la rama protegida exige otro método, GitHub responde y se muestra su motivo.
- Si la PR enlazada tiene task `verified` con PASS ajeno, gates en verde y el head del PR coincide con el commit probado (`gateRun.head`), al fusionarla la task pasa **automáticamente a `done`** con comentario «PR #N merged» y actor humano (el clic de merge es el acto humano; esto ajusta 0008/0053 sin abrir un bypass para agentes). Si la task no estaba `verified`, falta evidencia o el head no coincide, **no** se mueve: queda con la nota `task_pr_merged_unverified` y el humano decide. Cerrar una PR sin fusionar no mueve la task; deja nota `task_pr_closed` y el chip gris.
- El `done` automático también sirve para cumplir `after` y archivado (0053); `done` manual sigue existiendo.

### 4. Review y close desde Potion

- Hoja **Review**: evento `comment` / `approve` / `request_changes` y texto opcional → `gh pr review` (`--approve`, `--request-changes`, `--comment` o `--body`). Requiere ser humano (el GitHub manager puede revisar cuando el usuario se lo pide por chat; eso va por su sesión/`gh`, no por este endpoint). Si GitHub rechaza (p. ej. aprobar tu propio PR), se muestra el motivo sin cerrar la hoja.
- Hoja **Close**: pide confirmación, con comentario opcional; `gh pr close`. La PR pasa a la pestaña Closed, el chip queda gris y la task no cambia de estado (nota `task_pr_closed`). Reabrir queda en GitHub por ahora (fuera de alcance).
- Hoja **Merge**: la de §3. Todas las acciones deshabilitan sus botones mientras están en vuelo, mandan `expectedHead` y vuelven a pedir la lista al terminar; si el head cambió, `head_changed` y no se fusiona.

### 5. Conflictos: task de agente

- Desde una PR con conflictos (o una selección con conflictos) se puede pedir **Resolve conflicts** (`github_resolve_btn`). Una hoja pide confirmar y elige persona worker (por defecto la última worker asignada en el proyecto); el hub crea una **task nueva** en el proyecto, feature `panel-github`, estado `ready` (o `backlog` si no hay worker asignado), asignada a esa persona, con el título «Resolve merge conflicts (#N, #M)» y cuerpo con los números de PR, sus ramas base/head, tasks enlazadas y enlaces; la task lleva la lista de PRs a resolver (`prs: [{ repo, number }]`).
- Con asignada y `ready`, el arranque automático de 0053 lanza al worker en **su worktree** (`potion/<id nuevo>`) y le pasa el cuerpo. El worker (o el GitHub manager si la task lo pide) hace `git fetch origin`, integra la base (normalmente `main`, nunca rebase ni force push) en la rama de cada PR y resuelve conservando los dos lados; si los dos lados arreglan lo mismo, gana `main`. Si un conflicto exige decidir comportamiento de producto, **para** y bloquea la task diciéndolo.
- Tras resolver hace push a la rama de cada PR (permitido: son las ramas ya abiertas; no fusiona). Después corre los gates baratos que toque el conflicto y la task sigue el flujo normal: gates → review → PASS ajeno → `verified`. Solo cuando el usuario fusiona (o el lote) se fusionan de verdad; el resultado del agente no se auto-mergea.
- Mientras la task siga abierta, la fila de la PR enseña `github_resolving_<n>` «Resolving conflicts…» con el chip de la task; si la task se bloquea, se ve el motivo y el enlace. Al quedar mergeable, el estado se refresca y `Resolving` desaparece.
- Varias PRs en conflicto se resuelven en **una sola task** (el lote seleccionado) para no crear N tasks en paralelo sobre la misma `main`; si una necesita decisión de producto, el worker puede separarla/parar y decirlo.

### 6. Rol «GitHub manager»

- Nuevo rol de hub `github-manager` en `roles/github-manager.yaml` (id en inglés; se conserva el nombre visible «GitHub manager»). Remy pasa a tener ese rol (cambio de su `persona.yaml`/config, no de código de producto; se hace al aterrizar el rol). El contrato sustituye a la descripción libre «Integradora» y queda en el rol, no solo en el soul de una persona.
- **Qué hace:**
  - abrir el PR de una rama con PASS (`gh pr create`), comprobar mergeabilidad, etc. — lo que Remy ya hacía;
  - vigilar y contestar el estado de los PRs: checks, conflictos, reviews, task enlazada y veredicto;
  - resolver conflictos de ramas ajenas con merge/push y gates baratos, o hacerlo dentro de una task de conflicto;
  - revisar/comentar un PR cuando el usuario se lo pide (review en GitHub);
  - proponer merge/close con su motivo y el head comprobado, y ejecutarlo **solo** si el usuario lo aprobó en la UI de Potion (el clic humano de merge/close ejecuta la acción del hub, no una herramienta del agente).
- **Herramientas:** como hoy, `gh` vía Bash (lectura y escritura de PRs, `git`), sin `Edit`/`Write` de producto salvo lo mínimo para resolver conflictos; no tiene herramientas de hub para `github.merge`/`github.close` (solo el humano). Su contrato prohíbe fusionar/cerrar por su cuenta aunque el chat se lo pida: si se lo piden, contesta con la propuesta y remite al botón de confirmación.
- **Desde dónde se le habla:**
  - **Chat:** una sesión normal con la persona de rol GitHub manager, con el mismo compositor, chips y permiso de preguntas; se abre desde la portada/lista de personas o desde los botones «Ask GitHub manager» (panel, PR o task).
  - **Tasks:** desde el detalle de una task, «Ask GitHub manager» abre una hoja (`github_ask_sheet`) con un mensaje; el hub la convierte en una sesión de la persona GitHub manager para ese proyecto con el contexto de la task y su PR inyectado en el prompt (task id, título, PR, últimos veredictos) y navega a ese chat. El mensaje visible del usuario es el que escribió; el contexto va como línea de contexto del turno, como el origen 0051. La sesión es una conversación normal (`startedBy: you`), no cambia `ownerSessionId` ni el estado de la task; puede leer la task y proponer, pero no la mueve ni la marca done.
- **Aprobación del usuario:** cualquier merge o close real necesita el clic humano en `github_merge_confirm`/`github_close_confirm` (o en el botón de la task), con el head SHA visible. Un mensaje de chat pidiendo «mergea la #12» hace que el manager lo proponga; no fusiona. La UI de confirmación es la única puerta y el hub la hace cumplir por actor, no por confianza en el prompt. Abrir PR, push a la rama y resolver conflictos no necesitan confirmación adicional (ya ocurre hoy con Remy); revisar/comentar se hace cuando el usuario lo pide.

### 7. Chips de PR (chat y tasks) y estados en la task

- Componente único `PrChip` en la web:
  - **open** (abierta, también draft) → verde; **closed** (cerrada sin fusionar) → gris; **merged** → púrpura. Mismo tamaño y forma que las pastillas del kit; icono de PR y `#N`.
  - Texto accesible: «PR #N · Open» / «· Closed» / «· Merged» (+ repositorio si no es el del proyecto).
  - Clic (o Enter con foco) abre `https://github.com/<repo>/pull/<N>` en el navegador del sistema: en Tauri/Android por el puente (`open_url`, capacidad `links`; solo https de github.com servido por el hub a partir del repositorio conocido, no URLs arbitrarias del mensaje) y en navegador dev con `window.open(..., noopener)`. No navega dentro de Potion.
  - Si el estado aún no se conoce, chip neutro `pr_chip_loading` «PR #N» y se resuelve al llegar `github.changed`; si la PR no existe o no se puede consultar, queda un enlace neutro, sin romper el mensaje.
- **En el chat:** los mensajes del agente (y los tuyos) reconocen URLs `https://github.com/<owner>/<repo>/pull/<N>` (también dentro de enlaces markdown, fuera de bloques de código cercados, igual que `card:` en `CardChips`) y las pintan como chip con su estado. En el chat de GitHub manager los números `#N` sueltos también se resuelven a chip si corresponden al repo del proyecto.
- **En las tasks:**
  - sin PR: no hay sección de PR ni chip;
  - con PR: sección `task_pr` en el detalle (debajo de la cabecera/estado, antes de gates o evidencias) con `pr_chip_<n>`, `task_pr_status` («Open · Mergeable», «Open · Conflicts», «Open · Checks running», «Checks failing», «Merge blocked», «Merged», «Closed»), el veredicto de la task junto al chip y los botones `pr_review_btn`, `pr_merge_btn`, `pr_close_btn`, `pr_ask_btn` (los mismos que el panel; las hojas son compartidas). En el tile del tablero, el chip compacto `pr_chip_<n>` con el color del estado.
  - tras merge: chip púrpura; si la task se movió sola a `done`, se ve `done` y el comentario «PR #N merged»; si no, `task_pr_merged_unverified` («PR merged, but the task isn't verified for this commit») y la task sigue donde estaba;
  - tras close: chip gris, `task_pr_closed` («PR closed without merging») y la task sigue.
- El campo `pr_merged` de la task (para `archivo-de-tarjetas.md` y el tablero) sale de esta instantánea: `true` cuando el PR enlazado está merged.

### 8. Protocolo (aditivo)

- Las tasks llevan `pr?: PrLink` y, cuando el hub tiene instantánea, `prStatus?: { state: "open"|"closed"|"merged", mergeable: "clean"|"conflicting"|"blocked"|"unknown", checks: "passing"|"failing"|"pending"|"none", taskVerdict? }`; `github.list` devuelve la misma información completa de cada PR. Los clientes viejos ignoran los campos nuevos.
- Mensajes cliente→hub:
  - `github.list { projectDir, scope: "open"|"merged"|"closed", limit? }` → `PullRequest[]` (número, título, url, autor, ramas, estado, checks resumen, mergeable, reviewDecision, task enlazada y veredicto, fechas); el histórico usa la misma forma.
  - `github.merge { projectDir, items: [{ repo, number, headOid }] }` → resultado `{ merged: number[], failed: { number, code, message }[], skipped: number[] }`; emite `github.mergeProgress` (número, estado `merging|merged|failed|skipped`) y `github.changed` tras cada paso.
  - `github.review { repo, number, event: "comment"|"approve"|"request_changes", body? }`
  - `github.close { repo, number, comment? }`
  - `github.resolveConflicts { projectDir, prs: [{ repo, number }], personaId }` → task creada.
  - `github.ask { projectDir, text, taskId?, pr? }` → `{ sessionId }` de la sesión del GitHub manager con el contexto.
  - `github.linkPr` / `card_link_pr` (herramienta) para enlaces manuales; `github.unlinkPr` opcional para corregir.
- Evento hub→cliente `github.changed { projectDir, reason }` (y `github.mergeProgress`). Errores: `gh_unavailable`, `gh_auth_required`, `not_mergeable`, `checks_failed`, `head_changed`, `pr_not_found`, `forbidden`, `pr_already_linked`, `gh_failed`.
- La UI única web no necesita paridad con clientes nativos congelados; los mensajes desconocidos en un hub viejo se muestran como «This hub doesn't support GitHub yet» en vez de romper.

## Consecuencias

- El tablero y el chat ganan información de GitHub sin que ningún cliente hable con GitHub; el token sigue solo en `gh` en la máquina del hub.
- Fusionar en lote es una operación secuencial con confirmación de head SHA y parada al primer fallo; no puede dejar merges a medias en paralelo ni mover tasks sin PASS.
- `done` automático al fusionar solo aplica a tasks `verified` con head probado; se conserva la regla de PASS ajeno y el `done` manual. El cierre de sesiones/cola de 0053 no cambia.
- Conflictos se resuelven en una task normal (worktree, gates, review, PASS); el agente no fusiona PRs.
- El rol `github-manager` queda definido en `roles/` y Remy lo adopta; el contrato prohíbe merge/close fuera de la confirmación humana y el hub lo hace cumplir por actor.
- Riesgo: `gh` no instalado/autenticado en un nodo o en la máquina; se mitiga con errores claros (`gh_unavailable`/`gh_auth_required`) y el resto de Potion sigue funcionando.
- Riesgo: sondeo a GitHub y límites de API; se cachea por proyecto y se refresca al abrir/accionar, con ventana mínima ~30 s.

## Alternativas descartadas en UI

- **Abrir GitHub embebido (iframe/WebView)** para review/merge: GitHub prohíbe embeberse en iframe y duplicaría una UI que ya existe; los chips abren el navegador del sistema y las acciones viven en hojas propias.
- **Auto-merge al llegar a `verified`**: viola «solo el usuario fusiona» y la regla de aprobación humana; el agente propone y el usuario confirma.
- **Una task por PR en conflicto**: multiplica worktrees y sesiones sobre la misma `main`; una task por lote seleccionado es más barata y cabe en 16 GB.
- **Squash/rebase automáticos**: cambia el flujo actual de Remy (`--merge`, nunca force push); se mantiene el merge commit.

## Verificación

- **Documentación (esta tarjeta):** existen `docs/decisions/0055-panel-github.md` y `docs/features/panel-github.md`, la decisión cita las alternativas, autenticación, orden de lote, `done` automático con PASS, task de conflictos, rol y permisos, y el feature map tiene todos los estados con test tags y textos; `bun scripts/invariants.ts` pasa.
- **Implementación:** cada tarjeta de abajo trae tests de hub con un `gh` falso inyectable (sin red) y e2e Playwright por fila de `## Estados esperados` + capturas/video en `.potion/runs/<task>/`; el rol se verifica con un test de hub de que el manager no puede llamar merge/close y de que solo el actor humano pasa `github.merge`/`github.close`.

## Fuera de esta versión

- Reabrir una PR cerrada desde Potion; editar título/cuerpo/rama de la PR; resolver comentarios línea a línea ni revisar el diff completo dentro de Potion (se abre en GitHub si hace falta).
- Auto-merge, merge queues de GitHub, squash/rebase, borrar ramas o cerrar worktrees al fusionar.
- Varias cuentas de GitHub u organizaciones por proyecto; submodules o monorepos con varios repos (se usa el repo del proyecto).
- Webhooks de GitHub: la v1 sondea con `gh` al abrir/accionar (y como máximo cada ~30 s con el panel o una task abierta).
- Notificaciones push de cambios de PR; se verán al abrir la app/panel.
- Renombrar `card` a `task` en código, protocolo y docs: va en su propia tarjeta (aquí solo se usa «task» en el texto).
