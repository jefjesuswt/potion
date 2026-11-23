# Segunda pasada: prototipos de Potion

Estás en el mismo proyecto de la primera pasada. El dueño revisó los prototipos y le gustaron mucho. Aplica **solo** estos cambios. Lo demás se queda como está: tokens, textos, pantallas que no se mencionan.

## 1. Mascotas reales y animadas (todas las pantallas)

- Ya existen las mascotas de Potion. El motor es `/home/jeffrey/coding/proyectos/potion/design/mascots/potion-mascots.js`, y la spec viva y su documentación están en `mascots.html` y `PORTING.md`, en esa misma carpeta.
- Copia `potion-mascots.js` a `assets/` del proyecto y úsalo en todas las pantallas, en lugar del sustituto provisional. Lo más simple es la forma declarativa:
  ```html
  <span data-mascot="circle" data-color="teal" data-state="waiting_permission" data-size="40" data-primary></span>
  ```
  Revisa en `PORTING.md` / `potion-mascots.js` los nombres exactos de formas, colores y estados, y la API si hace falta (`PotionMascots.mount`, `scan`).
- **Conserva las formas geométricas** que usaste como sustituto (bolita, cuadradito, triángulo, hexágono…), ahora con las formas "Clásicas" del motor. Mezcla con algunas de las formas "Pociones": por ejemplo, Ada con forma de matraz y estrella, y el resto con las clásicas, a tu criterio.
- El **estado de cada mascota sale del estado de su sesión** en los datos de ejemplo: trabajando, esperando permiso, error, en cola, detenida, hecho. Es el indicador principal.
- Quita todos los avisos de "mascotas provisionales".
- En "Crear persona", el selector muestra las dos familias de formas (Pociones y Clásicas) y los 10 colores del motor.

## 2. Escritorio: estructura de ventana al estilo de Claude Code

La estructura pasa a ser esta:
```
sidebar | barra superior (encima del chat y del panel derecho)
sidebar | chat                      | panel derecho
sidebar | chat                      | panel derecho
```
- **El sidebar ocupa toda la altura**, a la izquierda. La **barra superior** (titlebar) empieza a su derecha y cubre el chat **y** el panel derecho.
- **Las pestañas del panel derecho desaparecen de la columna.** Pasan a ser **solo iconos** en la barra superior, alineados a la derecha, como en Claude Code (`design/references/1.png`–`7.png`): plan/tareas, terminal, diff, navegador o pantalla del agente, archivos, tablero y "más". Cada icono abre o cierra su vista en el panel derecho. El activo se ve marcado. Usa un tooltip con el nombre.
- **A la izquierda de la barra superior queda solo** la mascota pequeña, el nombre de la persona y el título de la sesión (con el selector de sesión como desplegable discreto).
- **Fuera de la barra superior**: el botón "Detener" y "Memoria".
  - Detener pasa al compositor: mientras el agente trabaja, el botón de enviar se convierte en "detener", como en Claude Code.
  - Memoria pasa al panel derecho, a una vista **"Entorno"**, al estilo de `design/references/2.png` y `7.png`, con secciones apiladas:
    - Entorno: equipo, proyecto, rama/worktree;
    - Contexto: % usado con su desglose;
    - Memoria de la persona;
    - Conectores / skills;
    - Salidas / evidencia;
    - Cambios: PRs y ramas;
    - Tareas en segundo plano: sesiones hijas.

  A esa vista se llega con su propio icono en la barra superior.
- **"plan fase 2"** (la sesión) se quita de la cabecera del chat y va al **pie del compositor, a la derecha**, junto a los controles del modelo. Ese pie va alineado a la derecha y bien estilizado, como en Claude Code (ver `design/references/2.png`):
  `Opus 5.5 · Medium ▾` · `Auto ▾` (modos: auto / plan / manual) · anillo de % de contexto.
  Cada uno es un desplegable compacto. El anillo de contexto muestra el % al pasar el ratón.
- **Sidebar de conversaciones/sesiones: sin scroll horizontal.** Corta los textos largos con elipsis y que nada desborde el ancho, a ninguna altura de la lista.

## 3. Arreglos puntuales

- **Tablero (`desktop-tablero.html`)**: el aviso "no puede pasar a verificado" se sale de su contenedor rojo. Tiene que quedar completamente dentro, con su padding, incluido el texto largo y el botón.
- **Móvil, barra "Pantalla de Kai"** (la que abre la hoja inferior; ver `design/references/feedback-mobile-sheet-bar.png`): se ven defectos de fondo y de esquinas redondeadas. Asoman fondos de la tarjeta anterior y los radios no coinciden. Tiene que ser una sola superficie limpia, con su asa, radio superior consistente, fondo opaco y sin bordes dobles. Revisa también la hoja inferior abierta.

## Comprobación antes de terminar

Abre cada pantalla tocada a 1440×900 (escritorio) o 390×844 (móvil), en claro y oscuro. Comprueba:
- que las mascotas se animan y su estado coincide con el de la sesión;
- que no hay scroll horizontal en el sidebar;
- que la barra superior cubre chat y panel derecho;
- que el aviso del tablero queda dentro de su contenedor;
- que la barra de la hoja inferior está limpia;
- que no hay errores en la consola.

Actualiza el índice con una nota de "Cambios de la segunda pasada".
