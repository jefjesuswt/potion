# Emparejar el móvil

La app Android es un segundo mando del mismo hub: ves las sesiones, contestas permisos, revisas el tablero y abres una terminal desde el móvil. Para eso tiene que **llegar** al hub por la red y **emparejarse** una vez.

## 1. Haz que el móvil pueda llegar al hub

Por seguridad, el hub escucha por defecto solo en `127.0.0.1`, así que el móvil no lo ve. Elige una de estas vías:

### Tailscale (recomendada)

Con Tailscale en el PC y en el móvil, los dos están en la misma red privada y cifrada, estés donde estés. Pon la IP de Tailscale del PC en `~/.potion/config.yaml` y reinicia el hub:

```yaml
host: 100.x.y.z   # la IP de Tailscale de tu PC
```

### Red local (LAN)

Si el móvil y el PC están en la misma Wi-Fi, puedes escuchar en la IP local del PC (o en `0.0.0.0`, todas las interfaces):

```yaml
host: 0.0.0.0
```

::: warning
Con `0.0.0.0` el hub acepta conexiones de cualquier equipo de tu red (siempre con token o PIN). No lo uses en redes que no controlas, y abre el puerto en el cortafuegos solo para tu red privada.
:::

### Por cable USB, con `adb reverse`

Si tienes las herramientas de Android y el móvil conectado por `adb`, puedes reenviar el puerto sin tocar la red. El hub sigue escuchando solo en `127.0.0.1`:

```bash
adb reverse tcp:7317 tcp:7317
```

Después, en el móvil, la URL del hub es `ws://127.0.0.1:7317/ws`. Es lo que usan las pruebas automáticas de Potion.

::: tip Qué URL enseña el hub
Para el QR, el hub elige la URL más útil para otro dispositivo: primero `push.hubUrl` si lo configuraste, luego el `host` si es una IP concreta, luego la IP de Tailscale y, por último, la IP privada de tu LAN.
:::

## 2. Abre la tarjeta de emparejamiento en el escritorio

En la app de escritorio, ve a **Menu → Settings → Hub**. En «Pair a device» verás:

- el **QR** a la izquierda;
- la **URL** del hub (por ejemplo `ws://192.168.0.122:7419/ws`);
- el **PIN** de 6 dígitos y cuánto le queda («expires in 4 min»);
- el botón **«New PIN»**;
- debajo, un formulario manual («WebSocket URL», «PIN» y «Pair») para emparejar esta misma app con otro hub.

![Ajustes → Hub en escritorio: servicios locales y tarjeta de emparejamiento con QR, URL y PIN](/capturas/escritorio/33-ajustes-hub.png)

<p class="pie">Ajustes → Hub. Arriba, el estado del hub y de SearXNG; abajo, «Pair a device».</p>

El PIN **caduca a los 5 minutos**, sirve **una sola vez** y siempre es del hub actual: la app pide uno nuevo al reconectar o cuando caduca.

## 3. Empareja desde el móvil

Al abrir la app Android sin emparejar verás «Connect to your hub». Tienes dos formas:

**Con el QR.** Pulsa «Scan QR» y apunta a la pantalla del PC. El QR lleva la URL y el acceso, así que no tienes que escribir nada.

**Con URL y PIN.** Escribe la URL del hub en «Hub URL» (por ejemplo `ws://100.x.y.z:7317/ws`) y los 6 dígitos en «6-digit PIN or token», y pulsa «Connect». También acepta el token largo en ese mismo campo.

La app guarda el acceso cifrado en el almacén seguro de Android, así que solo lo haces una vez.

::: tip Un móvil ya emparejado también empareja
Puedes escanear el QR desde otro dispositivo que ya esté emparejado, no solo desde el escritorio.
:::

## Permiso de red local (Android 17)

A partir de Android 17, las apps necesitan permiso para hablar con equipos de tu red local. La primera vez que abras Potion, Android te lo pedirá: **acéptalo**, o la app no podrá llegar al hub por la LAN.

## Si algo no va

| Mensaje | Qué hacer |
|---|---|
| «Invalid or expired PIN.» | El PIN caducó o ya se usó. Pulsa «New PIN» en el escritorio y vuelve a escribirlo. |
| «Too many attempts. Generate a new PIN.» | Tras 5 intentos fallidos seguidos, el hub bloquea el emparejamiento por PIN 5 minutos. Espera y genera uno nuevo. |
| «That QR code is not a valid Potion pairing link.» | No es el QR de Potion. Escanea el de «Pair a device». |
| «The hub rejected the token. Pair again.» | El token guardado ya no vale (por ejemplo, borraste `~/.potion/token`). Empareja de nuevo. |
| «Could not connect to the hub.» | El móvil no llega al hub: revisa `host`, Tailscale o el cortafuegos. |

Más casos en [Solución de problemas](./problemas).
