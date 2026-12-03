# Tarea: debates con objetivo, pantallas en GPUI (escritorio)

Lee primero, enteros:
- `docs/decisions/0047-debates-con-objetivo.md`.
- `docs/features/debates.md`, estados 1 a 10: el contrato de esta tarea.
- `hub/src/protocol/debate.ts` (`DebateGoal`, `DebateOutcome`, los borradores por tipo y las peticiones `debate.outcome.*`) y `protocol/examples/debates.json`.

El hub ya está hecho (rama actual): no lo toques. Protocolo: `debate.start` lleva `goal` (obligatorio) y `moderatorId?`, y `Debate` lleva `goal`, `moderatorId?` y `outcome?`. Los debates antiguos llegan con `goal.kind = "free"`: se muestran como «Free discussion», sin resultado.

Esta tarea es **solo `gpui/`**.

## Qué hacer (estados 1 a 10 del contrato)
- **Formulario «New debate»** (`gpui/src/ui/debates.rs`):
  - tipo (`debate_goal_<kind>`) y pregunta (`debate_goal_question`);
  - con `choose`, de 2 a 5 opciones (`debate_option_<i>`, «Add option», quitar);
  - con `decision` y `cards`, carpeta obligatoria, reutilizando el selector de carpetas que ya usa el formulario o «New chat»;
  - moderador (`debate_moderator`) si en el grupo no hay coordinador;
  - «Start» desactivado hasta que todo sea válido.
- **Sala** (`gpui/src/ui/debate_room.rs`): `debate_goal_banner` arriba, con el tipo, la pregunta y las opciones.
- **Resultado:** en un módulo nuevo `gpui/src/ui/debate_outcome.rs`, separado de la sala.
  - **Redactando:** `debate_outcome_drafting` con la mascota del moderador en `writing` (`animated_mascot_for` con el estado de actividad Writing).
  - **Propuesta:** `debate_outcome`, con una vista por tipo y los botones «Approve», «Edit» y «Discard».
  - **Editar:** campos editables del borrador; «Save» llama a `debate.outcome.update` y muestra el error del hub si no vale.
  - **Aprobado:** `debate_outcome_applied` con la ruta, el número de tarjetas (con enlace al tablero) o «Choice saved».
  - **Descartado** y **falló:** con «Draft again» (`debate_outcome_redraft`) y el texto crudo plegado si falló.
- **Cerrar:** «Close without result» (`debate.close` con `withOutcome: false`) junto al cierre normal.
- **Lista de sesiones y debates:** pastilla «Result ready» cuando `outcome.status == proposed`.

## Reglas
Lee `CLAUDE.md`.
- **Busca antes de escribir:** formularios, chips de selección, selector de carpetas, tarjetas, mascota animada, `empty_state`.
- 300 líneas como máximo por archivo.
- Un solo tamaño de texto y sin negritas (`kit_rule_test`).
- Textos en inglés, con su `tr()` en español.
- Un test de vista o de modelo por estado.
- Añade tus líneas en `CHANGELOG.md`.
- No toques `hub/`, `app/` ni `potion-siguiente.md`. **No lances subagentes ni tareas en segundo plano.**

## Verificación antes de terminar (salida real en tu resumen)
- `cd gpui && cargo test --offline && cargo build --offline --features control`
- `bun scripts/invariants.ts`

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, los test tags, en qué te separaste y por qué, y las salidas reales.
