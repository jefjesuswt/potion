# Feature: Salud del repo, "Harden repo" y "Turn into rule"

## Propósito
Ver si el repo de una sesión puede detectar trabajo roto por sí mismo y, si le falta algo, encargarlo con un clic. Mira cinco cosas: harness de gates, linter, tests, feature maps y CI. Un fallo que no debe repetirse se convierte en una tarjeta que pide un check de capa 3 (SPEC §13), no en una nota.

## Archivos
- `hub/src/workspace/repo-health.ts`: `fs.health`. Solo mira nombres de archivo, en la raíz y un nivel por debajo.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/panel/RepoHealthSection.kt`: la sección "Repo health" del panel Environment (`repo_health`).
- `gpui/src/ui/panel/environment.rs`, `gpui/src/state/panel_state.rs`: sección `repo_health` y `harden_repo_card_payload` en GPUI.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/HarnessCards.kt`: `hardenRepoCard`, `ruleCard`, `createCard`.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/CardDetail.kt`: "Turn into rule" en los veredictos FAIL y en los comentarios.
- web: `web/src/panel/RepoHealthSection.tsx` (la sección, en la pestaña Environment de `panel-agente.md`) y `web/src/board/harnessCards.ts` (`hardenRepoCard`, el mismo texto que Compose); tests `web/src/panel/environment.test.tsx`, e2e `web/e2e/environment.spec.ts` y `web/e2e/visual-environment.spec.ts`.
- tests: `hub/test/repo-health.test.ts`, `app/desktopApp/src/test/kotlin/dev/potion/desktop/HarnessCardsTest.kt`.

## Datos de prueba
- Un repo al que le falte algo (p. ej. Potion: sin linter ni CI) y una tarjeta con un veredicto FAIL.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Cargando | Abrir el panel Environment | "Repo health" con "Checking…" |
| 2 | Con huecos | Repo sin linter o sin CI | n/5; ✕ y qué falta en cada punto; botón "Harden repo" |
| 3 | Completo | Los cinco presentes | 5/5, sin botón |
| 4 | Harden | Pulsar "Harden repo" | Tarjeta "Harden repo: …" en Backlog; aviso "Added to Backlog: «…»" |
| 5 | Regla | "Turn into rule" en un FAIL o un comentario | Tarjeta "Rule: …" en Backlog con el fallo citado |

## En la web (tarjeta a2e02b23)
Los estados 1 a 4, con los mismos textos, en la sección `repo_health`; una fila `health_<id>` por punto. El estado 5 es del tablero y aún no está en la web.

| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| W1 | Harden en curso y hecho | Pulsar `harden_repo` | Deshabilitado mientras se crea; después el aviso `harden_notice` «Added to Backlog: «…»» ocupa el sitio del botón, para no crear la tarjeta dos veces |
| W2 | No se pudo crear | El hub rechaza `card.create` | «Couldn't create the card.» (`harden_error`) y el botón sigue para reintentar |
| W3 | No se pudo mirar | `fs.health` falla (carpeta borrada, nodo caído) | «Couldn't check the repo.» con `health_retry` «Retry», en vez de «Checking…» para siempre |
| W4 | Sin environment | Chat sin carpeta | La sección no sale: no hay repo que mirar |

## Fuera de alcance
- Asignar la tarjeta a un worker automáticamente: se hace desde el tablero.
- Un linter configurado solo dentro de `package.json` no se detecta.
