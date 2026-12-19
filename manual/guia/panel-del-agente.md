# Panel del agente

A la derecha de cada sesión hay un panel con todo lo que rodea al chat: qué hace el agente, qué ha cambiado, una terminal, un navegador y el entorno. Se abre con los iconos de la barra de la sesión (arriba a la derecha), que cambian el contenido del panel sin mover el chat.

| Icono | Abre |
|---|---|
| Panel | **Agent**: el resumen de la sesión |
| Monitor | **Browser**: el navegador compartido |
| Terminal | **Terminal**: una shell real y las tareas |
| Documento | **Changes**: los archivos cambiados y su diff |
| Capas | **Environment**: carpetas y salud del repo |

En el móvil, el mismo contenido vive en una **hoja inferior** que se abre con el icono de panel de la cabecera del chat.

::: tip
En escritorio puedes cambiar el ancho de la barra lateral y del panel arrastrando su borde.
:::

## Resumen (Agent)

![Pestaña Agent: Now, Environment, Context, Plan, Changes y Tasks](/capturas/escritorio/08-panel-agente.png)

Un vistazo de la sesión, de arriba abajo:

- **Now**: el estado de la sesión y su último mensaje.
- **Environment**: carpeta, rama, modelo y modo de permisos.
- **Context**: tokens usados y porcentaje de la ventana de contexto.
- **Plan**: «No plan yet» o el plan con su estado y versiones («v2 · 2 comments»). Púlsalo para abrir el [documento del plan](./chat#revisar-planes).
- **Changes**: cuántos archivos cambiaron y las líneas (+8 −0). Lleva a la pestaña Changes.
- **Tasks**: cuántas tareas en segundo plano hay en marcha. Lleva a la terminal.

Sin sesión abierta, el panel dice «Open a session to see what its agent is doing.»

## Cambios (Changes)

![Pestaña Changes: rama, archivos cambiados y Pick a file to see its diff](/capturas/escritorio/09-panel-cambios.png)

La rama actual («Branch: main»), la lista de archivos tocados con sus líneas añadidas y quitadas, y «Refresh». Elige un archivo para ver su diff («Pick a file to see its diff.»).

## Terminal y tareas

![Pestaña Terminal con una shell abierta](/capturas/escritorio/10-panel-terminal.png)

Una **shell de verdad** del equipo donde corre el hub, con colores y glifos. Sirve para cualquier cosa, también desde el móvil (`htop`, `vim`, actualizar el sistema…).

- Si cierras el panel y lo vuelves a abrir, retomas **la misma shell**.
- Si escribes `exit`, verás «Shell exited.» y el botón «New shell».
- En el móvil hay una barra de teclas extra (Esc, Tab, Ctrl, flechas). Ctrl queda marcado hasta la siguiente tecla.

**Comandos en segundo plano.** Cuando un agente de Claude deja un comando corriendo en segundo plano, aparece en la barra lateral bajo «Background commands · N running». Toca un comando para ver su salida en vivo; si sigue en marcha, «Stop» lo detiene.

**Salida de un gate.** Desde el chat puedes abrir la salida de un [gate](./tablero#gates-deterministas) en la terminal: aparece encima de la shell.

## Navegador compartido

![Pestaña Browser con about:blank](/capturas/escritorio/11-panel-navegador.png)

Un Chromium real **que comparten el agente y tú**. El agente navega, hace clic y escribe con sus herramientas; tú ves la misma página en vivo y también puedes hacer clic y escribir en ella a la vez.

- Barra con atrás, adelante, recargar y la URL. Escribe una dirección y pulsa Intro para ir.
- Si el agente abre otra página, aparece una fila de pestañas.
- Si el proyecto aún no tiene navegador: «No browser open for this project.» y «Open browser».
- En el móvil, la pestaña «Browser» de la hoja: tocar es hacer clic, arrastrar desplaza, y «Type into the page» escribe en el campo enfocado.

Hay **un navegador por proyecto**. Lo usan las personas con rol worker, coordinador o verificador (las de OpenCode y agy, todavía no). Necesita `chromium` en el `PATH` del hub.

::: warning Páginas anti-bots
Google y DuckDuckGo suelen responder al Chromium del hub con su página «unusual traffic». El agente se para ahí y Potion no la esquiva. Puedes resolverla tú desde el panel, o pedirle al agente que use la [búsqueda web con SearXNG](./ajustes#hub), que es para eso.
:::

## Artefactos

Un **artefacto** es una página HTML que publica un agente (por ejemplo, un informe o una demo). Se versiona: cada publicación nueva es una versión más.

- «Menu → Artifacts» abre la galería («Web pages your agents published») con una tarjeta por artefacto: vista previa, título, versión, proyecto y hace cuánto.
- Al pulsar una, se abre a tamaño completo con «Open in browser» (para abrirla en el navegador de la sesión) y «✕».
- Si el agente publica una versión nueva, el visor y la galería se actualizan solos.
- Sin artefactos: «No artifacts yet».

<div class="pareja">

![Galería de artefactos vacía en escritorio](/capturas/escritorio/24-artefactos.png)

![Galería de artefactos vacía en Android](/capturas/android/10-artefactos.png)

</div>

En el móvil, «Artifacts» es un botón de la barra de arriba de la portada.

::: info Seguridad
Los artefactos se sirven con un enlace firmado y en una caja aislada: la página no puede llamar a la API del hub.
:::

## Entorno y salud del repo

![Pestaña Environment: Repo health y explorador de carpetas](/capturas/escritorio/12-panel-entorno.png)

Dos cosas:

**Repo health.** Mira si el repo de la sesión puede detectar por sí mismo que algo se rompió. Comprueba cinco cosas, solo por nombres de archivo: un harness de gates (`.potion/harness.json`), un linter o formateador, tests, feature maps (`docs/features/`) y CI (`.github/workflows`). Muestra «n/5» y qué falta. «Check» vuelve a mirar.

- Si falta algo, **«Harden repo»** crea en Backlog una tarjeta con el encargo concreto para ese stack («Created … in Backlog»).

**Explorador de carpetas.** Navega por las carpetas del equipo del hub (las que son repos llevan «git») y pulsa **«Open here»** para abrir una sesión nueva de esta persona en esa carpeta. Debajo, «GitHub» lista tus repositorios si los hay.
