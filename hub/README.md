# Potion hub

Proceso local, en TypeScript sobre Bun, que conduce sesiones de Claude Code (Agent SDK oficial, con tu binario `claude`) y las expone a la app por WebSocket. La especificación está en [../docs/SPEC.md](../docs/SPEC.md) y las decisiones en [../docs/decisions/](../docs/decisions/).

## Uso

```bash
bun install
bun run start          # escucha en ws://127.0.0.1:7317/ws
bun test               # tests con runtime falso: no gastan cuota
bun run typecheck
bun run schema         # regenera ../protocol/schema/*.json desde los esquemas zod
bun scripts/smoke.ts   # prueba real con haiku: permisos, steer, interrupt (gasta un poco de cuota)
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
```

## Mapa del código

| Carpeta | Responsabilidad |
|---|---|
| `src/protocol/` | Esquemas zod del protocolo (fuente de verdad) |
| `src/api/` | WebSocket: auth (`token-store`), sobre, router, handlers por dominio, broadcaster del bus |
| `src/sessions/` | Casos de uso de sesión, máquina de estados, control de capacidad, registro de eventos |
| `src/permissions/` | Broker de permisos pendientes |
| `src/quota/` | Medidor de cuota (`rate_limit_event`) |
| `src/personas/` | Carga de personas y composición del prompt (soul + memoria) |
| `src/runtime/` | Puerto `AgentRuntime` y adaptador de Claude (`claude/`) |
| `src/store/` | SQLite: migraciones y repositorios |
| `src/shared/` | Piezas reutilizables: `InputQueue`, `EventBus`, `summarizeToolInput`, `findExecutable` |
| `src/client/` | `HubClient`: cliente del protocolo (tests, smoke, CLI) |
| `src/app.ts` | Raíz de composición (inyección de dependencias) |
| `test/` | Tests unitarios, de integración (hub completo con `FakeRuntime`) y de contrato de fixtures |
| `spikes/` | Experimentos de la fase 0 |
