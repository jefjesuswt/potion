# Potion — especificación v0.1

> **Potion**, en honor a poteto (Lauren Tan).
> Fecha: 2026-11-22. Estado: borrador para revisión.

## 1. Qué es

Potion es un hub local que corre en tu PC y una app (Android + escritorio Linux) que funciona como su control remoto. Sirve para trabajar con un equipo de agentes de Claude Code con identidad propia, desde un solo lugar:

- Un **sidebar de personas** (coordinador, workers, revisores…). Cada persona tiene su `soul.md`, su memoria persistente y **varias sesiones**.
- **Chat en vivo** con cualquier sesión, con *steer* e *interrupt* en tiempo real.
- **Permisos con botones** (Aprobar / Denegar), también desde la notificación.
- Un **kanban** que movéis tú y el coordinador.
- Un coordinador que **lanza, dirige y detiene** a otros agentes con herramientas propias del hub.

El flujo sigue las lecciones de Lauren Tan (*Loops You Can Trust*, pstack): la verificación es el cuello de botella, cada etapa prueba su trabajo y puede parar la línea, y la autonomía se gana.

### No-objetivos (v1)

- No es un producto para terceros. Es de uso personal, con tu propio login.
- No reemplaza a Claude Code. Lo conduce a través del Agent SDK oficial.
- No expone nada a internet. Solo localhost + Tailscale.
- No hay agentes en la nube. Todo corre en tu PC.

## 2. Principios de diseño

1. **Verificación antes que throughput.** Una tarjeta no pasa a "Verificado" sin el veredicto de un verificador **distinto** del que hizo el trabajo.
2. **Cada etapa puede parar la línea.** BLOCKED y FAIL son resultados válidos, no errores.
3. **Evidencia sobre explicación.** Tests, capturas, video, trazas y log de decisiones, nunca un "ya lo arreglé".
4. **Barato por defecto.** Los workers reciben punteros a archivos, no contexto pegado. Los eventos se empujan, nadie consulta repetidamente. No hay heartbeats si no hay trabajo.
5. **Guardrails en estructura, no en prompts.** El orden es: arquitectura > tipos/lint > test > reglas escritas.
6. **Si un script lo hace de forma determinista, no se usa un agente.**

## 3. Arquitectura

```
┌──────────────────────────┐      WebSocket (JSON)       ┌──────────────────────────────────────┐
│ App Potion                │◄──── Tailscale / LAN ──────►│ Hub Potion (tu PC, Bun + TS)           │
│ Compose Multiplatform    │                             │                                      │
│  · Android (principal)   │   push: ntfy/UnifiedPush    │  personas/     soul.md, memory/       │
│  · Desktop Linux         │◄────────────────────────────│  sesiones      Agent SDK (query)      │
└──────────────────────────┘                             │  kanban        SQLite                 │
                                                         │  MCP "potion"   herramientas coordinador│
                                                         │  evaluador     `opencode run`          │
                                                         │  event log     SQLite (replay)         │
                                                         └──────────────┬───────────────────────┘
                                                                        │ spawns
                                                         procesos oficiales de Claude Code (SDK)
                                                         + `opencode run` para el evaluador
```

### Por qué el hub va en TypeScript y la app en Kotlin

- El **Agent SDK oficial** (TS) trae, documentadas, las piezas que necesitamos: `canUseTool` (permisos), `interrupt()`, modo de streaming input (steer), `setModel()`, `setPermissionMode()`, `reinitialize()` (para reconectar con permisos pendientes), `createSdkMcpServer()` (herramientas del coordinador) y `systemPrompt: { type: 'preset', preset: 'claude_code', append }`.
- Conducir `claude -p` a mano desde Kotlin obligaría a reimplementar el protocolo de control (interrupt, permisos), que no está documentado como contrato público.
- La app en **Compose Multiplatform** te da el móvil y el escritorio con la misma UI.
- El contrato entre ambos vive en `protocol/` (JSON Schema). Es la única fuente de verdad, y los tests de contrato corren en los dos lados.

