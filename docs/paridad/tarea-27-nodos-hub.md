# Tarea: nodos (decisión 0046, fase 2), parte del hub

Lee primero, enteros:
- `docs/decisions/0046-sesiones-sueltas-y-nodos.md`, sobre todo «Decisión», «Las piezas» y «Fase 2: diseño».
- `docs/features/sesiones.md`, estados 1, 6, 7, 8 y 9.
- `hub/src/api/ws-server.ts`, `hub/src/api/router.ts`, `hub/src/api/hub-router.ts`, `hub/src/pairing/pairing-pin.ts`, `hub/src/hub-events.ts`, `hub/src/api/bus-broadcaster.ts`, `hub/src/loose/` y `hub/src/sessions/session-service.ts`.

Esta tarea es **solo el hub** (`hub/`). Las pantallas van en otra tarea.

## Objetivo (hecho cuando)
Con dos hubs en la misma máquina (dos `POTION_HOME`, dos puertos), uno principal y otro en modo nodo, un cliente conectado **solo al principal** puede:
1. emparejar el nodo con un PIN;
2. ver las sesiones sueltas del nodo en `loose.list`, con `nodeId`;
3. continuar una en copia y conversar: el agente corre **en el nodo**;
4. ver su historial con el nodo apagado, y recibir un error claro si escribe entonces;
5. recibir y responder las peticiones de permiso que pide el agente del nodo.

Todo con tests de extremo a extremo con runtimes falsos (dos hubs reales en el test, runtime falso en el nodo).

## Diseño (síguelo; si algo no encaja, dilo en el resumen)

### Roles
- **Principal:** el hub de siempre, la única dirección que conocen los clientes. Gana un endpoint WebSocket `/node`, separado de `/ws`, que solo acepta tokens de nodo. Un token de cliente no vale en `/node` y uno de nodo no vale en `/ws`.
- **Nodo:** el mismo `potion-hub`, un hub completo (`createHub`) con sus runtimes, `loose/`, `SessionService`, cola, permisos y `fs.*`.
  - Escucha **solo en 127.0.0.1** y además abre él mismo la conexión al principal (`NodeLink`). Así funciona detrás de NAT.
  - Lo que el principal le manda lo despacha con **su propio `Router`**, sin duplicar handlers.

### Emparejar y tokens (`hub/src/nodes/`)
- `NodeRepository` en SQLite (migración nueva): `nodes(id, name, token_hash, created_at, last_seen_at, version, runtimes_json)`. Guarda solo el **hash** del token (sha256) y lo compara en tiempo constante.
- `node.pair.create {}`, petición de cliente, devuelve `{ pin, expiresAt }`. Reutiliza `PairingPinStore` (generalízalo si hace falta para que el canje devuelva lo que se le pase), pero con **su propio almacén de PINs**: un PIN de nodo no empareja un móvil, ni al revés.
- Ruta HTTP `POST /node/pair {pin, name}`: crea el nodo con un token nuevo de 256 bits y devuelve `{ nodeId, token }` una sola vez. Mismo bloqueo por intentos que `/pair`.
- `node.remove { nodeId }`: borra el nodo y cierra su conexión.
- `nodes.list {}` → `NodeSummary[]`: `{ id, name, online, lastSeenAt, version?, runtimes: string[] }`. El principal no sale en la lista. Los clientes ya saben que es «esta máquina».
- Bus: `nodes.changed` (la lista entera) cada vez que un nodo se empareja, conecta, se desconecta o se borra. Reenvíalo a los clientes.
- **CLI en el nodo:** `potion-hub node pair <ws://principal/ws> <PIN> --name laptop` deriva la URL http, hace el canje y guarda `{ main, nodeId, token, name }` en `$POTION_HOME/node.json` (0600). Si `node.json` existe al arrancar, el hub arranca en modo nodo.

### El canal `/node` (frames JSON)
- **Del nodo al principal:**
  - `node.hello { token, name, version, runtimes }`, que responde `node.welcome` o cierra con 4003;
  - un latido cada 15 s; el principal da el nodo por **offline** si pasan 45 s sin latido o se cierra la conexión;
  - `node.result { replyTo, result } | { replyTo, error: {code, message} }`;
  - `node.bus { type, payload }`, con los eventos del bus del nodo que importan: `session.event`, `session.status`, `permission.requested`, `permission.resolved` y `questions.changed`.
- **Del principal al nodo:** `node.call { id, type, payload }`, una petición de cliente normal (`ClientMessages`). El nodo la valida y la despacha con su `Router`. Tiempo máximo 60 s; al vencer, error `node_timeout`.
- El nodo **reconecta solo**, con espera creciente hasta 30 s.

### Reenvío en el principal (`NodeForwarder`)
Envuelve al `Router` del principal (decorador; `Router` no cambia por dentro):
- **Peticiones con `nodeId` en el payload:** `loose.list`, `loose.history`, `loose.continue`, `session.start`, `fs.list`, `fs.files`, `fs.health` y `runtime.commands`. Gana `nodeId?` en su esquema. Con `nodeId`, se reenvían a ese nodo sin `nodeId`.
  - `loose.list` **sin** `nodeId` junta las del principal con las de cada nodo en línea, en paralelo y con tiempo máximo. Cada `LooseSession` del nodo lleva `nodeId`.
  - Un nodo que falla o tarda no rompe la lista: se omite y se avisa con un `notice`.
  - `loose.runtimes` hace lo mismo y cada entrada gana `nodeId?`.
