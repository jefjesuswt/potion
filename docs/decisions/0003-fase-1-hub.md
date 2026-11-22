# 0003 — Fase 1a: hub con chat, permisos, steer e interrupt

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Alcance

La fase 1 se divide en tres partes:
- **1a (esta)**: el hub completo para chat en vivo, permisos con respuesta remota, steer, interrupt, varias sesiones por persona, reanudar sesiones, cuota y replay al reconectar.
- **1b**: la UI, que hace el agente de diseño a partir de `docs/UI-BRIEF.md`, con los fixtures de `protocol/examples/`.
- **1c**: la capa de datos de la app (KMP: modelos desde `protocol/schema`, cliente WebSocket, estado), que conecta la UI con el hub.

## Diseño

- **Puertos y adaptadores**: `AgentRuntime` es el puerto, y `ClaudeRuntime` el único adaptador por ahora (opencode llegará en la fase 4). `SessionService` no conoce ni el SDK ni WebSocket.
- **Una responsabilidad por pieza**:
  - `SessionService`: casos de uso.
  - `nextState`: máquina de estados pura.
  - `CapacityGuard`: concurrencia y RAM.
  - `SessionEventRecorder`: log + bus.
  - `PermissionBroker`: permisos pendientes.
  - `QuotaMeter`: cuota.
  - `Router` + handlers por dominio, y `startWsServer` para transporte y auth.
  - `broadcastBus`: bus → clientes.
- **Raíz de composición** en `src/app.ts`. La usan `main.ts`, los tests y el smoke test, todos con el mismo cableado.
- **Protocolo**: los esquemas zod son la fuente de verdad. `bun run schema` genera los JSON Schema para Kotlin, y un test de contrato valida los fixtures de la UI.

## Decisiones

1. **`seq` global** (no uno por sesión). La app reconecta con `hello { lastSeq }` y recibe todo lo posterior. Es más simple, y basta para un solo usuario.
2. **`text_delta` es efímero**: se emite en vivo, pero el log guarda solo `text` completo.
3. **Interrupt con texto**: el hub espera el `turn_end` del turno cortado (como mucho 5 s) antes de enviar el mensaje nuevo. Sin eso, el cierre del turno viejo llegaba después y la sesión quedaba `idle` mientras trabajaba. Lo encontró el smoke test real, y quedó cubierto por un test de regresión.
4. **Comandos inofensivos**: Claude Code aprueba solo comandos como `sleep` o `echo` sin pasar por `canUseTool`. Los permisos solo llegan a la app para lo que modifica algo.
5. **`settingSources: ["user", "project", "local"]`** en producción: las sesiones respetan tu `CLAUDE.md`, tus reglas y el `CLAUDE.md` del proyecto. El smoke test usa `[]` para aislarse.
6. **Sin capacidad, se rechaza** (`code: capacity`) en vez de encolar. La cola de sesiones queda para la fase 2.
7. **Al arrancar el hub**, las sesiones que quedaron abiertas pasan a `stopped` y los permisos pendientes a `expired`. Escribir en una sesión detenida la reanuda con `resume`.
8. **Auth**: `hello` con un token de 256 bits (comparación en tiempo constante), con 5 s de plazo y cierre con 4003 si es inválido. El hub escucha en `127.0.0.1` por defecto.

## Verificación

- `bun test`: 35 tests (unitarios, integración del hub con `FakeRuntime` y contrato de fixtures). Un test de mutación (romper `running --turn_end--> idle`) hizo fallar los 2 tests esperados.
- `bun scripts/smoke.ts`, con Claude real (haiku), dio 5 de 5:
  - permiso de Bash aprobado desde el cliente;
  - steer obedecido en el mismo turno (`STEER-OK`, sin ejecutar los comandos restantes);
  - interrupt → `interrupted`;
  - la sesión sigue viva (`POST-INTERRUPT`);
  - la cuota llegó al cliente.

## Pendiente

- La cola de sesiones cuando no hay capacidad (fase 2).
- El tablero (kanban) en el protocolo (fase 2).
- Medir la RAM del hub con sesiones reales durante un rato.
