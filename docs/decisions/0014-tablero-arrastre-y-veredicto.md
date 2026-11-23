# 0014 — Tablero: arrastrar, veredicto desde la app y `.tsv` como tabla

- **Fecha**: 2026-11-23
- **Estado**: aceptado

## Contexto
La 0013 dejó fuera del tablero:
- arrastrar y soltar entre columnas;
- dar un veredicto desde la app;
- «Pedir nueva verificación»;
- ver el `.tsv` como tabla.

Los cuatro están en los prototipos `desktop-tablero.html` y `desktop-evidencia.html`.

## Decisión
- **Sin cambios en el hub ni en el protocolo.**
  - `verdict.submit` ya aceptaba al humano como actor. Un PASS tuyo cuenta como «de otra sesión», así que la tarjeta pasa a Verified.
  - Pedir otra verificación es un `session.send` (modo `queue`) a la sesión que dio el último FAIL o BLOCKED. El mensaje lleva punteros: el id de la tarjeta y sus evidencias. Si esa sesión ya no está viva, el hub responde `not_live` y el snackbar lo cuenta.
- **Arrastrar** (`ui/board/CardDrag.kt`):
  - Cada columna registra sus límites; al soltar, el destino es la columna que hay bajo el puntero.
  - Soltar llama al mismo `move` que «Move to…»: pide el motivo si es Blocked y muestra el rechazo del hub si lo hay (`needs_pass`, `transition`…).
  - Lo que se mueve es una copia en una capa sobre el tablero, sin semántica para no duplicar la tarjeta. La tarjeta original no puede salir de su columna: el `verticalScroll` la recorta (solo deja unos 30 dp de margen a los lados).
  - En escritorio se arrastra directamente. En el móvil hay que mantener pulsado (`detectDragGesturesAfterLongPress`) para no pelear con el scroll del tablero.
  - «Move to…» sigue en el detalle, como alternativa accesible.
- **Veredicto** (en el visor, junto al archivo que miras): PASS, FAIL o BLOCKED. Cada uno pide el motivo y se basa en el archivo elegido.
  - El diálogo de motivo es uno solo (`ReasonDialog`) para bloquear y para los veredictos.
  - Se ofrece mientras la tarjeta está en marcha: In progress, Review, Verified o Blocked.
- **`.tsv`**: `EvidenceView.Table` y `TsvTable`. La primera fila es la cabecera, las filas cortas se rellenan y cada columna toma el ancho de su texto más largo (con tope), con scroll en los dos ejes.
- **Sigue fuera**:
  - «antes/después» lado a lado y las marcas en el video;
  - la última captura en la «Agent screen».

## Verificación
- **`UiLogicTest`**:
  - `parseTsv`;
  - a quién se pide la nueva verificación: el último veredicto manda, y a ti no se te pide;
  - en qué estados se ofrece el veredicto;
  - el destino al soltar: en su columna o fuera de todas, nada.
- **`BoardDragTest`** (Compose, sin hub):
  - arrastrar con el ratón a otra columna pide el movimiento;
  - moverla y soltarla en su sitio no pide nada.
  - El primer intento falló porque el test hacía `press()` sin mover antes el ratón a la tarjeta, así que el gesto no empezaba.
- **De punta a punta** (`app/scripts/e2e-board.sh`, hub real y sin Claude):
  - arrastrar Ready → In progress, con una captura a mitad de arrastre;
  - `decisions.tsv` como tabla;
  - tu PASS sobre `login-after.png` lleva la tarjeta a Verified.
  - Capturas en `app/desktopApp/build/e2e-board/`.
- **No se probó de punta a punta**:
  - «Ask … to verify again»: necesita un veredicto dado por una sesión, y sin Claude no hay sesiones (la siembra actúa como humano). La cubre el test de lógica.
  - el arrastre con pulsación larga en el móvil.
