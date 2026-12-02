# Mascotas con actividad en Android: evidencia en el emulador

Prueba en `emulator-5556` del 2026-12-02, con un hub aislado (`skills/verify-potion-android`) y turnos reales de Sonnet.

## Qué se vio

- **Portada (01).** Arriba, todas las mascotas duermen; ya era así en `main`. Lo que hace cada una se ve en la lista de sesiones.
- **Pensando (02).** Kai pasa a `thinking` en la cabecera y en la fila «Kai is thinking…».
- **Pide permiso (03).** La fila de la sesión muestra la mascota con «!» y «Waiting for permission», y aparece el aviso «Permissions · 1 waiting».
- **Turno completo, segundo a segundo (04).** Fotogramas de la grabación (`turno-*.mp4`, que no se sube al repo). La mascota de la cabecera pasa por:
  1. trabajando;
  2. pidiendo permiso, con «!»;
  3. trabajando de nuevo al aprobar;
  4. el saltito de Done, con ojos felices;
  5. reposo.

## Arreglado en esta pasada

- **Cabecera del chat (05).** Mientras se pedía permiso, el estado «Waiting for permission» ocupaba todo el sitio y el título de la sesión desaparecía («Kai / ⌄»).
  - Ahora el estado va en una línea, con tope de 72 dp y elipsis, así que el título sigue a la vista.
  - Test: `ChatHeaderNarrowTest`, con una cabecera de 390 dp de ancho.
  - El fallo ya existía antes de esta PR.

## Notas

- `adb shell input text` pierde caracteres cuando escribe una frase larga de golpe; palabra a palabra llega entera. Es un problema del script de pruebas, no de la app.