## 4. Conceptos

| Concepto | Definición |
|---|---|
| **Persona** | Identidad persistente: rol, modelo, permisos, `soul.md`, memoria. Vive en `~/.potion/personas/<id>/` |
| **Rol** | Plantilla de capacidades y reglas (coordinador, worker, verificador…). Los roles son datos y se pueden añadir |
| **Sesión** | Una conversación de una persona en un proyecto. Es una `query()` del SDK con su `session_id`. Una persona tiene N sesiones; una nueva empieza sin el contexto de las anteriores, pero con la misma memoria |
| **Proyecto** | Un repo local. Cada sesión corre en el repo o en un worktree del repo |
| **Tarjeta** | Unidad de trabajo del kanban, ligada a un proyecto y, opcionalmente, a una feature del feature map |
| **Evidencia** | Archivos que prueban un resultado: test, captura, video, traza, `decisions.tsv` |
| **Veredicto** | `PASS`, `FAIL` o `BLOCKED`, más un motivo y punteros a la evidencia |

## 5. Personas

### 5.1 Estructura en disco

```
~/.potion/personas/<id>/
  persona.yaml      # configuración (abajo)
  soul.md           # cómo habla y cómo trabaja (tú lo escribes; /automate-me puede proponer cambios)
  memory/
    MEMORY.md       # índice: una línea por recuerdo
    *.md            # un hecho por archivo (mismo formato que la memoria de Claude Code)
  skills/           # opcional: skills propias de esta persona
```

### 5.2 `persona.yaml`

```yaml
id: kai
name: Kai
role: worker               # ver §6
model: sonnet              # alias o ID completo (claude-sonnet-5-5); para el evaluador: opencode:<provider/model>
effort: high
permissionMode: default    # default | acceptEdits | auto | dontAsk | plan
tools:
  allow: [Read, Grep, Glob, Edit, Write, Bash]
  deny: ["Bash(git push *)", "Bash(rm -rf *)"]
maxTurns: 80
color: teal
avatar: kai.png            # opcional
```

### 5.3 Cómo arranca una sesión

El hub construye las opciones de `query()`:

- `systemPrompt`: el preset `claude_code` con `append` = contrato del rol + `soul.md` + `memory/MEMORY.md` (solo el índice; los recuerdos se leen bajo demanda).
- `model`, `effort`, `permissionMode`, `allowedTools`/`disallowedTools` y `maxTurns`, sacados de `persona.yaml`.
- `cwd`: el proyecto o su worktree.
- `additionalDirectories`: el directorio `memory/` de la persona, para que pueda escribir recuerdos.
- `mcpServers`: `potion` (solo si el rol lo permite, ver §8) y los MCP del proyecto.
- `canUseTool`: el puente de permisos (§9).

### 5.4 Memoria

- La persona escribe recuerdos en su `memory/` con las mismas reglas que la memoria de Claude Code: un hecho por archivo, índice en `MEMORY.md`, sin duplicados.
- Al cerrar una sesión, el hub puede lanzar (opcional y configurable) un paso **reflect** con un modelo barato. Propone recuerdos nuevos y tú los apruebas desde la app. Así se evita que la memoria se llene de ruido.

## 6. Roles

Los roles viven en `~/.potion/roles/<id>.yaml`: contrato (texto), herramientas permitidas y reglas del kanban. Se pueden añadir más, pero **el equipo base son 4 roles**, pensados para que la suscripción de Claude aguante:

