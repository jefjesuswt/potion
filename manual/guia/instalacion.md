# Instalación y primer arranque

Potion se distribuye para Linux (x86_64) como un paquete con dos programas: la app de escritorio `potion-gpui` y el hub `potion-hub`. La app Android se empareja después con ese hub.

## Requisitos

- **Linux x86_64.**
- **Claude Code** instalado y con tu sesión iniciada: el comando `claude` tiene que estar en tu `PATH`. Potion no guarda ni lee tus credenciales de Claude: usa el CLI oficial tal cual.
- Opcional, según las personas que vayas a usar:
  - **`opencode`** en el `PATH` para personas con `runtime: opencode` (por ejemplo, un revisor que no gasta cuota de Claude);
  - **`agy`** (Antigravity CLI, modelos Gemini) para personas con `runtime: agy`.
- Opcional: **Chromium** para el [navegador compartido](./panel-del-agente#navegador-compartido) y **Podman** para la búsqueda web con SearXNG.

## Cómo instalar el paquete

1. Descarga `potion-0.1.0-linux-x86_64.tar.gz` (y, si quieres comprobarlo, su `.sha256`) desde [GitHub Releases](https://github.com/jefjesuswt/potion/releases).
2. Descomprímelo y ejecuta el instalador:

   ```bash
   sha256sum -c potion-0.1.0-linux-x86_64.tar.gz.sha256   # opcional
   tar -xzf potion-0.1.0-linux-x86_64.tar.gz
   cd potion-0.1.0-linux-x86_64
   ./install.sh
   ```

`install.sh` instala solo para tu usuario, sin `sudo`:

| Qué | Dónde |
|---|---|
| `potion-gpui` y `potion-hub` | `~/.local/bin` (o `$XDG_BIN_HOME`) |
| Icono | `~/.local/share/icons/hicolor/512x512/apps/potion.png` |
| Entrada del menú de aplicaciones | `~/.local/share/applications/potion.desktop` |

Al terminar dice «Potion instalado en …» y te recuerda que el hub necesita `claude` en el `PATH`.

::: tip
Comprueba que `~/.local/bin` está en tu `PATH` si quieres lanzar `potion-hub` o `potion-gpui` desde una terminal.
:::

## Primer arranque

Abre **Potion** desde el menú de aplicaciones. No hace falta arrancar el hub a mano:

1. Si el hub no responde, la app de escritorio lo **lanza ella misma**. Usa el `potion-hub` que viene junto a su ejecutable o, si no está, el primero que haya en el `PATH`.
2. La primera vez, sin nada emparejado, la app espera hasta 20 segundos a que el hub escuche y se conecta sola con el token que el hub acaba de crear.
3. Mientras tanto verás «Starting the hub…».

El hub se lanza como un proceso independiente: **cerrar la app no lo apaga**. Así el móvil y las rutinas siguen funcionando. Su salida va a `~/.potion/logs/hub.log`.

Si algo falla, el estado de la conexión aparece arriba del contenido:

| Mensaje | Qué significa |
|---|---|
| «No hub paired» | No hay hub emparejado ni uno local que se pueda arrancar. |
| «Connecting to the hub» | Está conectando. |
| «Can't reach the hub:» y «Retry now» | Se perdió la conexión; reintenta sola y puedes forzarlo. |
| «Token rejected (unauthorized)» | El hub no acepta el token guardado: vuelve a emparejar. |

Con la conexión bien, no se muestra nada.

## La carpeta `~/.potion`

El hub crea `~/.potion/` en el primer arranque (o la carpeta que indique `POTION_HOME`):

| Ruta | Para qué |
|---|---|
| `token` | Token del hub (permisos 0600). Es la llave de acceso de las apps. |
| `hub.sqlite` | Sesiones, eventos, permisos, tablero, rutinas… |
| `personas/<id>/` | Cada persona: `persona.yaml`, `soul.md` y `memory/MEMORY.md`. |
| `config.yaml` | Configuración opcional (abajo). |
| `logs/hub.log` | Salida del hub cuando lo lanza la app. |
| `chats/` | Carpeta de las sesiones «No environment». |
| `evals/` | Resultados de las evals de souls. |
| `push-secret` | Secreto para firmar los botones de las notificaciones (si usas push). |

Los roles base (coordinador, worker, verificador y revisor) van dentro del hub. Puedes sustituir uno poniendo tu versión en `~/.potion/roles/<id>.yaml`.

::: warning
No compartas `~/.potion/token`: quien lo tenga puede controlar tus agentes.
:::

## `config.yaml`

Todo es opcional. Un ejemplo con los valores por defecto y lo más útil:

```yaml
host: 127.0.0.1          # dónde escucha el hub; pon la IP de Tailscale o 0.0.0.0 para el móvil
port: 7317
maxConcurrentSessions: 2 # sesiones de Claude a la vez
runtimeLimits:           # límite por runtime (por defecto claude 2, opencode 4, agy 2)
  opencode: 4
minFreeMemoryMb: 2048    # RAM libre mínima para arrancar una sesión
claudeExecutable: /ruta/a/claude     # por defecto, el del PATH
opencodeExecutable: /ruta/a/opencode # por defecto, el del PATH
agyExecutable: /ruta/a/agy           # por defecto, el del PATH
hubCommand: "potion-hub"             # cómo arranca la app de escritorio el hub (ver abajo)
search:
  searxngUrl: http://127.0.0.1:8888
  autostart: true
push:                    # sin esta sección no hay notificaciones
  ntfyUrl: https://ntfy.sh
  topic: potion-cambia-esto-por-algo-largo
  hubUrl: http://100.x.y.z:7317
  detail: minimal
```

- `push` se explica en [Notificaciones push](./notificaciones).
- `search` controla la búsqueda web con SearXNG (ver [Ajustes → Hub](./ajustes#hub)).

### `hubCommand`: cómo arranca la app el hub

Si `config.yaml` tiene `hubCommand`, la app de escritorio usa ese comando para lanzar, reiniciar y detener el hub. Si no lo tiene, usa el `potion-hub` del paquete o del `PATH`.

El comando se ejecuta con tu shell de login (`$SHELL -l -i -c`) y en una sesión nueva. Así:

- **hereda tu `PATH`**: una app lanzada desde el escritorio no lee tus archivos rc, y sin ellos el hub no encontraría `claude`, `opencode` ni `podman`;
- **sobrevive al cerrar la app**.

Es útil, por ejemplo, para correr el hub desde el código fuente:

```yaml
hubCommand: "bun /ruta/a/potion/hub/src/main.ts"
```

### Arrancar el hub a mano

También puedes lanzarlo tú en una terminal:

```bash
potion-hub          # escucha en ws://127.0.0.1:7317/ws por defecto
```

## Cuota y recursos

Potion está pensado para no gastar de más tu suscripción ni tu RAM:

- **2 sesiones de Claude a la vez** por defecto. Una sesión en reposo ocupa hueco sin gastar cuota: si hace falta sitio, el hub **pausa la que lleva más tiempo quieta** (se reanuda al escribirle). Si todas trabajan, la nueva queda **en cola** y arranca sola cuando hay hueco.
- Antes de arrancar una sesión, el hub comprueba que haya **2 GB libres**.
- Al pasar el **70 %** de la ventana de 5 horas, la cola deja de arrancar sesiones nuevas hasta que confirmes.
- Cada sesión de Claude es un proceso aparte de unos 230 MB recién arrancado.

Las sesiones de OpenCode y agy tienen su propio límite y no ocupan los huecos de Claude.

## Siguiente paso

[Empareja tu móvil](./emparejar) o [conoce a tus personas](./personas-y-roles).
