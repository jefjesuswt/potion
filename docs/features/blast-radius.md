# Feature: Blast radius en la tarjeta de permiso

> Idea de [blast-radius](https://github.com/anthropics/claude-code-playground/tree/main/claude-code/mods/blast-radius) (Apache-2.0), hecha en el hub de Potion. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Antes de permitir un comando que borra o descarta trabajo, ver qué se perdería: archivos, tamaño, cambios sin commit o commits del remoto.

## Archivos
- Hub: `hub/src/permissions/blast-radius.ts` (clasifica y mide), `permission-broker.ts` (añade `impact`), hook `PreToolUse` en `runtime/claude/claude-runtime.ts`.
- GPUI: `gpui/src/ui/chat/feed.rs` (tarjeta de permiso). Compose: `app/ui/.../chat/PermissionCard.kt`.
- Tests: `hub/test/blast-radius.test.ts`, `gpui/src/ui/sessions/loose_test.rs`, `app/desktopApp/.../BlastRadiusCardTest.kt`.

## Qué cuenta como destructivo
`rm` con `-r`/`-f`; `git reset --hard`; `git checkout .` o `-- <rutas>`; `git restore` (sin `--staged`); `git clean -f…`; `git push --force` / `--force-with-lease` / `+rama`. Sigue los `cd` y `git -C` del comando.

## Comportamiento
- Un Bash destructivo pasa siempre por la tarjeta: el hook `PreToolUse` responde `ask` aunque el rol tenga Bash permitido.
- El hub mide con `find`, `du` y `git`, con las rutas como argumentos y 3 s como máximo por medida.
- `PermissionRequest.impact` lleva una línea por parte destructiva, y la tarjeta abre en «Deny (recommended)».
- Si no hay nada medible (la ruta no existe, no hay cambios), no hay `impact` y la tarjeta es la de siempre.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Borra archivos | `rm -rf build` con 2 archivos | `perm_impact` (GPUI `perm_impact_<requestId>`): «rm deletes 2 files (8 KB): build»; «Deny (recommended)» |
| 2 | Descarta cambios | `git reset --hard` con `a.ts` cambiado | «Uncommitted changes in 1 file are lost: a.ts» |
| 3 | Nada que perder | `rm -rf no-existe` | Sin `perm_impact` |

## Fuera de alcance
- Migraciones de bases de datos (las mide el mod original).
- Medir sin bloquear el bucle del hub: hoy es síncrono, con tope de 3 s.
