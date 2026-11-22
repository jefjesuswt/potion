# 0006 — Casos tristes y bloque A de la auditoría

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Contexto

Después de la fase 2 se hicieron dos revisiones en paralelo:
- una pasada sistemática de **casos tristes**, a cargo de un subagente (Sonnet) que escribió tests y corrigió bugs;
- una **auditoría de arquitectura independiente**, a cargo de otro subagente (Opus), de solo lectura y sin conocer las conclusiones previas.

La auditoría dejó 16 hallazgos. Esta decisión recoge los arreglos de los casos tristes y el **bloque A** de la auditoría: bugs de concurrencia y de estados. Los bloques B, C y D quedan pendientes (ver abajo).

## Cambios de comportamiento

| Situación | Antes | Ahora |
|---|---|---|
| Un `persona.yaml` mal escrito | `personas.list` fallaba entero | Se omite esa persona (con un aviso en el log). Arrancarla da `invalid_persona` |
| Sesión en cola cuya persona ya no existe, o el runtime falla al arrancar | La cola se rompía y `stop()` devolvía error | Esa sesión pasa a `error` con un `runtime_error`, y la cola sigue |
| Fallo al **reanudar** una sesión | La sesión se quedaba en `starting` | Pasa a `error` con su motivo, y la petición da `not_live` |
| Segundo `hello` en la misma conexión | Repetía welcome y replay | `already_authenticated` |
| `card.assign` con personas inexistentes | Se aceptaba | `not_found` |
| Evidencia fuera del proyecto o de `POTION_HOME` (también con `..` o symlink) | Se aceptaba cualquier ruta | `invalid_path` |
| Título con solo espacios | Se aceptaba | `invalid_payload` |
| `config.yaml` inválido | Error de zod ilegible | Mensaje con el campo que falla y salida con código 1 |
| **Apagar el hub** con sesiones en cola | Las arrancaba (procesos `claude` nuevos) justo antes de cerrar la base | Las deja `stopped` sin arrancarlas |
| **Interrumpir una sesión `idle`** | El turno siguiente salía como `interrupted` | No se llama al runtime. El mapper solo marca la interrupción si hay un turno en curso |
| Permiso cuya señal ya llega abortada | Quedaba pendiente para siempre (y mandaba push) | Caduca al momento y no se anuncia |
| Varios permisos a la vez en una sesión | Volvía a `running` con el primero | Vuelve a `running` cuando no queda ninguno pendiente |
| Orden en el fin de turno | Se publicaba `turn_end` con la sesión todavía en `running` | El estado cambia antes de publicar |
| Transiciones de estado | Dos atajos se saltaban la tabla (`starting → idle`, `stopped/error → starting`) | Señales explícitas `ready` y `resumed`. `setState` solo se llama desde `signal` |
| Excepción dentro de `onExit` en el adaptador de Claude | Se tragaba y `onExit` se llamaba dos veces | `onExit` se llama una sola vez, fuera del `try` |

## Verificación

- `bun test`: **93 tests** (55 previos, 30 de casos tristes y 8 de regresión del bloque A), sin fallos en ejecuciones repetidas.
- **Prueba de mutación** de cada arreglo: se revierte y algún test falla. Hecho con los 7 arreglos del bloque A y con los del subagente de casos tristes.
- El runtime falso ahora es más realista: solo cierra un turno al interrumpir si había uno en curso. El falso anterior ocultaba el bug del interrupt en `idle`.
- **No cubierto por tests**: el arreglo de `onExit` fuera del `try` en `ClaudeRuntime`, porque necesita el SDK real. Se revisó a mano.

## Pendiente de la auditoría

- ✅ **B** hecho en docs/decisions/0007. **B, antes del cliente Kotlin**: respuestas tipadas en el protocolo (`ack.result` hoy es `unknown`) y un `ErrorCode` enum.
- ✅ **C** hecho en docs/decisions/0008. **C, al empezar la fase 3**:
  - un único despacho de comandos con `ctx.actor` sacado de la conexión;
  - eventos de dominio en el bus (`verdict.submitted`, `session.turn_ended`), que eliminan la heurística de 2 s del push;
  - consumidores con efectos despachados de forma asíncrona.
- 🟡 **D**: la división de `SessionService` está hecha (docs/decisions/0007); faltan `AgentSpec` y `RuntimeRegistry`. **D, en las fases 3 y 4**:
  - partir `SessionService` en máquina de estados, `LiveSession`, `SessionScheduler` y `RuntimeEventBridge`;
  - un `AgentSpec` neutral y un `RuntimeRegistry` para opencode.
- **Otros menores**:
  - caducidad en la firma de los botones del push;
  - liberar las funciones de baja y los temporizadores en `close()`;
  - `shared/safe-equal.ts`, `Clock` e `IdGen`;
  - `welcome` con `replayTruncated`.
