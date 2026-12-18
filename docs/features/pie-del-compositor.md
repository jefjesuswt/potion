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

## Borrador por chat (2026-12-18)
Lo escrito y no enviado se queda en el compositor de ese chat: texto y adjuntos.

- Se guarda en el dispositivo (`localStorage`, clave `potion_draft_<sessionId>`) en cada cambio; sobrevive a cambiar de chat, salir y recargar o reiniciar la app (escritorio y WebView Android). Web: `web/src/chat/composerDraft.ts`; `ChatView` monta un compositor por sesión (`key`).
- Los adjuntos ya están subidos al hub (`POST /attachments` con `sessionId`), así que se guarda su referencia (id, nombre, tamaño, tipo). Si la subida termina después de salir del chat, va igualmente al borrador guardado.
- Se limpia solo al enviar (borrador vacío = se borra la clave).

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 7 | Borrador restaurado | Escribir y adjuntar una imagen, ir a otro chat (vacío) y volver o recargar | `composer_text` con el texto y `composer_attachment_0` con el adjunto |
| 8 | Enviado | Enviar y recargar | `composer_text` vacío, sin `composer_files` |
| 9 | Adjunto no restaurable | El borrador guardado tiene un adjunto ilegible | El texto vuelve y `draft_attachment_lost`: «1 attachment couldn't be restored» |
| 10 | Sin almacenamiento | El dispositivo no deja guardar (cuota llena, sin storage) | `draft_not_saved`: «Draft couldn't be saved on this device» |

Fuera de alcance del borrador: el chat nuevo (aún sin sesión; sus adjuntos usan `draftId` con caducidad de 24 h en el hub) y comprobar contra el hub que un adjunto guardado sigue existiendo (si no, el envío falla con su error de siempre).

## Fuera de alcance
- Cambiar de carpeta o de rama desde el pie (es solo informativo).
- El estado de los archivos (+/−), que ya está en el panel del agente.
