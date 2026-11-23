# 0012 — Panel derecho: pantalla del agente, terminal, cambios y entorno

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Contexto
El prototipo aprobado pone, como Claude Code, una barra superior sobre el chat y el panel derecho. Desde sus iconos se abren las vistas de lo que hace el agente de verdad. En el móvil, esas mismas vistas van en una hoja inferior.

## Decisión
- **Barra superior**: la cabecera de la sesión (`ChatHeader`) pasa a la raíz (`SessionWorkspace`) y cubre el chat y el panel.
  - En escritorio, a la derecha, cuatro iconos con tooltip (`PanelToggles`). Tocar el de la vista abierta la cierra.
  - En el móvil, un único icono abre la hoja inferior (`PanelSheet`), con las vistas en pestañas.
- **Vistas** (`ui/panel`):

  | Vista | Qué muestra | De dónde sale |
  |---|---|---|
  | Agent screen | Estado y herramienta en curso (o la última), las últimas líneas de terminal y un selector para ver las sesiones que lanzó | La conversación |
  | Terminal | Cada Bash con su salida, siguiendo al último | La conversación |
  | Changes | Rama y archivos con +/−; al tocar uno, su diff coloreado. Se recarga al terminar cada turno | `session.changes`, `session.diff` |
  | Environment | Carpeta, rama, modelo/esfuerzo/modo, contexto usado, memoria de la persona y tareas en segundo plano (sesiones hijas, que se abren al tocarlas) | `session.changes`, `persona.memory` y la conversación |
- **Hub** (protocolo 0.6.0):
  - `GitChanges`, sobre `runCommand`:
    - archivos con `status --porcelain -z` (los nombres con espacios llegan bien) y +/− con `diff --numstat`;
    - un archivo nuevo sin seguimiento cuenta sus líneas como añadidas;
    - el diff de un archivo nuevo sale con `diff --no-index`;
    - una ruta fuera del proyecto se rechaza;
    - una carpeta sin git no es un error: `isGit: false`.
  - `persona.memory` lee las líneas `- [Título](archivo) — gancho` de `MEMORY.md`.
- **La salida de las herramientas** viaja entera en `tool_result.output` (antes solo había un resumen de una línea de 160 caracteres). Mantiene los saltos de línea y, si pasa de 4000 caracteres, se queda con el principio y el final. El resumen de una línea sigue para la fila plegada del chat.
- **Fuera de esta pasada**: la última captura de la evidencia en la "Agent screen" (llega con el tablero), las vistas Plan, Archivos y Tablero del prototipo, y el desglose del contexto (el SDK solo da el total).

## Verificación
- Tests del hub (145):
  - `GitChanges` sobre un repo git real (rama, archivos nuevos con espacios, diff, ruta fuera rechazada, carpeta sin git);
  - parseo de porcelain y numstat con renombres;
  - memoria;
  - salida de herramientas con líneas y recorte.
- Tests de la app (46): terminal, herramienta en curso, diff clasificado, abrir y cerrar el panel.
- **De punta a punta con Claude real**: el proyecto de la prueba es un repo git. Tras aprobar el Bash:
  - la terminal muestra el comando;
  - "Changes" muestra `potion-e2e-ok.txt` como nuevo en la rama `main`;
  - "Environment" carga;
  - la "Agent screen" muestra la última herramienta.
- **Móvil (Pixel 9)**: las cuatro pestañas de la hoja inferior.

## Hallazgo del entorno
En los Bash de los agentes, `ls` no devuelve nada: la configuración de shell del usuario tiene `alias ls='eza --icons=auto'`, y Claude Code la carga. Los agentes acaban comprobándolo con más comandos (y más permisos). La prueba de punta a punta aprueba los permisos que hagan falta hasta que termina el turno.
