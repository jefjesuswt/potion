# 0039 · Logo nuevo: slime de peluche menta en 3D

**Estado:** sustituida por [0048](0048-icono-plano.md) · 2026-12-05 · sustituía a [0038](0038-logo-slime-bruja.md)

## Contexto

El slime de 0038 se dibujaba en SVG, con filtros para la pelusa y los difuminados. Se veía plano y de poca calidad. Se probaron dos caminos más:
- una versión flat;
- una bola 3D con ojos de píldora, que se parecía demasiado al bot de Grok.

La referencia que gustó sigue siendo Dots: un peluche 3D con un accesorio, ojos cerrados y un fondo oscuro con brillo. De los colores probados (orchid, menta y naranja) se eligió el menta.

## Decisión

- **Personaje:** el slime de la app (`MascotShapes.slime`) modelado en 3D: cabeza redonda, base ancha y tres gotas abajo.
  - Es de peluche menta (`#5FD3B0`), con pelusa en la superficie y en el contorno, y brillo de terciopelo.
  - Ojos cerrados (‿), boca pequeña y colorete.
  - Está girado 22° hacia la derecha e inclinado 6°.
- **Accesorio:** sombrero de bruja de fieltro morado, con cinta, estrella dorada y la punta doblada hacia atrás.
- **Fondo:** verde azulado oscuro plano (`#0C3A3B`), sin degradado ni brillo detrás del personaje (2026-11-26: más plano; el personaje sigue en 3D).
- **Render:** es una escena 3D de verdad, no un vector. Se renderiza con trazado de rayos sobre funciones de distancia (SDF), con sombra suave, oclusión, luz de contorno y supersampling. No usa dependencias ni navegador.

## Archivos

Todo sale de `node design/icon/gen-icon.mjs`, que tarda unos 10 s. La escena está en `design/icon/plush-scene.mjs`, y el generador reparte las filas entre los núcleos y escribe los PNG.

- **Diseño:** `design/icon/potion-icon-512.png` y `android-preview.png`, que muestra el lanzador en color y el temático.
- **Escritorio:** `potion-icon.png`.
- **Android:**
  - `mipmap-*/ic_launcher_foreground.png` lleva la escena entera y opaca en los 108 dp. La cámara está abierta para que el personaje quepa en el círculo visible.
  - `drawable/ic_launcher_background.xml` es un color sólido, que solo se ve si el lanzador desplaza el primer plano.
  - `mipmap-*/ic_launcher_monochrome.png` es la silueta en blanco con alfa. Lleva los ojos y la boca recortados y una franja libre bajo el ala.
- **Fuera:** desaparecen `potion-icon.svg` y el monocromo vectorial.

## Pendiente

- Verlo en el teléfono a tamaño real, en color y con iconos temáticos.
