# 0046 — Sesiones sueltas y nodos: cada agente corre donde está su código

## Contexto
Hasta ahora Potion solo maneja **personas**: sesiones con alma, memoria y rol, que corren en la máquina del hub. El usuario quiere dos cosas más, que van juntas:

1. **Usar sesiones normales** de Claude Code, Antigravity (agy) y opencode, sin persona. Por ejemplo, seguir desde el móvil una conversación con Claude Code que empezó en la laptop.
2. **Más de una máquina.** El hub principal corre en el PC (`192.168.0.182`), pero hay trabajo que vive en la laptop.

Una sesión no es solo su historial: es también el código sobre el que trabaja el agente, y el propio historial del runtime está en la máquina donde corrió:

| Runtime | Dónde guarda la sesión | Cómo se retoma |
|---|---|---|
| Claude Code | `~/.claude/projects/<carpeta>/<id>.jsonl` | `resume` en el Agent SDK (como ya hacen las personas, `runtimeSessionId`), y con copia (`forkSession`) |
| opencode | su propio almacén (servidor local) | `--session <id>` / `--continue`, o su `api` |
| Antigravity | su propio almacén | `--conversation <id>` / `--continue` |

El hub del PC no puede continuar una sesión de la laptop: ni tiene su historial ni su código. Se descartaron estas alternativas:
- **Un hub por máquina, cambiando a mano desde la app.** Ya funciona con «Switch hub», pero obliga a elegir máquina antes de ver nada y parte el tablero en dos.
- **Sincronizar archivos de sesión y código entre máquinas** (o una base de datos compartida como Turso o D1). Dos máquinas escribiendo la misma sesión la rompen, y el código sigue estando en un solo disco.

## Decisión
**Federación con nodos.**
- El PC sigue siendo el **hub principal**: la única dirección que conocen la app de escritorio y el móvil, y la dueña de personas, tablero, rutinas y del registro de eventos que ven los clientes.
- Cada otra máquina corre un **nodo**: el mismo `potion-hub` en modo nodo, que **se conecta él al principal** (sirve detrás de NAT, en otra red o por Tailscale; la laptop no abre puertos).
- El principal le manda al nodo el trabajo de las sesiones que viven en esa máquina. **Cada agente corre donde está su código.**

### Las piezas
1. **Sesiones sueltas** (sin persona). Son una sesión normal del runtime, con el sistema y la configuración del propio usuario (`settingSources` user/project/local en Claude). No llevan alma, memoria, rol ni herramientas de hub de persona.
   - En el modelo, una sesión gana `kind: "persona" | "loose"` y `runtime`. `personaId` pasa a ser opcional.
   - `RuntimeStartSpec.persona` pasa a ser opcional. Sin persona no hay `systemPromptAppend` de rol ni denegaciones de rol.
   - **Descubrimiento:** cada máquina lista las sesiones de sus runtimes instalados (Claude Code leyendo `~/.claude/projects` o el SDK; opencode y agy con su CLI o `api`, a confirmar en un spike). La lista incluye título, carpeta, fecha y runtime.
   - **Continuar con copia por defecto.** Retomar desde Potion crea una copia (`forkSession` en Claude Code). La sesión original queda intacta, así que se puede seguir usando en su app sin que dos clientes escriban el mismo historial.
   - **Sin copia posible** (opencode o agy si no la ofrecen): Potion avisa de que la sesión puede estar abierta en otra app y pide confirmar antes de escribir en ella.
2. **Nodos.**
   - **Configuración:** `node: { main: ws://…/ws, name: "laptop" }` en `config.yaml` del nodo. El nodo se empareja con el principal **con un PIN**, como un dispositivo, y recibe un **token de nodo**. Es distinto del de los clientes: se puede revocar y solo vale para el canal de nodo.
   - **Registro:** al conectar, el nodo dice qué tiene: nombre, runtimes disponibles, carpetas raíz y versión. Un latido mantiene su estado (`online`/`offline`).
   - **Sesiones con máquina:** cada sesión lleva `nodeId` (ausente = la máquina del principal).
     - El principal reenvía al nodo las peticiones de esa sesión: arrancar, enviar, interrumpir, parar, permisos, preguntas, cambios, diff y terminal.
     - El nodo le devuelve los eventos.
     - El principal **guarda los eventos en su propio registro**, así que el historial se ve aunque el nodo esté apagado. Para continuar, el nodo tiene que estar en línea.
   - **Carpetas y navegador por máquina:** elegir carpeta, explorar o clonar se hace en el nodo elegido. «New session» pide máquina y carpeta.