| Rol | Hace (absorbe) | Modelo por defecto | Reglas clave |
|---|---|---|---|
| **coordinador** | Divide el trabajo, lanza y dirige sesiones, mueve tarjetas (absorbe *triage* y el diseño ligero del *arquitecto*) | **opus** · effort medium | **No edita código**: sin Edit/Write fuera de `docs/`. Es el único rol con el MCP `potion` completo. Contexto corto: trabaja con resúmenes y punteros, nunca con transcripts |
| **worker** | Implementa una tarjeta de punta a punta (absorbe *owner* y *mecánico*) | sonnet; haiku si la tarjeta es mecánica | Worktree propio. Termina con evidencia, no con "listo". **Nunca marca su propio trabajo como Verificado** |
| **verificador** | Reproduce y verifica contra la app real con verify-potion-android, verify-potion-desktop o control-glass | haiku | La mayor parte la hacen **scripts deterministas** (capturas, tests, dumps). El modelo solo interpreta la evidencia y emite PASS/FAIL/BLOCKED |
| **revisor** | Revisa el diff y el diseño, intenta romper el cambio, puntúa evals a ciegas y audita `decisions.tsv` (absorbe *adversario*, *juez* y *auditor*) | **opencode (DeepSeek)**: no gasta cuota de Claude | Solo cuentan los hallazgos demostrados. En evals usa etiquetas neutras |

**Bajo demanda, no como agentes fijos:**
- *arquitecto* y *corrector* (`/correct`) son **skills** que el coordinador o tú invocáis cuando hace falta, no personas que estén siempre corriendo.
- **Escalera de modelos**: haiku → sonnet → opus. **Fable** es el techo: solo entra cuando lo pides para una tarea concreta, o cuando dos intentos con opus fallan el mismo check. La dificultad sola no basta, igual que en la regla de Lauren. El hub lo deja anotado en la tarjeta.

### 6.1 Presupuesto de cuota

Las cifras de partida son configurables en `~/.potion/config.yaml`:

| Palanca | Valor por defecto | Por qué |
|---|---|---|
| Sesiones de Claude concurrentes | **2** (máximo 4) | La cuota de 5 horas se gasta en paralelo. Cuantas menos a la vez, más dura |
| `maxTurns` por sesión | worker 60 · verificador 25 · coordinador 40 | Corta los loops antes de que coman cuota |
| Effort | medium (high solo bajo demanda) | El razonamiento extendido multiplica tokens. El coordinador va en opus, pero con contexto corto (resúmenes y punteros), así que su coste por turno se mantiene bajo |
| Revisión, juez y auditoría | opencode | Cuota separada de la de Claude |
| Paso *reflect* de memoria | **apagado** | Lo activas por persona si lo quieres |
| Briefs | punteros a archivos, máximo ~1–2k tokens | Cada worker arranca con contexto mínimo |
| Prompt caching | `excludeDynamicSections: true` en el preset | Reutiliza la caché del system prompt entre sesiones |

El hub lleva un **medidor de uso** por sesión (con `usage`/`modelUsage` del resultado) y por ventana. La ventana sale de los eventos `rate_limit_event`: `unifiedWindows.five_hour.utilization` y `seven_day.utilization`, con su `resetsAt` (verificado en el spike 01, ver `docs/decisions/0001-fase-0-spikes.md`). La utilización es de **toda la cuenta**, no solo de Potion. Cuando se pasa de un umbral (por defecto, 70 %), la app avisa y la cola deja de arrancar sesiones nuevas hasta que confirmes.

## 7. Sesiones, steer e interrupt

