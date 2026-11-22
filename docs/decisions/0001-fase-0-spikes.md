# 0001 — Fase 0: spikes del Agent SDK

- **Fecha**: 2026-11-22
- **Estado**: aceptado
- **Entorno**: Agent SDK `@anthropic-ai/claude-agent-sdk` 0.3.330 · Claude Code 2.1.330 (binario instalado, vía `pathToClaudeCodeExecutable`) · Node 26 · modelo `haiku` (claude-haiku-5-5) · `settingSources: []`
- **Scripts**: `hub/spikes/01-steer.ts` … `04-sessions.ts`. Los logs completos se generan en `hub/spikes/out/*.jsonl` (no versionados).

## Pregunta

¿El Agent SDK nos da, con un comportamiento verificable, lo que Potion necesita para chat en vivo, steer, interrupt, permisos remotos, varias sesiones por persona y un medidor de cuota?

## Resultados

| # | Qué | Resultado |
|---|---|---|
| 01a | Steer con `priority: "next"` mientras corre una herramienta | ✅ El mensaje se lee **en el mismo turno, al terminar la herramienta en curso**. El agente dejó de ejecutar los comandos que faltaban y respondió `STEER-OK`. Un solo resultado |
| 01b | Mensaje con `priority: "later"` | ✅ Espera a que termine el turno (`FIN`) y abre un turno nuevo (`STEER-OK`). Dos resultados, mismo `session_id` |
| 02a | `interrupt()` durante un `sleep 20` | ✅ Resuelve en ~30 ms con `{"still_queued":[]}`. La herramienta se corta ("The user doesn't want to proceed…") y el turno termina como `error_during_execution`. El mensaje siguiente se responde con normalidad: **la sesión sigue viva** |
| 02b | Mensaje con `priority: "now"` (sin `origin`) | ⚠️ **No interrumpió**: la herramienta corrió los 20 s completos y el mensaje se respondió en un turno nuevo. Esto contradice la doc ("without that origin: interrupts the turn"). **Decisión: interrumpir siempre con `interrupt()`** |
| 03a | Campos de `canUseTool` en un `Write` | `requestId`, `toolUseID`, `displayName`, `description` y `suggestions` (`setMode → acceptEdits`, destino `session`). No llegaron `decisionReason`, `blockedPath` ni `defaultToNo`: son opcionales, y la UI debe funcionar sin ellos |
| 03b | `deny` con mensaje | ✅ El agente recibe el texto como resultado de la herramienta. Haiku no siguió la sugerencia ("usa b.txt"): reintentó una vez el mismo archivo y luego informó el error |
| 03c | Permiso pendiente | ✅ La promesa queda abierta sin límite de tiempo y el turno espera. Al resolverla con `allow`, el archivo se escribe |
| 03d | `reinitialize()` con un permiso pendiente | ℹ️ Resuelve al instante con datos útiles (`account`, `models`, `pid`, `claude_code_version`, `current_permission_mode`…), pero **no re-despacha** el permiso pendiente mientras la conexión siga viva. Según la doc, eso solo pasa después de un corte del transporte. **Decisión**: el hub guarda los permisos pendientes y se los reenvía a la app. `reinitialize()` no se usa en el flujo normal |
| 04a | Sesión nueva de la misma persona | ✅ No conoce el secreto de la sesión anterior (`NO-SE`) |
| 04b | `resume: <session_id>` | ✅ Recuerda el secreto (`CALABAZA`), con el mismo `session_id`. Corrió **en paralelo** con la 04a sin problemas |
| 04c | `systemPrompt: { preset: "claude_code", append: soul }` | ✅ Las 3 respuestas siguieron la regla del soul (firmar "— Kai"), incluida la reanudada |
| 04d | RAM por proceso | **~226 MB** de RSS recién arrancado (haiku, `tools: []`). Hay que volver a medir con herramientas y contexto real |
| 04e | Uso por resultado | `usage` (input, output, cache read/creation, thinking), `modelUsage` por modelo (con `costUSD`, `contextWindow`) y `total_cost_usd`. Sin herramientas, el system prompt ocupa unos ~4k tokens |
| 01–04 | Cuota de la suscripción | ✅ `rate_limit_event` trae `unifiedWindows.five_hour.utilization` (p. ej. 0.16 → 0.19) y `seven_day.utilization`, con `resetsAt`. **Es la utilización de toda la cuenta** (incluye otras sesiones), no solo la de Potion |

Costo total de los spikes: menos de US$0.05 de equivalente API, con haiku.

## Decisiones

1. **Steer** = `priority: "next"`. **Encolar** = `priority: "later"`. **Interrumpir** = `interrupt()` y luego el mensaje. `priority: "now"` no se usa.
2. El hub es la fuente de verdad de los **permisos pendientes**: los guarda por `requestId` y los reenvía a la app al reconectar.
3. Si el hub se reinicia, los procesos hijos mueren y sus permisos pendientes se marcan como expirados. La sesión se reanuda con `resume`.
4. El **medidor de cuota** de la app lee `rate_limit_event` (5 h y 7 días). El umbral de §6.1 se aplica sobre esa utilización.
5. Cada sesión nueva de una persona = `query()` nueva con el mismo `systemPrompt.append` (soul + memoria). Continuar una sesión = `resume`.
6. Se usa el binario oficial instalado (`pathToClaudeCodeExecutable`), no el que trae el SDK.

## Pendiente para la fase 1

- Medir la RAM con herramientas reales, contexto largo y 2 sesiones concurrentes durante un rato.
- Probar `priority: "now"` con `origin: { kind: "human" }` (la doc dice que se comporta distinto).
- Ver cómo se comportan `settingSources` y los hooks del usuario cuando no aislamos la sesión (`settingSources` por defecto).
- El paquete `esbuild` (dependencia de `tsx`) tiene su postinstall bloqueado por la política de `npm install-scripts`. Los spikes funcionaron igual, pero hay que revisarlo antes de montar el build del hub.
