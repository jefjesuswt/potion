# 0031 — Arena best-of-N

## Contexto
Los gates y el revisor ya son fiables (fases A–C), así que lanzar varios intentos de la misma tarjeta y quedarse con el mejor sale barato.

## Decisión
- **Dónde vive.** `Card.arena` va dentro de la tarjeta, no en una entidad aparte: `board.changed` ya la manda en vivo y no hace falta otro store.
- **Intentos.** Uno por persona (2 o 3), cada uno en su worktree (`potion/<id>`), con el brief de la tarjeta. El brief no dice que compite, igual que en las evals.
  - Si un intento pasa del tope de concurrencia, el `CapacityGuard` lo encola.
- **Al acabar el turno de un intento** se corren sus gates con `GateService.probe` (no toca el `gateRun` de la tarjeta, que aún no tiene owner) y se calcula su diff (+x −y).
- **El juicio** empieza cuando han acabado todos. Lo hace `blindJudge`, extraído de `EvalRunner` (regla 1) y generalizado a 3 etiquetas.
  - El juez ve, de cada intento, sus gates, su diff y su evidencia (`reviewMaterial`), pero nunca quién lo hizo.
  - Por defecto, el juez es la persona `revisor`.
  - Si el juez falla, la arena queda "decided" con el error y se elige a mano.
- **Promote.** La sesión ganadora pasa a ser la owner y la tarjeta pasa a In progress; desde ahí sigue el flujo normal (gates de review, revisor, verified). Los demás intentos se paran y sus worktrees y ramas se borran.
- **Discard.** Igual, pero con todos los intentos.

## Lo que encontró la demo
- **opencode no respetaba el `cwd` del proceso.** Trabajaba en la carpeta desde la que arrancó el hub, y un intento escribió su `slug.ts` en el repo del hub en lugar de en su worktree. Ahora `opencode run` recibe `--dir <carpeta>` (test en `phase4`). Esto afectaba a cualquier sesión de opencode fuera de esa carpeta, no solo a la arena.
- **El brief ya no pide correr los gates.** Los corre el hub al acabar el turno, y pedirlos hacía que un worker de Claude se quedara esperando permiso de Bash.

## Descartado
- Hacer merge automático de la rama ganadora: es irreversible y lo decides tú.
- Varios turnos por intento antes del juicio: un intento acaba con su primer fin de turno. Si necesita más, se le escribe desde su chat.
