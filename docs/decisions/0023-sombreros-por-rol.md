# 0023 — Sombreros por rol

- **Fecha**: 2026-11-23
- **Estado**: aceptado (motor, banco de pruebas y en todas las mascotas de persona de la app)

## Contexto
El dueño propuso vestir a las mascotas según su rol: ropa o sombreros. Se probaron las dos cosas sobre 8 formas (`docs/evidence/mascotas/sombreros.png`):
- **Ropa** (pajarita, corbata y bufanda): no funciona. El cuerpo entero es la cabeza, así que no hay cuello. La pajarita casi no se ve, la corbata parece una babita y la bufanda corta el cuerpo.
- **Sombreros**: se reconocen por su silueta hasta a 28 dp.

## Decisión
- **Un sombrero por rol**, en `PersonaLooks`:

  | Rol | Sombrero |
  |---|---|
  | coordinador | gorra de capitán (la estrella sigue en su sitio) |
  | worker | casco de obra |
  | verificador | gorra de detective |
  | revisor | birrete |

  Los roles propios van sin sombrero. Quedan disponibles también la corona, el sombrero de mago y el gorro de lana.
- **`MascotOutfit(hat, neck)`** entra en `Mascot(...)` como parámetro opcional.
  - Cada accesorio es una lista de capas SVG en su propio espacio de 40 de ancho (`OutfitArt`).
  - Las prendas del cuello se quedan en el motor y en el banco de pruebas, pero la app no las usa.
- **Dónde se apoya el sombrero se mide, no se apunta a mano** (`OutfitAnchors`):
  - Se busca, fila a fila, el ancho real de la parte de arriba del cuerpo, intersecando el trazo con una franja.
  - El ala se apoya donde el cuerpo alcanza 34 de ancho, o en la fila más ancha de los 16 primeros.
  - Nunca baja a menos de 17 de los ojos.
  - El tamaño es 1,3 × ese ancho, entre 32 y 56.
  - Así sirve para las 18 formas y para las que vengan. Se calcula una vez por forma.
- **Va con la cabeza.**
  - El sombrero salta, se aplasta, se ladea y gira con el cuerpo.
  - Al girar apenas se corre, porque está en lo alto, y de espaldas se sigue viendo.
  - Se pinta encima de la cara.
- **`PersonaMascot(look, …)`** pinta la mascota de una persona con su forma, su color y su sombrero.
  - Sustituye a las ~25 llamadas que repetían `Mascot(look.shape, look.color, …)`.
  - La mirada se llama `gaze`, porque `look` ya es el aspecto de la persona.

## Consecuencias
- Cambiar el sombrero de un rol es una línea en `PersonaLooks`.
- Pendiente:
  - que cada persona elija el suyo (campo `hat` en `persona.yaml` y selector en el editor);
  - que el sombrero salga volando al recibir un golpe en las peleas.
- El motor web de los prototipos no tiene sombreros.