- **Peticiones de una sesión:** `session.send`, `session.interrupt`, `session.stop`, `session.configure`, `session.changes` y `session.diff`. Si el registro de esa sesión en el principal tiene `nodeId`, se reenvían.
  - Con el nodo apagado, error `node_offline`: «laptop is offline. The conversation continues when it reconnects.»
- **`permission.respond`:** si el `requestId` vino de un nodo, se reenvía a ese nodo. Mira cómo se responden las preguntas y aplica lo mismo.
- **`session.history` no se reenvía nunca:** se sirve del registro del principal (ver abajo).

### Sesiones de un nodo en el principal (`RemoteSessionMirror`)
- Cuando `loose.continue` o `session.start` con `nodeId` devuelve un `SessionSummary`, el principal guarda un registro **espejo** en `sessions`, con el **mismo id** que le dio el nodo y una columna nueva `node_id`.
  - `SessionSummary` gana `nodeId?`. `sessions.list` las devuelve como las demás.
- `node.bus` con `session.event`: el principal lo graba en **su** `EventRepository` (con su propio `seq`) y lo emite en su bus, así que llega a los clientes y al replay. Con `session.status`, actualiza el estado y el título del espejo y lo emite.
- `permission.requested` de un nodo: el principal lo guarda en un `RemotePermissions` (id → nodeId) y lo emite. Tiene que salir también en el replay de `hello` y en `permissions.list`, y llevar el nombre de la máquina en `description`: «Claude Code on laptop wants to run …» (estado 9). Con `permission.resolved`, lo quita.
- **Al arrancar:** la limpieza que pasa a `stopped` las sesiones vivas (`session-repository.ts`, la del `UPDATE … state = 'stopped'`) **no toca** los espejos. Su estado lo manda el nodo.
- **Nodo desconectado:** sus espejos no cambian de estado en la base de datos. Los clientes cruzan `nodeId` con `nodes.list` para pintar «offline» (estado 7).
- `SessionService` (cola, `live`, `drainQueue` y pausas) **ignora** los espejos: no los arranca, no los pausa y no los cuenta en los límites.

### Modo nodo (`NodeLink`)
- Al arrancar con `node.json`, el hub se queda en 127.0.0.1 (aunque `config.yaml` diga otra cosa, y lo dice en el log), crea el `NodeLink` y conecta.
- El `NodeLink` se suscribe al bus del nodo y reenvía los eventos de la lista. Sus `node.call` los despacha con el `Router` del nodo y `HUMAN_CONTEXT`.
- **Seguridad:**
  - El nodo solo acepta `node.call` de tipos de una lista blanca: los de arriba más los de sesión. Nada de `personas.*`, `card.*`, `routines.*`, `github.*` ni `terminal.*` en esta fase.
  - El resto lo rechaza con `forbidden`.

### Protocolo
- `hub/src/protocol/`:
  - `NodeSummary`;
  - `nodes.list`, `node.pair.create` y `node.remove`;
  - `nodes.changed` en `HubMessages`;
  - `nodeId?` en `SessionSummary`, `LooseSession`, `LooseRuntimeInfo` y en los payloads de la lista;
  - los frames del canal de nodo en su propio archivo (`node-channel.ts`), que **no** se exportan como `ClientMessages`;
  - los códigos de error `node_offline`, `node_timeout` y `forbidden` (si no existe ya).
- Ejemplos en `protocol/examples/` (`nodes.json`) y `bun scripts/export-schema.ts`.
- Sube `PROTOCOL_VERSION` (minor).

## Reglas
Lee `CLAUDE.md`.
- SRP, con una pieza por archivo en `hub/src/nodes/`: `node-repository`, `node-pairing`, `node-channel` (servidor `/node` y conexiones), `node-link` (cliente en el nodo), `node-forwarder`, `remote-session-mirror`, `remote-permissions` y `node-handlers`.
- 300 líneas como máximo por archivo.
- Inyección por constructor. `ws-server.ts` solo gana el upgrade de `/node` y delega en `node-channel`.
- **Busca antes de escribir:** envelope, `EventBus`, `PairingPinStore`, `TokenStore`, `DomainError`, el cliente WebSocket de los tests (`hub/test/`).
- **Tests que fallen sin cada pieza:**
  - repositorio y hash del token;
  - PIN de nodo frente al PIN de cliente;
  - el token de nodo no vale en `/ws` y el de cliente no vale en `/node`;
  - reenvío y lista blanca;
  - espejo de eventos con el replay;
  - permisos de ida y vuelta;
  - nodo offline: el historial se lee y escribir da `node_offline`;
  - reconexión;
  - `loose.list` con un nodo lento que se omite.
- Mensajes que ve la app, en inglés.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`.
- No toques `app/`, `gpui/`, `~/.potion` ni `potion-siguiente.md`. No arranques runtimes reales. **No lances subagentes ni tareas en segundo plano:** hazlo todo tú.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- `cd hub && bun test && bunx tsc --noEmit -p .`

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste del diseño y por qué, y las salidas reales.
