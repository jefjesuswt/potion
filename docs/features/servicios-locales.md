# Servicios locales: hub y SearXNG

## Propósito
En el escritorio, Potion levanta solo lo que necesita y deja controlarlo desde Ajustes. Cerrar la app no apaga nada, porque el móvil y las rutinas dependen del hub.

## Arranque
1. **La app de escritorio (GPUI) levanta el hub.** Al abrir, si el hub local no responde y `~/.potion/config.yaml` tiene `hubCommand`, la app lo lanza como proceso independiente: no es hijo de la app y sobrevive cuando la cierras. Su salida va a `~/.potion/logs/hub.log`. Mientras arranca, la app muestra «Starting the hub…». Sin `hubCommand`, la app usa el binario `potion-hub` que viene en el paquete, junto a su ejecutable, o el primero que haya en el PATH. Sin ninguno de los dos, no lanza nada.
2. **Primera vez, sin emparejar.** Si todavía no hay endpoint guardado (paquete recién instalado, sin `~/.potion/token`), la app también lanza el hub, espera a que escuche (hasta 20 s) y se conecta con el token que el hub acaba de crear.

En adelante, «comando del hub» es `hubCommand` o, si falta, ese `potion-hub`. Los botones Start/Restart/Stop usan el mismo.
2. **El hub levanta SearXNG.** Ver «Arranque de SearXNG» en la tarea de `web_search`.

## Ajustes → Hub (estado y control)
Una sección «Local services» con dos filas, cada una con su estado como pastilla: Running, Stopped, Starting o Not installed.

- **Hub.** Muestra la versión y el puerto.
  - Botones «Restart» y «Stop». Solo aparecen si el hub es local (127.0.0.1) y hay `hubCommand`.
  - «Stop» pide al hub `hub.shutdown`; el hub contesta y luego sale.
  - «Restart» hace `hub.shutdown`, espera a que el puerto se libere y lanza `hubCommand` otra vez. La app se reconecta sola, como hace hoy al perder la conexión.
  - Con el hub parado, la fila ofrece «Start», que lanza `hubCommand`.
- **SearXNG.** Muestra la URL.
  - Botones «Start», «Stop» y «Restart». Los ejecuta el hub con `podman start/stop/restart searxng`, mediante la petición `search.control { action: "start" | "stop" | "restart" }`.
  - El estado viene de `search.status`, que devuelve `{ url, state: "running" | "stopped" | "not_installed", autostart }`.
  - El móvil ve el estado y también puede usar estos botones, porque los ejecuta el hub (Android: `app/ui/.../settings/SearchServiceRow.kt`, test `SearchServiceRowTest`).

## Emparejar un dispositivo (GPUI)
- **Distribución.** El QR va a la izquierda. A su derecha, en columna:
  - la URL;
  - el PIN destacado (con peso medio, mismo tamaño que el resto: ver «Tipografía» en `componentes.md`);
  - «expires in N min»;
  - «New PIN».

  Debajo, a todo el ancho, el formulario manual (WebSocket URL, PIN, «Pair»). La tarjeta no deja un hueco vacío a la derecha del QR.
- **El PIN siempre es del hub actual.** Al reconectar con el hub (por ejemplo tras «Restart»), y cuando el PIN caduca, la app pide uno nuevo (`pairing_pin` cambia). Nunca muestra un PIN que el hub ya no acepta.
- **Versión.** La fila del hub muestra la versión de Potion («Potion 0.1.0 · :7418», de `welcome.potionVersion`). La del protocolo va en su tooltip. Sin `potionVersion` (hub viejo), «v<hubVersion>» como hoy.

## Protocolo nuevo
- `hub.shutdown`: responde `{}` y el hub sale limpiamente un momento después (cierra sesiones y la base de datos como al recibir SIGTERM).
- `search.status` y `search.control`, como se describen arriba.

## Datos de prueba
Ejemplo mínimo de `~/.potion/config.yaml` (o `<POTION_HOME>/config.yaml`) para habilitar el arranque y control del hub local desde escritorio:

```yaml
port: 7317
hubCommand: "bun /ruta/a/potion/hub/src/main.ts"
```

`hubCommand` se ejecuta con `$SHELL -l -i -c` (o `sh -c` si no hay `$SHELL`) en una sesión nueva (`setsid`), sin terminal de control.
- **Por qué con tu shell:** una app lanzada desde el escritorio no hereda el PATH de los archivos rc. Sin él, el hub no encuentra `bun`, `claude` ni `podman`.
- **Por qué en una sesión nueva:** el hub sobrevive al cerrar la app, y la shell interactiva no se queda detenida intentando tomar la tty.

Después de lanzarlo, la app espera a que el puerto acepte conexiones y entonces se reconecta.

## Estados esperados
| # | Estado | Qué debe verse |
|---|---|---|
| 1 | Todo corriendo | Hub «Running · vX · :7317», SearXNG «Running · http://127.0.0.1:8888» |
| 2 | SearXNG parado | Pastilla «Stopped» y «Start» |
| 3 | Sin Podman o sin contenedor | «Not installed», sin botones, y la nota «Run SearXNG with Podman as `searxng`» |
| 4 | Reiniciando el hub | «Restarting…»; la app se reconecta sola |
| 5 | Hub remoto | Solo el estado, sin botones de control del hub |
| 6 | Hub parado / desconectado | Hub «Stopped» (y «Start» si es local con `hubCommand`); SearXNG «Unknown» sin botones |

## Test tags
- `service_hub_meta`: versión y puerto del hub (`vX · :puerto`).
- `service_hub_start`, `service_hub_stop`, `service_hub_restart`: botones de control del hub local.
- `service_search_url`: URL de SearXNG.
- `service_search_note`: nota de instalación cuando SearXNG está en `not_installed`.
- `service_search_start`, `service_search_stop`, `service_search_restart`: botones de control de SearXNG.
- `services_error`: mensaje de error si falla una acción sobre los servicios.
