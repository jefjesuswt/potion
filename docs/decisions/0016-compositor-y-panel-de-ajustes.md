# 0016 — Compositor como Claude Code y panel de ajustes

- **Fecha**: 2026-11-23
- **Estado**: aceptado
- **Cambia**: [0015](0015-sidebar-y-ajustes.md) (cabecera del sidebar, cuota y pantallas de Ajustes, Evals y Skills & MCP)

## Contexto
Al probar la app tras 0015 salieron tres cosas:
- La cuota en el pie del sidebar no encaja; en Claude Code está en el anillo de debajo del compositor.
- El compositor se veía básico. Sus menús eran listas con «✓» en texto.
- Las pantallas de ajustes se veían raras. Las referencias son el panel de configuración de Claude (navegación a la izquierda; filas con etiqueta, explicación y control) y la ficha de un bot en Grok (avatar grande y campos).

Además, se pidió quitar de la cabecera del sidebar «Hub connected» y el nombre «Potion», en la app y en el prototipo. Arriba quedan solo la búsqueda y «+».

## Decisión
- **Cabecera del sidebar**: `SearchBox` (componente compartido; también la usa la navegación de ajustes) y «+». El estado del hub solo se ve cuando falla (`OfflineBanner`) y en Ajustes › Hub. En el prototipo se quitaron `.hub`, la marca y la cuota del pie.
- **Compositor** (`Composer`):
  - Es una caja redondeada sobre `surface2` con el texto arriba. Debajo van «+» a la izquierda (adjuntar: avisa de que llegará pronto) y enviar o detener a la derecha.
  - Mientras el agente trabaja, la pista y «Queue» van en esa misma fila.
- **Pie** (`ComposerFooter`): «**Opus 5.5** High» · «Auto» · anillo (`UsageRing`).
  - **Anillo**: muestra lo usado de la ventana de 5 h y se pone en aviso desde el 70 %. Al pulsarlo se abre «Plan usage limits» con tres medidores: 5 h y semanal, cada uno con «Resets in …» relativo (`resetsIn`) y su barra, y el contexto de la sesión.
  - **Menús** (`ComposerMenu`, `MenuOption`): con el estilo de los de Claude Code; cada opción lleva su explicación y la marca a la derecha.
    - **Modelo**: la lista de modelos y «Effort ›», que abre una segunda página del menú. Esa página trae una explicación, «Recommended» en Medium y el aviso de gasto en Max.
    - **Modo**: Auto, Manual, Accept edits y Plan, cada uno con su explicación. «Don't ask» no se ofrece desde la app.
- **Panel de ajustes** (`SettingsDialog`):
  - Es un diálogo grande. A la izquierda tiene una navegación con búsqueda (`filterSections`, que busca por nombre y palabras clave); a la derecha, la sección.
  - En una pantalla estrecha ocupa todo, y la lista de secciones es una página aparte.
  - Secciones: General, Providers, Models & effort, Personas, Sessions, Skills & MCP, Evals, Notifications y Hub.
  - Las filas (`SettingRow`) ya no van en tarjetas: etiqueta en negrita, explicación gris y un control a la derecha (`SettingSwitch`, `SettingChoices`, `SettingSelect`).
  - Lo que hoy vive en `config.yaml` o en `persona.yaml` sale desactivado, con una nota arriba (`ReadOnlyNote`).
  - **Personas**, como la ficha de Grok: chips para elegir la persona; la mascota grande; los campos nombre, rol, modelo, esfuerzo y modo; y los avisos.
- **Móvil**: el pie del sidebar pasa a una barra inferior (`BottomNav`, prototipo `.bnav`) con Chats, Board, Permissions y Settings. Las insignias son las tarjetas por confirmar y los permisos pendientes. Settings abre a pantalla completa empezando por la lista de secciones, así que Evals y Skills & MCP están a un toque.
- **Pie del sidebar** (escritorio):
  - Evals, Skills & MCP y Settings abren el panel en su sección, sin cambiar lo que estás viendo.
  - Board y Permissions siguen siendo pantallas propias: Permissions tiene acciones reales.

## Verificación
- **`UiLogicTest`**: `resetsIn` (minutos, horas y minutos, días, vencido, desconocido), `filterSections` y la sección que abre cada entrada del pie.
- **`ComposerTest`** (sin hub):
  - elige el esfuerzo High desde la segunda página y el modo Plan;
  - abre el anillo y comprueba «Resets in 2 h 10 min» y «Resets in 3 d»;
  - capturas `c1-compositor`, `c2-esfuerzo`, `c3-modo` y `c4-uso`.
- **`BoardE2ETest`** (hub real): Evals y Skills & MCP dentro del panel, Personas y General. Capturas `7c-skills-mcp`, `7d-ajustes-personas` y `7d-ajustes`.
- **No se probó**: el anillo con la cuota real del hub. La demo no tiene sesión de Claude, así que no hay cuota que mostrar; el popover dice que el hub aún no la ha enviado.
