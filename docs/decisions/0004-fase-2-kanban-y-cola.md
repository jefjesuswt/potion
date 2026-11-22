# 0004 — Fase 2 (hub): kanban con guardrails y cola de sesiones

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Alcance

Esta es la parte del hub de la fase 2: el tablero kanban con sus reglas y la cola de sesiones. **Queda fuera el push**, que espera la decisión ntfy/UnifiedPush vs FCM (SPEC §20, pregunta 2). Las personas con memoria ya existían desde la fase 1a.

## Diseño

- **`card-rules.ts`**: funciones puras (`canMove`, `hasIndependentPass`, `statusAfterVerdict`). Cada rechazo devuelve un `code` estable y un motivo legible, para que la UI lo explique en el momento.
- **`BoardService`**: casos de uso. Aplica las reglas, guarda y emite `board.changed`. De las sesiones solo conoce una interfaz mínima (`SessionLookup.exists`), así que no depende de `SessionService`.
- **`CardRepository`**: una tarjeta por fila, como documento JSON. Siempre se lee y se escribe entera, y con un solo usuario no hace falta normalizar.
- **`Actor`** (`human` | `session`): todo lo que llega por la app es humano. Las sesiones actuarán vía MCP en la fase 3, con las mismas reglas.
- **`SessionQueue`**: una FIFO aparte. `SessionService` la drena cuando una sesión se detiene o su proceso termina.
- **`DomainError`**: `ApiError`, `SessionError` y `BoardError` heredan de esta base compartida. El servidor WebSocket ya no tiene que conocer cada tipo de error.

## Decisiones

1. **→ verified** exige que el último veredicto sea PASS, que no lo haya dado la sesión owner y que se apoye en al menos una evidencia. Un PASS así lleva la tarjeta de *review* a *verified* automáticamente.
2. **→ done** solo lo hace el humano en la v1. Una regla por proyecto queda para más adelante.
3. **FAIL** devuelve a *in_progress* (desde *review* o *verified*). **BLOCKED** bloquea, con el motivo del veredicto.
4. **→ blocked** exige motivo y se entra desde cualquier columna salvo *done*. Desde *blocked* se vuelve a *backlog*, *ready* o *in_progress*.
5. **Evidencia**: la ruta debe existir en disco. Las rutas relativas se resuelven contra el `projectDir` de la tarjeta.
6. **Cola**: sin hueco, una sesión nueva queda `queued` (estado nuevo en la máquina de estados) y el hub avisa de su posición con un `notice`. Solo se encola si hay alguna sesión viva que vaya a liberar hueco; si no (p. ej. por poca RAM con cero sesiones), se rechaza con `capacity`. Escribir en una sesión en cola da `not_live`. Reanudar una sesión detenida sin hueco sigue rechazándose.
7. **Versión del protocolo**: pasa a `0.2.0`.

## Verificación

- `bun test`: 45 tests. Los nuevos cubren:
  - las reglas puras;
  - una tarjeta que recorre el tablero completo por WebSocket, con el guardrail rechazando `verified` sin PASS;
  - FAIL y BLOCKED;
  - la cola: arranca sola al liberarse hueco, se cancela al detenerla y se rechaza sin sesiones vivas;
  - la coherencia de `board.json` con el guardrail.
- Test de mutación: quitar la condición "el PASS no puede ser del owner" hace fallar los 2 tests esperados.
- El test antiguo "límite de concurrencia → rechazo" se cambió a "→ en cola", porque el comportamiento cambió a propósito.
- Fixtures nuevos para la UI: `protocol/examples/board.json` (las 7 columnas) y una sesión `queued` en `sessions.json`.

## Pendiente

- Push con acciones Aprobar/Denegar (decidir ntfy o FCM).
- Herramientas MCP del coordinador sobre el tablero (fase 3).
