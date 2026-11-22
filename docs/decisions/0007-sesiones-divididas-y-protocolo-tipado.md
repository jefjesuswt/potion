# 0007 — `SessionService` dividido y protocolo con respuestas tipadas

- **Fecha**: 2026-11-22
- **Estado**: aceptado
- **Origen**: bloques D (parcial) y B de la auditoría (docs/decisions/0006)

## 1. División de `SessionService` (bloque D)

Tenía 290 líneas y 10 dependencias, y mezclaba casos de uso, estado, admisión, cola, traducción de eventos del runtime y esperas de turno. Además, la fase 3 iba a cargarle más cosas. Queda así:

| Pieza | Responsabilidad |
|---|---|
| `SessionService` (214 líneas, 8 deps) | Solo casos de uso que **cambian** sesiones: `start`, `send`, `interrupt`, `stop`, `stopAll` |
| `SessionQueries` | Lecturas: `list` e `history`, directas a los repositorios |
| `SessionStatus` | **Único** punto que cambia el estado: tabla de transiciones, persistencia y `session.status` |
| `SessionScheduler` | Admisión (`admit` / `requireSlot`), cola y siguiente en arrancar. Al apagarse, no admite nada |
| `RuntimeEventBridge` | Traduce `RuntimeCallbacks` en efectos (log, estado, cuota, permisos). El ciclo de vida lo deja a `LifecycleHooks` |
| `LiveSession` | El `AgentSession` vivo, con sus esperas de fin de turno. Al detenerse, las libera y limpia sus temporizadores |
| `SessionError` | En su propio archivo, para evitar ciclos entre piezas |

Además, `onExit` y `failToStart` repetían la misma limpieza, que ahora vive en `markEnded`.

**Sin cambios de comportamiento**: pasan los 93 tests previos. La prueba de mutación de los arreglos del bloque A se repitió en su nueva ubicación. Esa prueba destapó que el indicador `closed` del scheduler era código muerto. Ahora tiene un uso real (mientras el hub se apaga no se admiten sesiones) y su propio test.

Quedan para la fase 4 el `AgentSpec` neutral y el `RuntimeRegistry`.

## 2. Respuestas y códigos de error tipados (bloque B)

- **`ClientResponses`** (`protocol/client-responses.ts`): para cada mensaje del cliente, el esquema exacto de `ack.result`. Las respuestas vacías son `null`. El compilador obliga a que cada tipo de mensaje tenga respuesta (`satisfies Record<ClientMessageType, …>`) y a que cada handler devuelva lo que su esquema dice.
- **El `Router` valida cada respuesta** antes de enviarla:
  - si una respuesta no cumple el contrato, se corta como `internal` y se registra en el log;
  - los campos de más se eliminan, así que no se puede filtrar estado interno por accidente (por ejemplo, el `soul` o la ruta de una persona).
- **`ErrorCode`** (`protocol/error-codes.ts`): enum con los 20 códigos que existen. `DomainError` solo acepta códigos de ese enum, así que inventarse uno nuevo es un error de compilación.
- `bun run schema` genera ahora también `protocol/schema/client-responses.json` y `error-codes.json`, para el cliente Kotlin.
- **Protocolo 0.3.0**: `ack.result` siempre está presente (antes podía faltar en respuestas vacías).

## Verificación

- `bun test`: 98 tests (94 + 4 del contrato del router), con la validación de respuestas activa en todos.
- Prueba de mutación: quitar la limpieza de campos en el router hace fallar el test esperado.