3. **Personas y tablero en nodos (más adelante).** Una persona puede trabajar en una tarjeta de un proyecto que vive en la laptop.
   - El principal manda al nodo una copia de la persona (perfil, alma, memoria y rol).
   - Lo que el agente escribe en la memoria vuelve al principal.
   - Los gates, worktrees y evidencias viven en el nodo del proyecto.

### Fases (cada una se puede usar sola)
| Fase | Qué entra | Hecho cuando |
|---|---|---|
| **1. Sesiones sueltas en una máquina** | Sección «Sessions» con las sesiones de Claude Code, opencode y agy de la máquina del hub; abrir, leer y continuar con copia; nueva sesión suelta con runtime y carpeta. | Desde el móvil, contra el hub del PC, se retoma con copia una sesión de Claude Code del PC y el agente responde en su carpeta. |
| **2. Nodos** | Emparejar un nodo, presencia, sesiones sueltas de cada nodo en la misma lista con su máquina, reenvío de peticiones y eventos, historial visible con el nodo apagado. | Desde el móvil, contra el hub del PC, se continúa una sesión de Claude Code de la laptop y el agente lee el código de la laptop. |
| **3. Personas y tablero en nodos** | Sesiones de persona y tarjetas cuyo proyecto vive en un nodo. | Kai hace una tarjeta de un repo que solo existe en la laptop, con gates y evidencia allí, y Vera la verifica. |

## Consecuencias
- **Protocolo:** sube de versión. `SessionSummary` gana `kind`, `runtime` y `nodeId`, y `personaId` pasa a opcional. Entran mensajes nuevos de sesiones sueltas (`loose.list`, `loose.open`) y de nodos (`nodes.list`, `node.pair`, `node.remove`), y el canal de nodo, separado del de clientes.
- **Los clientes muestran la máquina** de cada sesión cuando hay más de una. Una sesión de un nodo apagado se ve, pero no se escribe.
- **Seguridad:**
  - el token de nodo es distinto y revocable;
  - un nodo solo ejecuta lo que el principal le pide para sus propias sesiones, con los permisos de siempre (las peticiones de permiso llegan al usuario por el principal);
  - el canal de nodo nunca acepta peticiones de clientes.
- **Mientras tanto**, para seguir una sesión concreta de Claude Code desde el móvil existe Remote Control de la app de Claude. Potion no lo sustituye en la fase 1: lo amplía a varios runtimes y lo junta con el resto de Potion.
- **Antes de programar la fase 1** se hizo un spike (abajo).
- El contrato de pantallas y estados está en `docs/features/sesiones.md`.

## Spike (2026-11-30): qué permite cada runtime

Probado en la laptop con las versiones instaladas: Agent SDK 0.3.330, opencode 2.3.0 y agy 1.5.17. Script: `hub/spikes/loose-claude.ts`.

| | Listar | Leer el historial | Copiar (fork) | Continuar |
|---|---|---|---|---|
| **Claude Code** | ✅ `listSessions()`: toda la máquina (115 sesiones en 65 carpetas), o `{dir}` por carpeta. Trae título, primer mensaje, `cwd`, rama de git y fechas | ✅ `getSessionMessages(id, {dir, limit, offset})` | ✅ `forkSession(id, {dir, title, upToMessageId})` | ✅ `query({resume: copia})`. La copia respondió («ok», $0.0095) y el `.jsonl` original no cambió ni un byte |
| **opencode** | ✅ `opencode session list --format json`, pero **solo de la carpeta donde se ejecuta**. Para toda la máquina hay que recorrer las carpetas conocidas o usar `opencode api` | ✅ `opencode session export <id>` (JSON con los mensajes) | ✅ `opencode run --session <id> --fork` | ✅ La copia respondió («ok») y el original siguió con 35 mensajes. La copia se borra con `opencode session delete` |
| **Antigravity (agy)** | ✅ Leyendo, en solo lectura, `~/.gemini/antigravity-cli/conversation_summaries.db` (tabla `conversation_summaries`): vista previa, número de pasos, fechas, carpeta (`workspace_uris`) y `not_fully_idle`. El título suele venir vacío; se usa la vista previa. No hay comando para listar | ⚠️ Cada conversación es un SQLite propio (`conversations/<id>.db`, tabla `steps`) en formato interno. La v1 muestra solo la vista previa; leer el historial completo queda para después | ❌ No hay fork | ✅ `--conversation <id>`. El runtime agy del hub ya lo usa en producción |

