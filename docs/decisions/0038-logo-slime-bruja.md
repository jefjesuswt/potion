# 0038 · Logo nuevo: slime con sombrero de bruja

**Estado:** sustituida por [0039](0039-logo-peluche-menta.md) · 2026-11-26 · sustituía a [0033](0033-logo-trio.md)

## Contexto

El trío de mascotas de 0033 no terminaba de gustar. Se probaron, por este orden:
- el trío girado en tres cuartos;
- un matraz solo, plano;
- un matraz con volumen sobre un fondo degradado.

Ninguno convenció. La referencia que sí gustó es el estilo de "Dots": un personaje blandito con volumen, un accesorio, ojos cerrados y un fondo oscuro con color.

## Decisión

- **Personaje:** el slime de la app (`MascotShapes.slime`) en rosa (cuerpo `#E2479F`).
  - Tiene volumen: degradado, sombra interna, brillo difuso, pelusa en el borde y sombra en el suelo.
  - Ojos cerrados (‿) y coloretes.
- **Pose:** girado 30° y con la cabeza inclinada 9°, con la misma cuenta de giro que `MascotPainter.drawHead`.
- **Accesorio:** el sombrero `Wizard` de `OutfitArt`.
  - Es más ancho que en la app, para tapar la coronilla girada.
  - El cuerpo se corta en la línea del ala para que no asome nada por encima.
  - La gorra de capitán se descartó porque su visera parecía flotar.
- **Fondo:** degradado ciruela (`#4B1452` → `#16061C`) con un brillo rosa detrás.
- **Una sola versión, la oscura.** Las versiones clara y oscura de 0033 desaparecen.

## Archivos

Todo sale de `design/icon/gen-icon.mjs`, que pinta los PNG con Edge sin ventana: `node design/icon/gen-icon.mjs`.

- **Diseño:** `design/icon/potion-icon.svg`, `potion-icon-512.png` y `android-preview.png`.
- **Escritorio:** `potion-icon.png`.
- **Android:**
  - Fondo vectorial: `drawable/ic_launcher_background.xml`.
  - Personaje en PNG por densidad: `mipmap-*/ic_launcher_foreground.png`. Va en PNG porque la pelusa y los difuminados son filtros SVG, y un vector no los admite.
  - Silueta temática: `drawable/ic_launcher_monochrome.xml`. Es el cuerpo con los ojos recortados, más el sombrero separado por una franja libre.

## Pendiente

- Verlo en el teléfono a tamaño real.
- Gradle no arrancaba en la sesión que hizo el cambio (`Unable to establish loopback connection`). Los recursos se validaron con `aapt2 compile` y `link` contra `android-36`, pero no con un build completo.
