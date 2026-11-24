# 0022 — Mascotas expresivas: caras, cabeza en 3 ejes, acciones y escenas de dos

- **Fecha**: 2026-11-23
- **Estado**: aceptado (motor, banco de pruebas y conectado a chat, permisos, editor de personas y debates)

## Contexto
Las mascotas ya respiraban, parpadeaban y giraban un poco (*yaw* fingido, PR #16), pero tenían pocas caras: abiertos, cerrados, ^ ^ y > <. El dueño pidió que fueran tan expresivas como las de Grok Bot: enfadarse, reírse, saltar, pelearse entre ellas y mirar en cualquier dirección girando la cabeza en x, y y z.

## Decisión
Todo vive en `app/ui/.../mascot` y entra en `Mascot(...)` como parámetros opcionales, así que las pantallas que ya lo usan no cambian:

- **Caras** (`MascotExpression`, `MascotFaces`):
  - Neutral, Happy, Laugh, Angry, Sad, Surprised, Skeptical, Sleepy, Focused, Wink, Dizzy, Closed y Squeezed.
  - Cada ojo es el óvalo de siempre recortado por un **párpado de arriba**, que baja (`lid`) y se inclina (`tilt`: hacia la nariz es enfado, hacia fuera es pena), y por uno **de abajo** (`bottom`, la sonrisa de mejillas), con su tamaño.
  - También puede ser un **glifo**: ‿, ^, > < o X.
  - Como todo son números, una cara se funde con otra (180 ms) y los glifos aparecen y desaparecen con un fundido (140 ms).
  - El estado sigue poniendo su cara; `expression` la fuerza.
- **Ojos un 30 % más grandes** (`EYE_SIZE`) que en el motor web. Con los ojos originales, enfado, pena y escepticismo no se distinguían a tamaño de lista. Comparación en `docs/evidence/mascotas/ojos-comparacion.png`.
- **Cabeza en 3 ejes** (fingida en 2D):
  - **yaw**: el cuerpo se estrecha poco, como una bola (35 % como mucho). La cara se corre hacia donde mira, con un tope para que los ojos no se salgan del cuerpo, y se aplana. De espaldas (|yaw| > 90°) no se ve la cara.
  - **pitch**: la cara sube o baja y se aplana; el cuerpo se aplasta un poco.
  - **roll**: es la `r` de las transformaciones de siempre; la mascota entera se ladea.
- **Mirada en 2D**:
  - Al mirar sola, la mascota elige un punto al azar en cualquier dirección (antes, solo izquierda o derecha).
  - `look` la fija; entonces se apaga el vaivén del reposo, para que mire de verdad hacia ahí.
  - La cabeza acompaña a los ojos: hasta 30° a los lados y 22° arriba o abajo.
- **Acciones** (`MascotAction`, una vez; `cue` con un id que, al cambiar, las repite):
  - **Movimiento**: Jump, Bounce, Nod, ShakeHead, Spin, LookAround.
  - **Emoción**: Laugh, Angry, Sigh, Celebrate, Faint.
  - **Combate**: Lunge (ataque), Hit (golpe recibido).
  - Cada una mueve todo el cuerpo, la cabeza (giro y cabeceo) y la inclinación, con fotogramas clave. Cambia de cara en su momento y saca **efectos** (`MascotEffect`): choque, vena de enfado, estrellitas de mareo y destellos.
  - `toward` es siempre "hacia la otra": un ataque se lanza hacia ese lado; un golpe viene de ese lado y la empuja al contrario.
- **En reposo**, cada 14–38 s, la mascota hace algo por su cuenta: mirar alrededor (55 %), un rebote (25 %) o asentir (20 %).
- **Escenas de dos** (`MascotDuoScene`, `MascotDuo`):
  - **Fight**: se miran enfadadas, atacan por turnos, y el golpe empieza justo cuando llega el ataque.
  - **LaughAt**: una se ríe y la otra se enfada.
  - **Argue**: discuten.
  - Las dos se colocan algo solapadas, para que el ataque llegue a tocar a la otra.
- **Movimiento reducido**: una acción cambia la cara, pero no mueve el cuerpo ni saca efectos.
- **Banco de pruebas** (`MascotPlayground`, con `./gradlew :desktopApp:runMascots`): una mascota grande que sigue al ratón con la mirada, botones para cada cara y acción, y las escenas de dos.

## Verificación
- 8 tests nuevos (`MascotExpressivenessTest`):
  - párpados de enfado y de pena;
  - acciones reflejadas según el lado;
  - caras y efectos en su momento;
  - el golpe de la pelea llega justo después del ataque;
  - repetir con otro id;
  - movimiento reducido;
  - mirada fijada sin vaivén;
  - cara forzada.
- Los 53 tests de `ui` en verde.
- Renders (`MascotExpressionRender`, con `-Dmascot.render=true`) en `docs/evidence/mascotas/`: caras por forma, giros de cabeza, un GIF con las 13 acciones, un GIF de la pelea y el banco de pruebas.

## Conexión con la app (`MascotReactions.kt`)
- **Chat** (`ChatHeader`, `ChatScreen`): celebran al acabar un turno (`Celebrate`), se concentran trabajando (`Focused`), saltan sorprendidas al pedir permiso (`Jump` + `Surprised`), se enfadan ante un error (`Angry`) y suspiran al interrumpir (`Sigh`).
- **Permisos** (`PermissionCard`): cara `Surprised` y salto al aparecer la tarjeta.
- **Debates** (`DebateScreen`): escenario (`DebateStage`) donde los participantes se miran entre sí, debaten/niegan con la cabeza en cada turno, suspiran si pasan y celebran al cerrar por consenso.
- **Editor de personas** (`PersonaEditor`): la mascota grande sigue al puntero en 3D y rebota (`Bounce`) al cambiar forma o color.

## Pendiente
- **El motor web** (`design/mascots/potion-mascots.js`) ya no es 1:1 con el de Compose (le faltan el giro de PR #16 y todo esto). El de Compose es el que usa la app.