- Cada sesión corre en **modo de streaming input** (un async iterable alimentado por el hub).
- **Enviar**: si la sesión está libre, el mensaje abre un turno nuevo.
- **Steer**: si hay un turno en curso, el mensaje se empuja al stream con `priority: "next"` (el valor por defecto). Claude lo lee **en el mismo turno, en cuanto termina la herramienta en curso**. *Verificado (spike 01)*.
- **Encolar**: con `priority: "later"`, el mensaje espera al final del turno y abre uno nuevo. *Verificado (spike 01)*.
- **Interrupt**: `interrupt()` (corta la herramienta en ~30 ms; el turno termina como `error_during_execution`, y la sesión sigue viva con el mismo `session_id`), y luego el mensaje opcional. **No usar `priority: "now"`** para interrumpir: en las pruebas no cortó la herramienta. *Verificado (spike 02)*.
- **Reanudar**: las sesiones se guardan en SQLite (metadatos) y el transcript queda en el jsonl de Claude Code. Al reiniciar el hub, una sesión se reanuda con `resume: <session_id>`.
- **Concurrencia**: 2 sesiones de Claude activas por defecto, configurable hasta 4 (§6.1). Las sesiones de opencode no cuentan para ese límite (en la app, sus personas solo ven modelos de opencode: docs/decisions/0018). Una sesión en reposo (`idle`) ocupa hueco sin gastar cuota: **sin hueco, el hub pausa la que lleva más tiempo en reposo** (la detiene conservando la conversación; se reanuda al escribirle) y avisa. **Si todas trabajan, la sesión nueva queda `queued`** y arranca sola cuando otra se detiene o termina su turno (docs/decisions/0017); si no hay ninguna viva que pueda liberar hueco (p. ej. por poca RAM), se rechaza (`code: capacity`). Antes de arrancar, el hub mira la RAM libre (mínimo 2 GB por defecto). *Implementado en la fase 2 (docs/decisions/0004)*.

## 8. MCP del hub (herramientas del coordinador)

*Implementado en la fase 3 (docs/decisions/0008)*. Es un servidor in-process (`createSdkMcpServer`), y cada rol recibe solo las herramientas de su `hubTools` (`roles/*.yaml`). Una sesión solo controla a las que lanzó (`forbidden` en otro caso). Nombres reales: `personas_list`, `sessions_list`, `session_start` (con `worktree`), `session_send` (`steer|queue|interrupt`), `session_status`, `session_stop`, `board_get`, `card_create`, `card_move`, `card_assign`, `card_comment`, `evidence_attach`, `verdict_submit`. Tabla original:

| Herramienta | Uso |
|---|---|
| `personas_list` | Ver quién hay y qué rol tiene |
| `session_start(persona, project, card?, brief, worktree?)` | Lanzar una sesión. `brief` lleva **punteros a archivos**, no contexto pegado |
| `session_send(session, text, mode: send\|steer\|interrupt)` | Hablarle a una sesión ("dile al worker 2 que haga otra cosa") |
| `session_status(session)` | Estado y último resumen (no el transcript) |
| `session_stop(session)` | Detener una sesión |
| `card_create / card_move / card_assign / card_comment` | Kanban |
| `evidence_attach(card, path, kind)` | Ligar evidencia a una tarjeta |
| `verdict_submit(card, verdict, reason, evidence[])` | Solo para los roles verificador y revisor |

**Sin consultas repetidas.** Cuando una sesión hija termina o se bloquea, el hub **empuja** al coordinador un mensaje corto con el estado, el veredicto y la ruta del informe. El coordinador nunca recibe el transcript completo de un hijo.

## 9. Permisos

- `canUseTool` → el hub emite `permission.requested` a la app con: `requestId`, sesión, persona, herramienta, resumen del input, `blockedPath`, `decisionReason`, `defaultToNo` y `suggestions`.
- La app responde `permission.respond { requestId, decision: allow|deny, message?, remember?: bool }`. `remember` aplica la `suggestion` del SDK para que no vuelva a preguntar.
- **Idempotencia**: una respuesta por `requestId`. Lo que se corta y se reconecta es la **app**, no el proceso de Claude. El hub guarda los permisos pendientes y se los vuelve a mandar a la app al reconectar; con la conexión hub↔CLI viva, `reinitialize()` no re-despacha nada (*spike 03*). `reinitialize()` solo se usará si algún día el hub se reengancha a un proceso existente.
- **Si el hub se reinicia**, los procesos hijos mueren y sus permisos pendientes se pierden: se marcan como expirados y la sesión se reanuda con `resume`.
- Los permisos **no caducan** en Claude Code. El hub recuerda los pendientes en la app cada N minutos (configurable), pero nunca aprueba solo.
- Si `defaultToNo` es true, la UI no ofrece aprobar con un toque (ver UI-BRIEF).
- Las reglas por rol (§5.2) resuelven la mayoría de las peticiones antes de que lleguen a ti.

