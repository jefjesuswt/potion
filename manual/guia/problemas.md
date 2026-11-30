# Solución de problemas y FAQ

## El hub

### La app dice «No hub paired» o se queda en «Starting the hub…»

La app de escritorio lanza el hub si no responde. Si no lo consigue:

- Comprueba que `potion-hub` está junto a `potion-gpui` o en tu `PATH` (`install.sh` los deja en `~/.local/bin`), o que `hubCommand` en `~/.potion/config.yaml` es correcto.
- Mira el log: `~/.potion/logs/hub.log`.
- Prueba a lanzarlo tú en una terminal con `potion-hub` y lee el error.

### El hub arranca pero las sesiones fallan

- El hub necesita **`claude` en el `PATH`**. Una app lanzada desde el menú de aplicaciones no hereda el `PATH` de tus archivos rc; por eso `hubCommand` se ejecuta con tu shell de login. Si `claude` está en una ruta rara, ponla en `claudeExecutable`.
- Lo mismo con `opencode` y `agy` para sus personas (`opencodeExecutable`, `agyExecutable`).
- Si `config.yaml` tiene un error, el hub no arranca y el log dice qué línea es inválida.

### Una sesión se queda en cola o no arranca

- Por defecto solo hay **2 sesiones de Claude a la vez**. Si todas trabajan, la nueva espera; si alguna está en reposo, el hub la pausa para dejar hueco.
- Antes de arrancar, el hub exige **2 GB de RAM libre**. Con menos, rechaza la sesión.
- Al pasar el **70 %** de la ventana de 5 horas, la cola se para hasta que confirmes.

### Cierro la app y el hub sigue corriendo

Es a propósito: el móvil y las rutinas dependen de él. Para pararlo: «Settings → Hub» → «Stop».

### SearXNG sale «Not installed»

El hub busca un contenedor de Podman llamado `searxng`. Créalo con Podman (escuchando en `http://127.0.0.1:8888`, o cambia `search.searxngUrl`). Con el hub parado sale «Unknown»: es normal.

## Emparejar

### «Invalid or expired PIN.»

El PIN dura **5 minutos** y sirve **una vez**. Pulsa «New PIN» y vuelve a escribirlo. La app de escritorio renueva el PIN sola al reconectar o al reiniciar el hub, así que el que ves siempre es el del hub actual.

### «Too many attempts. Generate a new PIN.»

Tras 5 PIN fallidos seguidos, el hub bloquea el emparejamiento por PIN **5 minutos**. Espera y genera uno nuevo.

### El móvil no llega al hub

- El hub escucha por defecto solo en `127.0.0.1`. Pon en `host` la IP de Tailscale del PC (o `0.0.0.0` en tu LAN) y reinicia el hub. Ver [Emparejar el móvil](./emparejar).
- Abre el puerto (7317 por defecto) en el cortafuegos del PC, solo para tu red privada.
- Comprueba que el móvil está en Tailscale o en la misma Wi-Fi.
- Por cable: `adb reverse tcp:7317 tcp:7317` y usa `ws://127.0.0.1:7317/ws`.

### Android 17 no conecta por la red local

Desde Android 17, Android pide un **permiso de red local**. Potion lo solicita al abrirse; si lo denegaste, concédelo en los ajustes de la app en Android.

### «Token rejected (unauthorized)» / «The hub rejected the token. Pair again.»

El token guardado ya no vale (por ejemplo, se borró `~/.potion/token` y el hub creó otro). Vuelve a emparejar.

## Chat

### Un agente no avanza

Mira si espera algo de ti: la sesión dirá «Waiting for permission» o «Waiting for your answer», y el menú mostrará «n waiting». Los permisos no caducan: el agente espera hasta que respondas.

### No veo los mensajes nuevos

Si subiste en el chat, la vista no salta. Pulsa «Jump to latest».

### Aprobé un plan y la sesión sigue en «Plan»

Es un fallo conocido: cambia el modo a mano en el pie del compositor.

## Tablero

### No me deja mover una tarjeta

El hub explica el motivo:

- a **Review**, los gates del proyecto tienen que pasar;
- a **Verified**, hace falta un PASS de alguien distinto del autor, con evidencia, y que el código no haya cambiado desde la última pasada verde de los gates;
- a **Done**, solo tú;
- a **Blocked**, hace falta un motivo;
- los saltos fuera del flujo se rechazan.

### Los gates fallan siempre igual y se paran

Tras 3 fallos seguidos de los gates de fin de turno, paran para no quemar turnos. Lee la salida del gate en el detalle de la tarjeta (o ábrela en la terminal desde el chat), arréglalo y vuelve a mover a Review.

### El navegador del agente se queda en una página de «unusual traffic»

Google y DuckDuckGo bloquean el Chromium del hub. Resuélvela tú en el panel o pide al agente que use la búsqueda web (SearXNG).

## FAQ

**¿Potion sube algo a la nube?**
No. El hub corre en tu PC, escucha en tu máquina y en tu red privada, y usa los CLIs oficiales con tu propia cuenta. Lo único externo es lo que tú configures, como ntfy.

**¿Necesito una suscripción de Claude?**
Para las personas con runtime Claude, sí: Potion usa tu Claude Code. Las personas de OpenCode o agy usan su propia cuenta y cuota.

**¿Puedo usarlo con varias personas a la vez?**
Potion es de uso personal: no está pensado para compartir tu cuenta con otros.

**¿Funciona en Windows o macOS?**
El paquete publicado es para Linux x86_64.

**¿Puedo tener el escritorio y el móvil a la vez?**
Sí, los dos contra el mismo hub. Lo que hagas en uno se ve en el otro al momento.

**¿Dónde están mis datos?**
En `~/.potion/` (o `POTION_HOME`). Ver [La carpeta ~/.potion](./instalacion#la-carpeta-potion).
