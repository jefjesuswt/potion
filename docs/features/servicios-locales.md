# Servicios locales: hub y SearXNG

## Propósito
En el escritorio, Potion levanta solo lo que necesita y deja controlarlo desde Ajustes. Cerrar la app no apaga nada, porque el móvil y las rutinas dependen del hub.

## Arranque
1. **La app de escritorio (GPUI) levanta el hub.** Al abrir, si el hub local no responde y `~/.potion/config.yaml` tiene `hubCommand`, la app lo lanza como proceso independiente: no es hijo de la app y sobrevive cuando la cierras. Su salida va a `~/.potion/logs/hub.log`. Mientras arranca, la app muestra «Starting the hub…». Sin `hubCommand`, todo sigue como hoy.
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
  - El móvil ve el estado y también puede usar estos botones, porque los ejecuta el hub.

## Protocolo nuevo
- `hub.shutdown`: responde `{}` y el hub sale limpiamente un momento después (cierra sesiones y la base de datos como al recibir SIGTERM).
- `search.status` y `search.control`, como se describen arriba.

## Estados esperados
| # | Estado | Qué debe verse |
|---|---|---|
| 1 | Todo corriendo | Hub «Running · vX · :7317», SearXNG «Running · http://127.0.0.1:8888» |
| 2 | SearXNG parado | Pastilla «Stopped» y «Start» |
| 3 | Sin Podman o sin contenedor | «Not installed», sin botones, y la nota «Run SearXNG with Podman as `searxng`» |
| 4 | Reiniciando el hub | «Restarting…»; la app se reconecta sola |
| 5 | Hub remoto | Solo el estado, sin botones de control del hub |