## 10. Revisor con opencode (no Claude)

*Implementado en la fase 4 (docs/decisions/0009)*: `runtime: opencode` en la persona, `OpencodeRuntime` sobre `opencode run --format json` (2.x), sin steer ni herramientas del hub, y sin contar para el límite. Evals a ciegas con `hub/scripts/eval-souls.ts`. Lo de abajo es el diseño original.

- Se ejecuta como `opencode run --format json -m <provider/model> --dir <worktree> -f <rúbrica> --title <card> "<brief>"`.
- **Nunca con `--auto`.** El agente de opencode que se use debe ser de solo lectura. Hay que definirlo en la config de opencode; ⚠️ *verificar en la fase 4*.
- El hub parsea los eventos JSON y guarda el veredicto con `verdict_submit`.
- **Por defecto hay un solo asiento**, opencode. El **panel diverso** (opencode + Claude opus) es opcional y solo se activa a petición, para cambios grandes o de riesgo. Si los dos asientos no coinciden, la discrepancia se marca en la tarjeta.
- ⚠️ *Por definir*: el ID exacto del modelo de OpenCode Go (`opencode models` no listó nada en la prueba).

## 11. Kanban

- Columnas: **Backlog → Listo → En curso → Revisión → Verificado → Hecho**, más **Bloqueado**.
- Tarjeta: `id, project, title, body, feature?, owner_session?, assignees[], status, verdicts[], evidence[], created_at, updated_at`.
- **Reglas de transición (son guardrails):**
  - `→ Verificado` requiere un veredicto PASS de una sesión **distinta** del owner, con al menos una evidencia.
  - `→ Hecho` requiere que estés tú (o una regla explícita por proyecto).
  - Un `FAIL` devuelve la tarjeta a *En curso*. Un `BLOCKED`, a *Bloqueado*, con el motivo visible. Un PASS que cumple la regla de arriba lleva la tarjeta de *Revisión* a *Verificado*.
  - `→ Bloqueado` requiere motivo, y se entra desde cualquier columna salvo *Hecho*. Los saltos fuera del flujo (p. ej. *Backlog → Hecho*) se rechazan con una explicación.
- *Implementado en la fase 2*: las reglas son funciones puras en `hub/src/board/card-rules.ts`, y cada rechazo trae un `code` (`transition`, `needs_pass`, `needs_human`, `needs_reason`) y un motivo legible para la UI.

## 12. Verificación, feature map y log de decisiones

- **Feature map**: `docs/features/<feature>.md` en cada proyecto, con propósito, archivos, selectores o test tags, estados esperados y la cuenta o datos de prueba.
- **Skills de verificación** (en `skills/`):
  - `verify-potion-android`: toma el emulador compartido `emulator-5556` durante el run (bloqueo propio, porque `kvm-turn` no está instalado). Arranca un hub aislado, empareja la app y pulsa por test tag (`testTagsAsResourceId`). Captura con `screencap`, `screenrecord`, `uiautomator`, `logcat` y `gfxinfo`.
  - `verify-potion-desktop`: abre GPUI en una pantalla oculta con su puerto de control (`potion-ctl`, 0045). Pulsa, escribe y lee por test tag sin tocar el cursor ni el foco del usuario, y captura con `grim`.
  - Las dos se generaron con `create-verification-skill` de pstack (`skills/pstack/`).
  - `control-glass`: la versión web, con chrome-devtools-mcp.
  - `verify-<feature>`: lee el feature map y devuelve PASS/FAIL/BLOCKED. Para tras 2 reproducciones fallidas.
- **Log de decisiones**: `.potion/runs/<card>/decisions.tsv` (hora, fase, decisión, motivo, evidencia, resultado), al estilo de `show-me-your-work`. El revisor lo audita.
- **Base de skills**: el upstream de pstack (`cursor/plugins/pstack`), adaptado donde nombre herramientas de Cursor.

