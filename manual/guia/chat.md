# Chat

El chat es donde hablas con una persona. Ves lo que hace en tiempo real (cada herramienta que usa, cada mensaje) y puedes corregirla sobre la marcha sin esperar a que termine.

## Cómo empezar una sesión

1. Elige una persona en la barra lateral (o en la portada del móvil) y pulsa «New session».
2. Verás «What are we working on?» y debajo, por ejemplo, «Kai · Worker. Same memory as always, fresh context.»: la sesión empieza **sin el contexto** de las anteriores, pero con **la misma memoria**.
3. Elige **dónde** trabaja:
   - una **carpeta reciente** de la lista (la elegida lleva ✓);
   - **«No environment»**: solo chatear, sin proyecto; la sesión se guarda igual;
   - **«Browse folders…»**: abre el selector de carpetas del sistema.
4. Escribe el primer mensaje y envíalo. La sesión arranca en ese momento, en la carpeta elegida.

![Nueva sesión de Kai: carpeta reciente, No environment y Browse folders](/capturas/escritorio/16-nueva-sesion.png)

<p class="pie">Nueva sesión en escritorio. Abajo a la derecha está abierto el menú de modos de permiso.</p>

::: tip
También puedes abrir una sesión en cualquier carpeta desde el panel **Environment**: navega hasta ella y pulsa «Open here». Ver [Panel del agente](./panel-del-agente#entorno-y-salud-del-repo).
:::

## Qué ves en una sesión

<div class="pareja">

![Sesión de Kai en escritorio: comando Bash, respuesta y pie del compositor](/capturas/escritorio/06-chat-kai-a.png)

![La misma sesión en Android](/capturas/android/03-chat-kai.png)

</div>

- **Cabecera**: la persona, el título de la sesión y su estado (por ejemplo «Ready», «Waiting for permission» o «Stopped»). Mientras la sesión está viva, el botón **■** la detiene. A la derecha, los iconos que abren el [panel del agente](./panel-del-agente).
- **Herramientas**: cada uso aparece como una fila, por ejemplo «Bash · git log --oneline», con «OK» y «Show result» para ver la salida.
- **Fin de turno**: una línea como «Turn finished · $0.0111 · 52244 ctx» con el coste del turno y el contexto usado.
- Los títulos de las sesiones se ponen solos a partir de la conversación.

![Otra sesión de Kai leyendo archivos con Read](/capturas/escritorio/07-chat-kai-b.png)

## El compositor

El campo de abajo dice «Message… (@ file, / command)». Intro envía; **Mayús+Intro** hace un salto de línea.

### Escribir mientras el agente trabaja

Si la persona está en mitad de un turno, tienes dos formas de mandar un mensaje:

| Opción | Qué hace |
|---|---|
| **«Send now (steer)»** | El agente lo lee **en el mismo turno**, en cuanto termina la herramienta en curso. Sirve para corregir el rumbo («no toques ese archivo», «usa la otra API»). |
| **«Send when the turn ends»** | Se encola y abre un turno nuevo cuando acaba el actual. |

En el móvil, el campo cambia a «Message Vera to steer…» y avisa «Vera is working · your message joins the current turn».

### Interrumpir

El botón rojo **■** del compositor corta lo que está haciendo el agente al momento. La sesión sigue viva y puedes escribirle otra cosa.

::: info Detener frente a interrumpir
Interrumpir corta el turno actual. Detener (■ de la cabecera) cierra la sesión; se conserva y se reanuda al escribirle («Message to resume the session…» en el móvil).
:::

### Mencionar archivos con `@`

Escribe `@` y parte de un nombre (por ejemplo `@log`): aparecen archivos y carpetas de la carpeta de la sesión. Muévete con ↑/↓, elige con Intro o Tab, cierra con Esc. Si eliges una carpeta, la búsqueda sigue dentro.

### Comandos con `/`

Al principio del mensaje, `/` sugiere los comandos de la persona con su descripción:

- **Claude**: los de `.claude/commands`, las skills, `/compact` y `/clear`;
- **OpenCode**: los de `.opencode/command(s)` y sus skills;
- **agy**: los workflows de `.agent/workflows`.

## El pie: entorno, modelo y modo

Debajo del compositor:

- **A la izquierda, dónde trabaja la sesión**: la carpeta (icono de carpeta), la rama de git y, si es el worktree de una tarjeta, el icono de worktree. Una sesión sin entorno dice «No environment» en gris. La rama se actualiza al terminar cada turno (por ejemplo, si el agente creó una rama nueva). En el móvil y en ventanas estrechas solo se ven los iconos: mantén pulsado (o pasa el ratón) para ver el nombre.
- **A la derecha**: el modelo y el esfuerzo (por ejemplo «Haiku 5.5 Medium»), el modo de permisos y el contexto usado («26% ctx»).

### Cambiar el modelo y el esfuerzo

Pulsa el modelo. El menú lista los modelos del runtime de la persona; el elegido lleva ✓. El cambio se aplica a esa sesión.

![Menú de modelos en el pie del compositor](/capturas/escritorio/13-menu-modelo.png)

Con personas de OpenCode el menú agrupa los modelos por proveedor, pone el esfuerzo arriba y se abre ya desplazado hasta el modelo elegido, porque pueden ser decenas.

### Modos de permiso

Pulsa el modo para cambiarlo en esa sesión:

![Menú de modos de permiso: Auto, Manual, Accept edits y Plan](/capturas/escritorio/14-menu-permisos.png)

| Modo | Qué hace |
|---|---|
| **Auto** | «Decides by itself and asks before anything risky». |
| **Manual** | «Asks before every action». Es el modo por defecto. |
| **Accept edits** | «Edits files without asking». |
| **Plan** | «Proposes a plan before touching anything». El plan llega como documento revisable (abajo). |

El modo con el que arranca cada persona se fija en su ficha o en la página **Permissions**.

En personas de OpenCode, el modo elige el agente de OpenCode: «Build» (el suyo), «Plan» (solo lectura) o «Auto». OpenCode no publica los límites de su plan, así que el anillo de uso muestra el contexto de la sesión y, al pulsarlo, los tokens y el coste de las últimas 5 horas y 7 días.

## Permisos

Cuando un agente quiere hacer algo que su modo no permite, se para y te pide permiso con una tarjeta en el chat, por ejemplo «Kai wants to use Bash» con el comando. Tienes tres botones:

- **Allow**: esta vez sí.
- **Always**: sí, y el hub lo recordará como regla para no volver a preguntar.
- **Deny**: no.

Si la petición es arriesgada, el botón principal es **Deny**, lo seguro.

::: warning Los permisos no caducan
Un agente que espera permiso espera indefinidamente: el hub nunca aprueba solo. Mientras tanto, la sesión sale como «Waiting for permission» y el menú muestra «1 waiting».
:::

### La página Permissions

«Menu → Permissions» reúne todo lo que te espera:

- **Waiting for you**: permisos pendientes de cualquier sesión.
- **Questions waiting**: preguntas sin contestar, con «Answer» para ir a ellas.
- **Default mode per persona**: el modo con el que empieza cada persona («New sessions start in this mode. You can change it per session from the chat.»).
- **Remembered rules**: las respuestas «Always allow» se convierten en reglas que el hub aplica solo. Revisarlas y revocarlas desde la app llegará pronto («Soon»).

<div class="pareja">

![Página Permissions en escritorio](/capturas/escritorio/22-permisos.png)

![Página Permissions en Android](/capturas/android/05-permisos.png)

</div>

## Preguntas del agente

A veces un agente necesita que decidas algo antes de seguir. En vez de adivinar, te pregunta con un **formulario** dentro del chat («Vera has questions for you», «Waiting for your answer»):

- Cada pregunta puede ser de **una opción** (círculos) o **varias** (casillas), y siempre tiene una última opción **«Other»** con una nota para escribir tu propia respuesta.
- Puede haber **grupos** (etiqueta en mayúsculas), preguntas **clave** (con ★), una opción **«Recommended»** ya marcada, preguntas **abiertas** (solo «Your answer») y preguntas ya **«Decided»**.
- Pulsa **«Send answers»** para mandar todas a la vez. La tarjeta queda en el chat como registro («Answered»).

<div class="pareja">

![Pregunta de Vera en escritorio con opciones Android, Escritorio y Other](/capturas/escritorio/05-chat-pregunta-vera.png)

![La misma pregunta en Android](/capturas/android/02-chat-pregunta.png)

</div>

Las preguntas sobreviven a cerrar la app. Si el agente las hizo con la herramienta `clarify` del hub, sobreviven incluso a un reinicio del hub: al contestarlas, la respuesta le llega a la sesión y la reanuda. Si la sesión se detiene, salen como «Expired».

::: tip Dónde encontrarlas
La fila de la sesión dice «Waiting for your answer (1)», el menú muestra «1 waiting» y la página Permissions las lista en «Questions waiting».
:::

## Revisar planes

Con el modo **Plan**, el agente investiga y propone un plan antes de tocar nada. Cuando lo termina, en vez de un permiso genérico aparece una tarjeta **«Plan ready for review»** con «Review plan». El plan se abre en el panel derecho (pestaña Agent; en el móvil, la hoja inferior) con el chat al lado.

<div class="pareja">

![Plan de Ada en el chat de escritorio](/capturas/escritorio/04-chat-plan-ada.png)

![Plan de Ada en Android](/capturas/android/04-chat-plan.png)

</div>

En el documento del plan puedes:

- **Comentar un bloque**: pasa el ratón por un párrafo o paso y pulsa «Comment» (en el móvil, toca el bloque). El comentario queda debajo, marcado «Not sent yet» hasta que lo mandes.
- **Editarlo tú**: «Edit» abre el markdown y «Save as new version» crea una versión nueva tuya.
- **Comparar versiones**: «Compare with v1» muestra las líneas añadidas y quitadas.
- **Decidir**:
  - **«Request changes (N)»** manda al agente cada bloque comentado citado con tu comentario. El agente revisa y presenta la versión siguiente (v2, v3…); los comentarios anteriores quedan bajo «From v1».
  - **«Approve»** aprueba la última versión (si es tuya, con tu texto) y el agente sale del modo plan a trabajar.

Cada versión se guarda también en el proyecto, en `.potion/plans/<sesión>-vN.md`. Si detienes la sesión mientras espera, el plan queda «Expired».

## Auto-scroll

Si estás al final del chat, los mensajes nuevos lo mantienen abajo. Si subes a leer, la vista no salta, y aparece **«Jump to latest»** para volver al final.

## Colas y pausas

Si no hay hueco para otra sesión de Claude (2 a la vez por defecto), el hub **pausa** la sesión que lleva más tiempo en reposo y avisa; se reanuda sola al escribirle. Si todas están trabajando, la nueva queda **en cola** y arranca cuando hay hueco. Ver [Cuota y recursos](./instalacion#cuota-y-recursos).
