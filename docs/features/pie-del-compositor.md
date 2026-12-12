# Feature: entorno en el pie del compositor

## Propósito
Saber siempre dónde trabaja la sesión sin abrir nada: carpeta, rama de git y si es un worktree. Va debajo del compositor, **a la izquierda**. A la derecha siguen el modelo, el modo y el uso de contexto.

## Archivos
- Compose: `app/ui/.../chat/ComposerFooter.kt` (`EnvironmentChip`).
- GPUI: `gpui/src/ui/chat/` (pie del compositor, `environment_chip`).
- Los datos vienen de `session.changes` (`WorkspaceChanges`: `projectDir`, `isGit`, `branch`, `worktree`), el mismo que usa el panel del agente. Se piden al abrir la sesión y al terminar cada turno.
- Tests: lógica pura de la etiqueta (`environment_label`) en los dos clientes y un test de vista por estado.

## Datos de prueba
- Una sesión en un repo git en `main`.
- Una sesión de una tarjeta, en su worktree (rama `potion/<id>`).
- Una sesión en una carpeta sin git.
- Una sesión «No environment» (`~/.potion/chats/...`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Repo git | Sesión en un repo en `main` | Izquierda del pie: `env_folder` (icono de carpeta + nombre de la carpeta, p. ej. «potion») y `env_branch` (icono de rama + «main») |
| 2 | Worktree | Sesión de una tarjeta | Como el 1, con la rama `potion/<id>` y el icono `env_worktree` (dos ramas) con tooltip «Worktree» |
| 3 | Carpeta sin git | Sesión en una carpeta sin repo | Solo `env_folder`; sin rama |
| 4 | Sin entorno | Sesión «No environment» | `env_folder` con «No environment», en gris |
| 5 | Poco ancho | Escritorio estrecho (el pie no cabe entero) y siempre en el móvil | Solo los iconos (carpeta, rama, worktree) sin texto. El nombre y la rama salen en el tooltip (escritorio) o al mantener pulsado (móvil). El modelo y el uso, a la derecha, no se recortan |
| 6 | Cambia la rama | El agente hace `git checkout -b x` durante el turno | Al terminar el turno, `env_branch` muestra «x» |

## Web (J3)
Como `ComposerFooter.kt`: iconos de carpeta/rama/worktree a la izquierda (texto solo con ancho), y a la derecha el modelo en negrita con el esfuerzo apagado (`model_menu`, menú propio que abre en el elegido), el modo en color de información (`mode_select` → `mode_label`, menú propio con `mode_option_<modo>`; nada de `<select>` nativo) y el anillo de uso `usage_ring` (SVG; el porcentaje va en la etiqueta accesible).

## Fuera de alcance
- Cambiar de carpeta o de rama desde el pie (es solo informativo).
- El estado de los archivos (+/−), que ya está en el panel del agente.