## 13. Guardrails (capas)

| Capa | Dónde | Ejemplos |
|---|---|---|
| 1. Arquitectura | Proyecto | Módulos separados, dependencias prohibidas por estructura |
| 2. Tipos / lint / CI | Proyecto | Reglas propias de detekt o Android Lint **cuyo error diga cómo arreglarlo**; tests de arquitectura con Konsist |
| 3. Tests | Proyecto | El test que falla primero |
| 4. Runtime del agente | Hub + hooks | Reglas de permisos por rol; un hook `Stop` que bloquea (exit 2) si no hay evidencia; reglas del kanban |
| 5. Límites | Hub | `maxTurns`, máximo de sesiones concurrentes, control de RAM, medidor de tokens por sesión |
| 6. Reglas escritas | CLAUDE.md / rol | Lo que todavía no se pudo subir de capa |

**Proceso `/correct`**: cuando un error se repite dos veces, se sube a la capa más alta posible, se prueba que el check falla con el error real y se anota en una tabla *regla → qué la hace cumplir*.

## 14. Protocolo app ↔ hub

> **Fuente de verdad**: los esquemas zod de `hub/src/protocol/`. `bun run schema` genera `protocol/schema/*.json` para la app, y `protocol/examples/` tiene fixtures validados por un test de contrato. Esta sección es un resumen.

- **Transporte**: WebSocket en `/ws`, `wss` vía Tailscale (o `ws` en localhost).
  - Cliente → hub: `{ type, id, payload }`, respondido con `ack { replyTo, result }` o `error { replyTo, code, message }`. El tipo de `result` para cada mensaje está en `ClientResponses` (`protocol/schema/client-responses.json`), y `code` es uno de los de `ErrorCode` (`protocol/schema/error-codes.json`). El hub valida cada respuesta antes de enviarla (docs/decisions/0007).
  - Hub → cliente: `{ type, ts, payload }`.
- **Cliente → hub (implementado en la fase 1a)**:
  - `hello { token, lastSeq?, client? }` (`client`: `"android" | "desktop"`, 0051 §2)
  - `personas.list`, `sessions.list { personaId? }`
  - `session.start { personaId, projectDir, title?, text?, source?, attachments?, draftId?, nodeId? }`, `session.send { sessionId, text, mode: steer|queue, source?, attachments? }`, `session.interrupt { sessionId, text?, source? }` (sin `attachments`: para adjuntar con el agente ocupado se usa `send` con steer/queue), `session.stop`, `session.history { sessionId, afterSeq?, limit? }`. El `origin { client, foreground }` de start/send/interrupt lo pone el borde desde la conexión o lo reenvía el principal por `node.call`; el cliente no lo manda (0051 §2, protocolo 0.38.0). Con `source: "voice"`, el turno lleva `· dictado` en la línea de contexto (0051 §3). `POST /attachments` (multipart, `Authorization: Bearer`, un archivo por petición) con `sessionId` o `draftId` (exactamente uno) y `projectDir?` con `draftId`; responde `{ id, draftId?, sessionId?, name, mime, size, kind }` (0051 §4)
  - `permissions.list`, `permission.respond { requestId, decision, message?, remember? }`
- **Hub → cliente (implementado)**:
  - `welcome { hubVersion, protocolVersion, capabilities?, lastSeq, quota }` (`capabilities`: `voice`/`attachments` si el hub las tiene; `hubVersion` se queda por compatibilidad)
  - `session.event { seq, sessionId, ts, event }`, con `event.kind`: `user_message` (con `origin?`, `source?`, `attachments? [{ id, name, mime, size, kind }]` y el texto original sin la línea de contexto), `text_delta` (efímero, `seq: null`), `text`, `tool_use`, `tool_result`, `turn_end` (`success|error|interrupted`, coste, uso) y `runtime_error`
  - `session.status { sessionId, state }`
  - `permission.requested`, `permission.resolved { decision: allow|deny|expired }`
  - `quota`, `notice`
