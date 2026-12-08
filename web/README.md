# web/ — UI única (Fase 0, tarjeta 0.1)

React + TypeScript + Vite. Una sola implementación de todas las pantallas;
los puentes nativos (Tauri / WebView Android) solo exponen capacidades
(`src/bridge/`). Plan: `docs/web-migration.md`; decisión `0054`.

## Comandos

- `bun run gen` — regenera `src/protocol/gen.ts` desde `protocol/schema/*.json`
- `bun run build` — `--check` + build Vite a `dist/` (lo sirve el hub en 0.2)
- `bun run typecheck` — `tsc --noEmit`
- `bun test` — unitarios (HubClient con socket falso, protocolo, tema)

## Estado

0.1: esqueleto (tema, router, `HubClient` hello/lastSeq/backoff/presence) +
tipos generados del protocolo. Chat, sesiones y tablero llegan en Fase 1.
