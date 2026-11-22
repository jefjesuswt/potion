# 0002 — Stack del hub: TypeScript sobre Bun

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Contexto

El hub conduce sesiones de Claude Code, guarda estado (personas, sesiones, kanban, permisos, event log) y sirve WebSocket a la app. Las alternativas evaluadas fueron Go, Rust y TypeScript (sobre Node o Bun).

El factor decisivo es que el **Agent SDK oficial** solo existe para TypeScript y Python. Todo lo verificado en la fase 0 (0001) depende de él: steer con `priority`, `interrupt()`, `canUseTool` y `rate_limit_event`. Un hub en Go o en Rust tendría que reimplementar el protocolo de control del CLI, que no es un contrato público estable, y Claude Code publica versiones casi a diario.

## Decisión

- **Lenguaje**: TypeScript, en un solo proceso.
- **Runtime**: **Bun** (probado con 1.4.4).
- **Piezas de Bun**: `bun:sqlite` para la persistencia, `Bun.serve` con WebSocket para la API y `bun test` para los tests. Bun ejecuta TypeScript directamente, sin `tsx` ni paso de build.
- **Typecheck**: `bun run typecheck` (`tsc -p .`, con `noEmit`).
- **Versión del SDK fijada** en `0.3.330`, la que se verificó. Se sube a propósito, volviendo a correr los spikes.
- El runtime de agente vive detrás de una interfaz (`AgentRuntime`), con un adaptador para Claude (SDK) y otro para opencode. Si algún día hace falta otro lenguaje, solo se reescribe esa parte.

## Verificación

Los 4 spikes de la fase 0 se volvieron a ejecutar con `bun` y dieron los mismos resultados que en Node:
- steer `next` → `STEER-OK` en el mismo turno;
- `interrupt()` → `{"still_queued":[]}` y luego `POST-INTERRUPT`;
- permisos: deny, permiso pendiente y allow, y `reinitialize()` sin re-despacho;
- sesiones: nueva sin contexto, `resume` con contexto, soul respetado, ~226 MB por proceso.

## Consecuencias

- Desaparece el postinstall bloqueado de `esbuild`, porque ya no se usa `tsx`.
- Las dependencias se gestionan con `bun install` (`bun.lock`). No se usa `package-lock.json`.
- Descartado: Go (sería la opción si no dependiéramos del SDK; quedaría como hub en Go + un runner en TS) y Rust (garantías que este orquestador de I/O no necesita, a cambio de iterar más lento y de compilaciones pesadas en RAM).