- **Kanban (implementado en la fase 2)**: `board.get`, `card.create`, `card.update`, `card.move { to, reason? }`, `card.assign`, `card.comment`, `evidence.attach`, `verdict.submit` y `card.review` (el hub lanza al revisor y registra su veredicto, docs/decisions/0019). Cada cambio emite `board.changed` con la tarjeta completa. Desde la app, el actor siempre es el humano.
- **Pendiente (fases 3–4)**: herramientas MCP del coordinador sobre el tablero y `memory.proposal(s)`.
- **Replay**: cada evento persistente lleva un `seq` **global** y monotónico (docs/decisions/0003). Al reconectar, la app manda `hello { lastSeq }` y recibe los eventos posteriores, más los permisos que siguen pendientes.
- **Push** (*implementado, docs/decisions/0005 y 0052*): opción (a), **WebSocket vivo** hacia Android en segundo plano (`push.notify`/`push.cancel`), con **ntfy** como modo antiguo en paralelo. Solo se notifica cuando ninguna app está en primer plano (`client.presence`): permisos pendientes, planes y preguntas que esperan, fin de turno, sesiones con error, veredictos nuevos y avisos. Protocolo 0.39.0: `push.notify { payload }`, `push.cancel { tag }`, `push.test {}` y `push.status {}`. Los botones Aprobar/Denegar llaman a `POST /push/permission` con una firma HMAC de un solo uso, así que el token del hub nunca sale del teléfono. En `detail: minimal` (por defecto), la notificación no lleva el comando y solo ofrece Denegar. Sin sección `push` en `config.yaml`, el WebSocket sigue notificando con `detail: minimal`.

## 15. Seguridad

- El hub escucha solo en `127.0.0.1` y en la IP de Tailscale. Nada público.
- El emparejamiento se hace con un QR que muestra el hub (token aleatorio de 256 bits). La app guarda el token en el Keystore de Android.
- Cada decisión de permiso queda registrada (quién, cuándo, qué).
- El hub nunca lee, copia ni guarda los tokens OAuth de Claude. La autenticación sigue siendo la del CLI oficial.

## 16. Legal (términos de Anthropic)

- Es de uso personal, con **tu** suscripción, y el SDK conduce el Claude Code oficial sin modificar. Anthropic tiene un artículo de soporte sobre usar el Agent SDK con tu plan.
- **Prohibido en este proyecto**: ofrecer Potion a otros con login de claude.ai, usar varias cuentas para esquivar límites, compartir credenciales o interceptar tokens.
- La política cambió varias veces en 2026. Antes de cada fase, se revisan `code.claude.com/docs/en/legal-and-compliance` y el artículo de soporte.

## 17. Recursos (16 GB compartidos)

- Hub: ~100–200 MB (por medir). Cada sesión de Claude: un proceso aparte de **~230 MB** recién arrancado (medido en el spike 04, con haiku y sin herramientas); crece con el contexto. Por defecto, 2 sesiones concurrentes (§6.1).
- Builds de la app: seguir `~/.claude/rules/ram.md` (`./gradlew --stop` al terminar si no hay otros builds; nada de `--no-daemon`).
- Emulador: solo `emulator-5556`, por turnos con `kvm-turn`.

## 18. Estructura del repo

```
potion/
  hub/                 # TypeScript sobre Bun: Agent SDK, bun:sqlite, Bun.serve (WebSocket)
  app/
    shared/            # KMP: modelos del protocolo, cliente WS, estado
    androidApp/
    desktopApp/
  protocol/            # JSON Schema + ejemplos (fixtures compartidos)
  roles/               # roles iniciales (§6)
  personas.example/    # personas de ejemplo (las reales viven en ~/.potion)
  skills/              # verify-potion-android, verify-potion-desktop, verify-feature, pstack/ (0045), …
  docs/
    SPEC.md
    UI-BRIEF.md
    features/
    decisions/         # ADRs
```