Lo que cambia en el diseño:
- **Claude Code y opencode:** «Continue in a copy» (estado 4 del contrato).
- **Antigravity:** siempre el estado 5 (aviso y «Continue here»). Si `not_fully_idle` está activo, el aviso dice que la conversación **está** en uso, no que «puede estar».
- **opencode:** el hub lista las sesiones de las carpetas recientes de la máquina (las de sus sesiones y las del navegador de carpetas), no de todo el disco.
- **Lectura:** los almacenes de los runtimes se leen siempre en solo lectura. Potion nunca escribe en `~/.claude`, en el almacén de opencode ni en `~/.gemini`, salvo a través del propio runtime (fork o continuar).

## Fase 1, parte del hub (2026-11-30): cómo quedó
- **Persona implícita por runtime** (`loose-claude`, `loose-opencode`, `loose-agy`). Se usa en lugar de hacer opcional `personaId`: así se reutilizan `SessionService`, la cola, los permisos y los eventos sin duplicar nada. No vive en disco, no sale en `personas.list` y no lleva alma, memoria, rol ni herramientas del hub. Su modelo es `"default"`: cada runtime usa el que el usuario tenga por defecto.
- `SessionSummary` gana `kind` y `runtime` (opcionales; los ejemplos del protocolo los añaden cuando los clientes los lean). El protocolo pasa a 0.27.0.
- **opencode:**
  - Lista en las carpetas recientes del hub **y** en las de las sesiones de Claude Code y agy (las 30 más recientes, 8 a la vez). Con solo las del hub no salía ninguna.
  - El runtime distingue la CLI 1.x (`--dir`, `--variant`, `--command`) de la 2.x, que quitó los tres: usa la carpeta del proceso, el esfuerzo va en `modelo#variante` y los `/comandos` van como texto. La 2.3 hacía fallar **todo** turno de opencode, Rex incluido. El PC tiene 1.19 y la laptop 2.3.
- **Probado contra los runtimes reales** (hub de prueba en la laptop):
  - `loose.list` devuelve 115 sesiones de Claude Code, 30 de agy y 17 de opencode, en unos 6 s;
  - esta sesión de Claude Code (`1e198584`) aparece y su historial se lee;
  - continuar en una copia funciona con Claude Code (el `.jsonl` original no cambió) y con opencode;
  - agy rechaza copiar con un mensaje claro.

  Las copias de prueba se borraron.
- **Pendiente para las pantallas:**
  - una sesión cuya carpeta ya no existe se puede leer pero no continuar (el hub responde «Project folder not found»): mostrarla como «folder missing»;
  - una sesión hija de opencode (subagente, «Task (from the session…)») no respondió al copiarla: ocultar las hijas o avisar.

## Fase 2: diseño (2026-12-01)
- **El nodo es un hub completo** (`createHub`) que escucha solo en 127.0.0.1 y abre él la conexión al principal por `/node`. Lo que el principal le pide (`node.call`) lo despacha con su propio `Router`: no hay handlers duplicados.
  - El nodo solo acepta tipos de una lista blanca: sesiones sueltas, sesión, `fs.*`, permisos y preguntas. Personas, tablero, rutinas, GitHub y terminal no entran en la fase 2.
- **Emparejar:**
  - «Pair a machine» en el cliente pide un PIN de nodo, con un almacén distinto del de dispositivos.
  - En la laptop se ejecuta `potion-hub node pair <ws://PC/ws> <PIN> --name laptop`. Eso guarda `node.json` (id y token propio) y desde entonces el hub arranca en modo nodo.
  - El principal guarda solo el hash del token. `node.remove` lo revoca.
- **Reenvío:**
  - Las peticiones con `nodeId` (`loose.*`, `session.start` y `fs.*`) van a ese nodo.
  - Las de una sesión (`send`, `interrupt`, `stop`, `configure`, `changes`, `diff`) van al nodo si el registro de esa sesión tiene `nodeId`.
  - `permission.respond` va al nodo que pidió el permiso.
- **Espejo:**
  - Las sesiones de un nodo tienen un registro espejo en el principal, con el mismo id y `node_id`.
  - El principal graba sus eventos en su propio registro. Así el historial y el replay funcionan con el nodo apagado, y escribir entonces da `node_offline`.
  - La cola y los límites de `SessionService` ignoran los espejos.
- **Presencia:** latido cada 15 s; sin latido en 45 s, el nodo pasa a offline. `nodes.changed` avisa a los clientes, que cruzan `nodeId` con `nodes.list` para pintar «offline».
- Tarea del hub: `docs/paridad/tarea-27-nodos-hub.md`.
