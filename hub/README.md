# Potion hub

Proceso local, en TypeScript sobre Bun, que conduce sesiones de Claude Code (Agent SDK oficial, con tu binario `claude`) y las expone a la app por WebSocket. La especificación está en [../docs/SPEC.md](../docs/SPEC.md) y las decisiones en [../docs/decisions/](../docs/decisions/).

## Uso

```bash
bun install
bun run start          # escucha en ws://127.0.0.1:7317/ws
bun test               # tests con runtime falso: no gastan cuota
bun run typecheck
bun run schema         # regenera ../protocol/schema/*.json desde los esquemas zod
bun scripts/smoke.ts          # prueba real con haiku: permisos, steer, interrupt (gasta un poco de cuota)
bun scripts/smoke-phase3.ts   # prueba real del coordinador: 2 workers en worktrees, cambio de tarea vía coordinador
bun scripts/eval-souls.ts --base kai --judge rex --task t.md --a a.md --b b.md   # eval a ciegas de dos soul.md
```

En el primer arranque se crea `~/.potion/` (o `$POTION_HOME`) con:
- `token`: token de emparejamiento, permisos 0600;
- `hub.sqlite`: sesiones, eventos y permisos;
- `personas/`: una carpeta por persona. Ver el ejemplo en [../personas.example/kai](../personas.example/kai).

`~/.potion/config.yaml` es opcional:

```yaml
host: 127.0.0.1          # o la IP de Tailscale
port: 7317
maxConcurrentSessions: 2
minFreeMemoryMb: 2048
claudeExecutable: /ruta/a/claude   # por defecto, el del PATH
push:                    # opcional; sin esto no hay notificaciones
  ntfyUrl: https://ntfy.sh          # mejor tu propia instancia
  topic: potion-cambia-esto-por-algo-largo
  hubUrl: http://100.x.y.z:7317     # cómo llega el teléfono al hub (Tailscale)
  detail: minimal                   # full = con comando y botón Aprobar
```

### Probar las notificaciones

1. Instala la app **ntfy** en el teléfono y suscríbete a tu `topic` (en tu servidor o en ntfy.sh).
2. Pon `host` y `hubUrl` con la IP de Tailscale del PC, para que el teléfono llegue al hub.
3. Arranca el hub (`bun run start`) y abre una sesión que pida un permiso, sin la app de Potion en primer plano. Te llega la notificación, y **Denegar** (o **Aprobar** con `detail: full`) responde al agente.

Detalles y seguridad: [docs/decisions/0005](../docs/decisions/0005-push-con-ntfy.md).

## Mapa del código

| Carpeta | Responsabilidad |
|---|---|
| `src/protocol/` | Esquemas zod del protocolo (fuente de verdad): mensajes, respuestas (`ClientResponses`) y códigos de error (`ErrorCode`) |
| `src/api/` | WebSocket: auth (`token-store`), sobre, router, handlers por dominio, broadcaster del bus |
| `src/sessions/` | `SessionService` (casos de uso), `SessionQueries` (lecturas), `SessionStatus` (estado), `SessionScheduler` (admisión y cola), `RuntimeEventBridge` (eventos del runtime), `LiveSession`; ver docs/decisions/0007 |
| `src/board/` | Kanban: reglas de movimiento puras (`card-rules`) y casos de uso (`BoardService`) |
| `src/permissions/` | Broker de permisos pendientes |
| `src/coordinator/` | `HubToolset` (herramientas MCP "potion" sobre el Router) y `CoordinatorNotifier` (aviso a la sesión madre) |
| `src/roles/` | Roles (`roles/*.yaml` del repo, override en `~/.potion/roles/`) |
| `src/workspace/` | `WorktreeManager`: un git worktree por worker |
| `src/push/` | Push: puerto `PushNotifier`, adaptador ntfy, firma de botones, ruta `/push/permission` y `PushDispatcher` |
| `src/quota/` | Medidor de cuota (`rate_limit_event`) |
| `src/personas/` | Carga de personas y composición del prompt (soul + memoria) |
| `src/runtime/` | Puerto `AgentRuntime` (con `capabilities`), `RuntimeRegistry`, adaptadores `claude/` y `opencode/`, y `runOnce` |
| `src/evals/` | `EvalRunner`: dos variantes de un soul.md, juez a ciegas, resultado en `~/.potion/evals/` |
| `src/store/` | SQLite: migraciones y repositorios |
| `src/shared/` | Piezas reutilizables: `InputQueue`, `EventBus`, `DomainError`, `summarizeToolInput`, `findExecutable` |
| `src/client/` | `HubClient`: cliente del protocolo (tests, smoke, CLI) |
| `src/app.ts` | Raíz de composición (inyección de dependencias) |
| `test/` | Tests unitarios, de integración (hub completo con `FakeRuntime`) y de contrato de fixtures |
| `spikes/` | Experimentos de la fase 0 |