## 19. Fases y criterio de "hecho"

| Fase | Entrega | Hecho cuando |
|---|---|---|
| **0. Spikes** | Probar el SDK: streaming input, steer, interrupt, `canUseTool`, `reinitialize()` | Un script que demuestre cada punto, con su resultado anotado en `docs/decisions/` |
| **1a. Hub** ✅ | Hub con personas, N sesiones, chat, permisos, steer, interrupt, cuota y replay (docs/decisions/0003) | Un cliente abre una sesión, aprueba un Bash, hace steer e interrupt contra Claude real (`hub/scripts/smoke.ts`) |
| **1b. UI** ✅ prototipos aprobados (`design/prototypes`) | Pantallas del UI-BRIEF con fixtures (agente de diseño) | Previews de todas las pantallas y estados |
| **1c. App conectada** ✅ escritorio de punta a punta y móvil en un Pixel 9 (docs/decisions/0010) | Capa de datos KMP (modelos, cliente WS, estado) unida a la UI | Desde el móvil abres una sesión nueva, escribes, haces steer e interrupt, y apruebas un `Bash` con un botón |
| **2. Personas + kanban** ✅ (hub; tablero y evidencia en la app: docs/decisions/0013, 0014, 0015 y 0016) | `soul.md`, memoria, varias personas, tablero, push | Dos personas con memoria propia; una tarjeta recorre el tablero; llega una notificación con acciones |
| **3. Coordinador** ✅ (docs/decisions/0008) | MCP `potion`, roles y reglas de transición | El coordinador lanza 2 workers en worktrees, le cambias la tarea a uno a través del coordinador, y nada llega a "Verificado" sin un PASS ajeno |
| **4. Verificación + evals** ✅ (docs/decisions/0009 y 0019: la tarjeta real la hicieron Ada, Kai y Rex) | `control-android`, feature map, revisor con opencode, eval a ciegas, `decisions.tsv` | Una tarjeta real de la app pasa con video y capturas; el revisor puntúa dos variantes de un `soul.md` a ciegas |

## 20. Tareas pendientes

| Prioridad | Tarea | Dónde |
|---|---|---|
| 🟠 **Importante** | **Los debates tienen que servir para algo.** Hoy son personas discutiendo hasta que pasan o se acaban los turnos (0021); verlas debatir no basta. Un debate empieza con un **objetivo** y termina con un **resultado** que se pueda usar. Ejemplos: «elegir entre A y B», con la opción ganadora y sus motivos; un borrador de decisión para `docs/decisions/`; tarjetas nuevas en el tablero con lo acordado; una lista de riesgos o de preguntas abiertas. Al cerrarlo, alguien (el coordinador o una persona que haga de moderadora) redacta ese resultado, y tú lo apruebas o lo descartas, como una propuesta de memoria. | docs/decisions/0021 y 0047; contrato en `docs/features/debates.md` |
| 🔴 **URGENTE — muy importante** | **Sombreros por rol en las mascotas.** Cada rol lleva el suyo: coordinador, gorra de capitán; worker, casco de obra; verificador, gorra de detective; revisor, birrete. Después: que cada persona elija su sombrero en el editor (`hat` en `persona.yaml`) y que se le caiga al recibir un golpe en las peleas. | PR #19, docs/decisions/0023 |

## 21. Preguntas abiertas

1. ~~Nombre~~: decidido, **Potion**.
2. ~~Push~~: decidido, **ntfy** (docs/decisions/0005).
3. ¿El ID exacto del modelo de OpenCode Go para el revisor?
4. ~~Runtime del hub~~: decidido, **Bun** (ver `docs/decisions/0002-stack-hub.md`).
5. ¿Importar pstack entero o solo un subconjunto (show-me-your-work, create-verification-skill, interrogate, correct, reflect)?
