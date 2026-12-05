# 0048 · Icono plano: el slime de 0039 sin peluche, sobre blanco o negro

**Estado:** aceptada · 2026-12-05 · sustituye a [0039](0039-logo-peluche-menta.md)

## Contexto

El peluche 3D de 0039 era simpático, pero no tenía el aire minimalista que se busca. Se probó a redibujarlo a mano en SVG plano (de frente, y luego en tres cuartos). Las proporciones nunca acababan de cuadrar con el 3D:
- los lóbulos de abajo salían iguales o separados;
- los lados salían rectos;
- la coronilla asomaba sobre el ala.

## Decisión

- **Se proyecta, no se redibuja.** El icono sale de la misma escena 3D (geometría, giro de 22°, inclinación, sombrero y cara), pintada en plano. Así la forma es idéntica a la del 3D.
  - Cada material tiene un tono con luz y otro en sombra. La línea entre los dos la dan la luz y las sombras de la escena.
  - El cuerpo lleva además un brillo pequeño donde mira de frente a la luz.
  - No hay pelusa, ni degradados, ni luz de contorno.
- **La cabeza termina bajo el ala.** En plano no asoma nada por encima del sombrero.
- **Colores:**
  - cuerpo menta `#5FD3B0`, sombra `#3BAA8C`, brillo `#A6EED6`;
  - sombrero `#7E6AF0`, sombra `#5B46C9`;
  - ala `#6C57DD` / `#3B2C93`, cinta `#3E2F9A`, estrella `#F4C451`;
  - ojos `#0E3B36`, colorete `#EFA2B2`.
- **Dos fondos:** blanco (`#FFFFFF`) y negro (`#111111`), en cuadrado redondeado.
  - En Android depende del tema del sistema: `drawable/` es blanco y `drawable-night/` negro.
  - El escritorio y la release usan el blanco, porque Linux solo acepta un icono por aplicación.
  - El manual cambia de uno a otro con su tema.

## Archivos

Todo sale de `node design/icon/gen-icon.mjs`, que tarda unos 15 s. La escena está en `design/icon/slime-scene.mjs` (antes `plush-scene.mjs`).

- **Diseño:**
  - `design/icon/potion-icon-512.png` (blanco), que también va en el paquete de la release;
  - `potion-icon-dark-512.png` (negro);
  - `android-preview.png` (claro, oscuro y temático).
- **Escritorio:** `app/desktopApp/.../potion-icon.png` y `gpui/assets/potion-icon.png`.
- **Manual:** `manual/public/potion-icon.png` y `potion-icon-dark.png`.
- **Android:**
  - `mipmap-*/ic_launcher_foreground.png` es la figura con alfa, ya no la escena opaca.
  - `drawable{,-night}/ic_launcher_background.xml` es el fondo.
  - `mipmap-*/ic_launcher_monochrome.png` es la silueta temática.

## Pendiente

- Comprobar en el teléfono que el lanzador cambia de fondo al pasar a tema oscuro. Algunos lanzadores guardan el icono en caché hasta que se reinician.
