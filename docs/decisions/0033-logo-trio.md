# 0033 · Logo nuevo: el trío de mascotas

**Estado:** sustituida por [0038](0038-logo-slime-bruja.md) · 2026-11-24

## Contexto

El icono anterior se parecía demasiado al logo de Grok:
- era la bolita de las mascotas (forma `circle`) en blanco y negro;
- estaba enorme y cortada por el borde;
- tenía ojos de cápsula inclinados.

Probamos un matraz girado en tres cuartos, pero gustó más una propuesta hecha con Gemini, un equipo de tres mascotas, porque cuenta mejor lo que es Potion: un equipo de agentes.

## Decisión

- El icono es el "Trío Juguetón", hecho con formas propias de las mascotas:
  - un slime azul (`azure`, #1F7FE0) a la izquierda;
  - un matraz verde azulado (`teal`, #11968A) al frente, en el centro;
  - un honguito rosa (`orchid`, #D23F94) a la derecha.
- El matraz lleva un contorno del color del fondo que lo separa de los otros dos.
- Fondo blanco en la versión clara y casi negro (#0B0B0B) en la oscura. El lanzador de Android y el escritorio usan la oscura.
- En el monocromo de Android (iconos temáticos), los dos de los lados van más tenues que el matraz del centro.

Lo que lo separa de Grok: son tres siluetas distintas, de color y enteras.

## Archivos

- **Diseño:**
  - `design/icon/potion-icon-{claro,oscuro}.svg`, que son la fuente;
  - sus PNG de 512;
  - `versiones.png` y `android-preview.png`.
- **Android:** `ic_launcher_foreground.xml` e `ic_launcher_monochrome.xml`.
- **Escritorio:** `potion-icon.png`.

## Pendiente

A 48 px los ojos del slime y del honguito se quedan en puntos: hay que mirarlo en el teléfono y, si hace falta, agrandarlos.
