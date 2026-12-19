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

- Clave del chat: el id de la sesión, o `new-<persona>` en un chat nuevo (aún sin sesión; ahí solo hay texto, no se adjunta).
- Se guarda en el dispositivo (`localStorage`, clave `potion_draft_<chat>`) en cada cambio; sobrevive a cambiar de chat, salir y recargar o reiniciar la app (escritorio y WebView Android). Web: `web/src/chat/composerDraft.ts`.
- Mientras la app vive, el borrador está en un store por chat (no en el compositor): una subida que acaba con el chat cerrado, o abierto otra vez, entra en el borrador de ese chat, y su error de subida se ve al volver. Recargar la página a mitad de una subida la corta (el navegador cancela la petición).
- Los adjuntos ya están subidos al hub (`POST /attachments` con `sessionId`), así que se guarda su referencia (id, nombre, tamaño, tipo).
- Se limpia solo al enviar (borrador vacío = se borra la clave). Los borradores sin tocar en 30 días (p. ej. de sesiones borradas) se olvidan.

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 7 | Borrador restaurado | Escribir y adjuntar una imagen, ir a otro chat (vacío) y volver o recargar; también en un chat nuevo | `composer_text` con el texto y `composer_attachment_0` con el adjunto |
| 7b | Subida lenta | Adjuntar, ir a otro chat y volver antes de que acabe la subida | Al terminar, `composer_attachment_0` aparece y sigue tras escribir y recargar |
| 8 | Enviado | Enviar y recargar | `composer_text` vacío, sin `composer_files` |
| 9 | Adjunto no restaurable | El borrador guardado tiene un adjunto ilegible | El texto vuelve y `draft_attachment_lost`: «1 attachment couldn't be restored» |
| 10 | Sin almacenamiento | El dispositivo no deja guardar (cuota llena, sin storage) | `draft_not_saved`: «Draft couldn't be saved on this device» (no tapa otro aviso y se quita cuando vuelve a guardarse); se puede enviar igual |

Fuera de alcance del borrador: comprobar contra el hub que un adjunto guardado sigue existiendo (si no, el envío falla con su error de siempre).

## Adjuntos como miniatura (2026-12-18)
Una imagen adjunta se ve como imagen, no como nombre de archivo. Web: `web/src/chat/AttachmentThumb.tsx`.

- El archivo se pide al hub con `attachment.link` (`sessionId`, `attachmentId`): enlace firmado `GET /attachments?session=…&id=…` que vale 15 min, como el de la evidencia (`SignedFileLinks`). La web guarda el enlace mientras vale (y el hub lo sirve con `Cache-Control: private, max-age` hasta que caduca): volver al chat no lo pide ni lo baja otra vez. Si un enlace guardado falla (el hub se reinició y la firma cambió), se pide otro una sola vez antes de enseñar el error; vale igual para el visor de la evidencia.
- Funciona con el borrador por chat: al volver o recargar, la miniatura se pide con el id guardado.
- Mientras carga o si no se puede cargar: el cuadro con el icono de imagen (nunca un hueco ni un enlace roto). La miniatura se carga en diferido (`loading="lazy"`).

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 11 | Foto en el compositor | Adjuntar `sunset.jpg` y `notes.md` | `composer_attachment_0_thumb` (cuadro de 64 px, imagen recortada, `aria-label` con el nombre) con la ✕ redonda `composer_attachment_0_remove` en la esquina; `composer_attachment_1_chip` con icono, «notes.md» y tamaño |
| 12 | Quitar la foto | Tocar `composer_attachment_0_remove` | Desaparece del compositor y del borrador (`composer_files` sin elementos) |
| 13 | Foto en el borrador restaurado | Estado 7 con una imagen | Al volver o recargar, `composer_attachment_0_thumb` con la imagen cargada (`data-loaded="true"`), no el nombre |
| 14 | Hub reiniciado sin recargar la web | Volver a un chat ya visto (o abrir su foto) cuando el enlace guardado da 403 | La miniatura y el visor se ven: piden otro enlace sin enseñar «Couldn't open this file» |

## Sin pista de steer (2026-12-19)
Con el agente trabajando, la fila del «+» y el micrófono no lleva ningún aviso («Kai is working · your message joins the current turn» y similares) y el texto del campo sigue siendo «Message Kai…». El hueco de la pista solo enseña avisos de adjuntos, voz o borrador. Lo que escribes mientras trabaja sale en el chat como mensaje en cola con «Send now» (`chat.md` estado 12b).

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 15 | Trabajando, sin pista | Abrir un chat con el agente en un turno | `composer` sin «joins the current turn» ni «to steer»; `composer_text` con «Message Kai…»; sin texto, `composer_stop`; con texto, `composer_queue` «Queue» y `composer_send` |

## Fuera de alcance
- Cambiar de carpeta o de rama desde el pie (es solo informativo).
- El estado de los archivos (+/−), que ya está en el panel del agente.
