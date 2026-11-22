# Potion

Potion es un hub local con una app (Android + escritorio Linux) para trabajar con un equipo de agentes de Claude Code. Cada agente tiene identidad, memoria y varias sesiones, y el equipo se coordina con un kanban, permisos con botones y verificación con evidencia.

El nombre es un homenaje a poteto (Lauren Tan), cuyo *Loops You Can Trust* y pstack inspiran el flujo.

## Documentos

- [docs/SPEC.md](docs/SPEC.md): especificación (arquitectura, roles, protocolo, fases).
- [docs/UI-BRIEF.md](docs/UI-BRIEF.md): encargo de UI para el agente de diseño.

## Estructura

| Carpeta | Contenido |
|---|---|
| `hub/` | Hub en TypeScript sobre Bun (Agent SDK, bun:sqlite, WebSocket) |
| `app/shared/` | Kotlin Multiplatform: protocolo, cliente WebSocket, estado y UI compartida |
| `app/androidApp/` | App Android (Compose + Material 3) |
| `app/desktopApp/` | App de escritorio Linux (Compose Multiplatform) |
| `protocol/` | Contrato app ↔ hub: JSON Schema (`schema/`) y fixtures (`examples/`) |
| `roles/` | Roles base: coordinador, worker, verificador y revisor |
| `personas.example/` | Personas de ejemplo (las reales viven en `~/.potion/personas/`) |
| `skills/` | control-android, control-glass, verify-feature… |
| `docs/features/` | Feature map, un archivo por feature |
| `docs/decisions/` | ADRs y resultados de los spikes |

## Estado

- Fase 0 (spikes del SDK) ✅ — `docs/decisions/0001`.
- Fase 1a (hub) ✅ — `docs/decisions/0003`. Ver [hub/README.md](hub/README.md).
- Fase 2, parte del hub ✅: kanban con guardrails y cola de sesiones (`docs/decisions/0004`), y push con ntfy (`docs/decisions/0005`).
- Fase 3 (coordinador, roles, herramientas MCP, worktrees) ✅ — `docs/decisions/0008`.
- Fase 4, parte del hub (runtime opencode, evals a ciegas, skills `control-android` y `verify-feature`) ✅ — `docs/decisions/0009`. Falta verificar una tarjeta real de la app (necesita la 1c).
- En paralelo: 1b (UI, agente de diseño) y 1c (app conectada). Ver SPEC §19.

## Skills para los agentes

`skills/` trae `control-android` y `verify-feature`. Para que las use Claude Code, enlázalas, por ejemplo:

```bash
ln -s "$PWD/skills/control-android" ~/.claude/skills/control-android
```
