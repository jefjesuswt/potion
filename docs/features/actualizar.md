# Feature: Actualizar Potion desde la app

> Decisión: `docs/decisions/0050-autodespliegue.md`. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Ver qué versión del hub corre y, si hay cambios nuevos en `main`, desplegarlos con un botón desde el móvil o el escritorio. El hub lanza `scripts/deploy.ts` fuera de su propio proceso (`systemd-run --user`): gates, compilar, instalar, reiniciar al quedar libre y actualizar los nodos.

## Archivos
- Hub: `hub/src/protocol/deploy.ts` (`deploy.status`, `deploy.check`, `deploy.start`), `hub/src/deploy/deploy-launcher.ts`.
- Script: `scripts/deploy.ts` (`--desktop` compila `tauri/` en release con `tauri/custom-protocol` e instala `potion-tauri` en `~/.local/bin` con `.prev`, `.desktop` e icono; aparta el lanzador viejo `potion.desktop` de GPUI y `--rollback` lo repone; GPUI queda fuera del deploy, congelado por 0054).
- GPUI: fila «Version» en Ajustes → Hub (`gpui/src/ui/settings_update.rs`).
- Compose: `app/ui/.../settings/UpdateRow.kt`.
- Tests: `hub/test/deploy-button.test.ts`, `scripts/deploy.test.ts`, `gpui/src/ui/settings_update_test.rs`, `app/.../UpdateRowTest.kt`.

## Protocolo
- `deploy.status` `{}` → `{ commit, version, available, behind, latest, status }`.
  - `commit`, `version`: los del hub en marcha.
  - `available`: si esta máquina puede desplegar (hay clon en `~/.potion/deploy/repo`, Bun y `systemd-run`).
  - `behind`: commits de `origin/main` que el hub no tiene, según la última comprobación (`null` si nunca se comprobó o el hub corre desde el código).
  - `latest`: commit corto de `origin/main` en esa comprobación.
  - `status`: el último `status.json` del script (`{ state: running|done|failed, step, commit, from, startedAt, endedAt, error, nodes }`) o `null`.
- `deploy.check` `{}` → lo mismo, tras `git fetch` del clon.
- `deploy.start` `{ desktop?: boolean }` → `{ started: true }`. Error `invalid` si no está disponible o ya hay un despliegue en marcha.

## Datos de prueba
- Hub en `77edd7f`, `origin/main` 3 commits por delante (`behind: 3`, `latest: "a1b2c3d"`), sin despliegues previos.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Al día | `behind: 0` | Fila `settings_version`: «Version» y «0.2.0 · 77edd7f»; detalle «Up to date»; botón «Check» (`update_check`) |
| 2 | Hay cambios | `behind: 3` | Detalle «3 new changes on main (a1b2c3d)»; botón «Update» (`update_start`) |
| 3 | No disponible | `available: false` | Detalle «Updates run on the main hub's machine (needs ~/.potion/deploy/repo)»; sin botón |
| 4 | Actualizando | `status.state: running` | Detalle «Updating… · gates» (el paso en curso); botón desactivado; la app consulta cada 2 s |
| 5 | Reiniciando | El hub se cae durante `restart` | La conexión muestra lo de siempre (reconectando); al volver, la fila enseña el commit nuevo |
| 6 | Terminado | `status.state: done` | Detalle «Updated to a1b2c3d»; si hubo nodos, «laptop: updated» |
| 7 | Falló | `status.state: failed` | Detalle en rojo «Update failed at gates: …» (`update_error`); el hub sigue con la versión de antes |

## Textos
| en | es |
|---|---|
| Version | Versión |
| Up to date | Al día |
| {n} new changes on main ({commit}) / 1 new change on main ({commit}) | {n} cambios nuevos en main ({commit}) / 1 cambio nuevo en main ({commit}) |
| Check · Update | Comprobar · Actualizar |
| Updating… · {step} | Actualizando… · {step} |
| Updated to {commit} | Actualizado a {commit} |
| Update failed at {step}: {error} | La actualización falló en {step}: {error} |
| Updates run on the main hub's machine (needs ~/.potion/deploy/repo) | Las actualizaciones se hacen en la máquina del hub principal (necesita ~/.potion/deploy/repo) |

## Fuera de alcance
- Instalar el APK en el móvil (Android pide confirmación).
- Reiniciar la app de escritorio tras `--desktop`.
