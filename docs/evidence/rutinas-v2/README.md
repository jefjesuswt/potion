# Rutinas v2: evidencia de escritorio (GPUI)

Prueba en la app real del 2026-12-02, sobre un hub aislado (`skills/verify-potion-desktop`).

## Qué se probó

- **Lista de tarjetas** en modo oscuro y en modo claro (01, 03, 04). Cada tarjeta muestra:
  - quién la corre;
  - el horario en palabras, con su cron y su zona horaria;
  - la próxima corrida;
  - qué hace;
  - qué puede tocar;
  - las últimas diez corridas.
- **Comandos permitidos, en vivo.** La rutina «Estado del repo» permite `git status` y `git log`. Al pulsar Run now, el agente:
  - ejecutó los dos sin preguntar;
  - vio rechazado `git push`, y también el comando compuesto que lo incluía.

  Su resumen lo cuenta tal cual (02, 03).
- **Editor** por secciones: Basics, Schedule, What it does, Access y «Missed runs and result» (05, 06).
- **Rutina nueva creada desde la interfaz** (07, 08): cada 60 minutos, persona Vera, comando `ls` y web activada. El hub la guardó con esos campos.

## Qué se corrigió tras las primeras capturas (01 y 02 son el «antes»)

- Una tarjeta sola en la última fila ya no se estira a todo el ancho, y las tarjetas de una misma fila tienen la misma altura.
- El pie de la tarjeta ya no corta la última corrida: la línea va arriba y los botones debajo.
- En el bloque Trigger, «Schedule» repetía el título de al lado; ahora dice «On schedule, or by hand».
- Con zona horaria, la próxima corrida se muestra en tu hora y lo indica: «Next tomorrow at 03:30 · your time».
- Sin cron ni zona horaria ya no queda una línea vacía.
- Historial:
  - el título dice de qué rutina es;
  - el resumen se ve entero y con formato (markdown), en vez de una línea de markdown en crudo.
- **Editor:** Save y Cancel no se veían en una ventana normal, porque quedaban bajo el formulario y la columna no se desplazaba.
  - Ahora van fijos en una barra abajo, como en el editor de personas, y la columna se desplaza.
  - Test de regresión: `routine_editor_keeps_save_in_view_in_a_short_window`. Falla con el diseño anterior (Save en y=1304 en una ventana de 700) y pasa con el nuevo.
- El editor ya no tiene el interruptor «Enabled» (09): una rutina nueva nace activa (probado: el hub la guarda con `enabled: true`) y se pausa o reanuda desde el interruptor de su tarjeta.

## Android (emulador, 2026-12-02)

- **Lista (10):** la misma tarjeta que en escritorio, en una columna, con Schedule y Trigger apilados.
- **Run now en «Estado del repo» (11):** pastilla «Running», barrita azul y la mascota trabajando. La rutina terminó bien: el agente corrió `git status` y `git log` sin preguntar.
- **Historial (12):** sale justo debajo de su tarjeta, con estado, disparador, duración y resumen.
- **Editor (13, 14):** hoja por secciones, sin interruptor de activa, y Save fijo abajo.
- **Rutina nueva desde el móvil (15):** cada hora, persona Rex, comando `ls` y web activada. El hub la guardó con `enabled: true`.
- **Arreglado tras las primeras capturas:**
  - los interruptores apagados casi no se veían; ahora usan `PotionSwitch`, con los colores del tema;
  - «Read files» y «No edits» no tenían fondo;
  - el historial salía al final de la lista;
  - el error del hub quedaba arriba, fuera de la vista al pulsar Save;
  - las etiquetas de prueba de las hojas no llegaban a uiautomator (`exposeTestTags`).
