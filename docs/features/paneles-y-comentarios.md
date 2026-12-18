# Feature: Paneles redimensionables, @ y / al escribir

## Propósito
En escritorio, cambiar el ancho del sidebar y de los paneles de la derecha arrastrando su borde. Al escribir (chat y comentarios), `@` sugiere archivos y carpetas de la carpeta de la sesión o del proyecto de la tarjeta, y en el chat `/` al principio o tras un espacio sugiere los comandos del harness de la persona (Claude: `.claude/commands` y skills, más /compact y /clear; opencode: `.opencode/command(s)` y skills, enviados con `--command`; agy: `.agent/workflows`). En las tarjetas, las imágenes mencionadas se adjuntan como evidencia.

## Archivos
- `app/ui/src/commonMain/kotlin/dev/potion/ui/components/ResizablePane.kt`: `ResizablePane`, `rememberPaneWidth` (asa `pane_handle`)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/app/WideLayout.kt`: sidebar (300 dp, 240–480) y panel de persona/debate (`SideDrawerContent.kt`)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/app/SessionWorkspace.kt`: panel derecho de una sesión (sacado de PotionApp)
- `gpui/src/ui/shell.rs`: layout de 3 paneles con `h_resizable` (`main_split`)
- `gpui/src/ui/chat/composer.rs`: `@` y `/` en el compositor de GPUI
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/BoardRoute.kt`: detalle de tarjeta (420 dp, hasta 720)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/components/PromptField.kt`: la caja de escritura del chat y de los comentarios
- `app/ui/src/commonMain/kotlin/dev/potion/ui/components/Suggestions.kt`: `SuggestingPromptField`, `openToken`, `applySuggestion` (lista `suggestions`)
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ChatTriggers.kt`: `@` y `/` del chat
- `app/ui/src/commonMain/kotlin/dev/potion/ui/board/CommentComposer.kt`: comentarios con `@` (`comment_field`)
- `hub/src/runtime/slash-commands.ts`: `runtime.commands` (comandos de cada harness) y `session.commands` (los de una sesión, con skills y plugins; contrato en `comandos.md`)
- `hub/src/workspace/file-search.ts`: `fs.files` (git ls-files, o un recorrido sin build ni dependencias)
- tests: `app/desktopApp/src/test/kotlin/dev/potion/desktop/CommentAndPaneTest.kt`, `hub/test/workspace.test.ts`

## Datos de prueba
- Un proyecto con archivos `.md`, código y alguna imagen; una tarjeta de ese proyecto.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Asa en reposo | Cualquier pantalla ancha | Línea de 1 dp entre paneles |
| 2 | Asa activa | Pasar el ratón o arrastrar | Línea gruesa, cursor ↔; el panel cambia de ancho dentro de sus límites |
| 3 | Mención | Escribir `@log` en el chat o un comentario | `suggestions` con archivos y carpetas; ↑/↓ y Intro o Tab eligen; Esc cierra; una carpeta sigue la búsqueda dentro |
| 3b | Comando | Escribir `/` al principio de un mensaje o tras un espacio | `suggestions` con los comandos del harness y su descripción |
| 4 | Enviar | Intro sin sugerencias | El comentario sale en markdown; las imágenes con `@` aparecen en Evidence |
| 5 | Salto de línea | Mayús+Intro | Nueva línea, no envía |

## Fuera de alcance
Subir archivos desde el móvil (no hay endpoint de subida) y abrir el archivo mencionado desde el comentario.
