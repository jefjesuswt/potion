# Mascotas animadas en GPUI: evidencia (2026-11-30)

Las pruebas son en vivo, con `verify-potion-desktop`: la app en la pantalla oculta y un hub de demo (`seed --turns`). Todo se leyó con `potion-ctl` y con capturas.

- **Barra lateral** (`barra-lateral-6-fotogramas.png`, 6 fotogramas cada 0,25 s). Entre fotogramas solo cambia la columna de las mascotas.
  - Kai, en `thinking`: ojos arriba y a un lado, con puntitos.
  - Ada y Vera, en `starting`: en cola, porque los 2 huecos de Claude estaban ocupados; ojos de sueño y puntitos de espera.
  - Rex, en `idle`: respira y cambia la mirada.
- **Actividad de un turno real** (Kai: leer `src/app.ts`, `wc -l` con Bash y explicarlo). `mascot_activity` en la cabecera, muestreado cada 0,15 s:
  `thinking → working:running → thinking → writing → thinking → done → idle`
  En `actividad-cabecera-y-barra.png` está cada estado en la cabecera y en la barra lateral, que cambian a la vez. El `Read` fue demasiado rápido para captarlo, y `done` dura alrededor de un segundo.
- **Estado 6:** con preguntas o planes pendientes, Ada y Vera quedaron en `waiting_permission`.

## Encontrado de paso (no son de esta PR)
- `potion-ctl key enter` escribe en el compositor, pero no envía. Hay que usar `ctl click send_btn`.
- Si escribes en una sesión detenida mientras los huecos del runtime están ocupados, el mensaje queda en cola y la app no lo muestra: no hay burbuja ni aviso de «en cola».
