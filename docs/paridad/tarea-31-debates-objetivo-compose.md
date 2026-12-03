# Tarea: debates con objetivo, pantallas en Compose (Android)

Lee primero, enteros:
- `docs/decisions/0047-debates-con-objetivo.md`.
- `docs/features/debates.md`, estados 1 a 10: el contrato de esta tarea.
- `hub/src/protocol/debate.ts` (`DebateGoal`, `DebateOutcome`, los borradores por tipo y las peticiones `debate.outcome.*`) y `protocol/examples/debates.json`.

El hub ya está hecho (rama actual): no lo toques. Protocolo: `debate.start` lleva `goal` (obligatorio) y `moderatorId?`, y `Debate` lleva `goal`, `moderatorId?` y `outcome?`. Los debates antiguos llegan con `goal.kind = "free"`: se muestran como «Free discussion», sin resultado.

Esta tarea es **solo `app/`**. Lo que cuenta es Android; Compose Desktop está congelado, pero tiene que seguir compilando.

## Qué hacer (estados 1 a 10 del contrato)
- **Formulario «New debate»** (`app/ui/.../debate/NewDebateSheet.kt`):
  - tipo (`debate_goal_<kind>`) y pregunta (`debate_goal_question`);
  - con `choose`, de 2 a 5 opciones (`debate_option_<i>`, «Add option», quitar);
  - con `decision` y `cards`, carpeta obligatoria, reutilizando el selector de carpetas que ya usa el formulario o «New chat»;
  - moderador (`debate_moderator`) si en el grupo no hay coordinador;
  - «Start» desactivado hasta que todo sea válido.
- **Sala** (`DebateScreen.kt`): `debate_goal_banner` arriba, con el tipo, la pregunta y las opciones.
- **Resultado:** en `DebateOutcome.kt` (y su modelo), separado de la pantalla.
  - **Redactando:** `debate_outcome_drafting` con la mascota del moderador en `writing` (el estado de actividad Writing si ya existe en `MascotState`; si no, Running).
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
- Textos en inglés, con `Modifier.testTag` (llegan a uiautomator como `resource-id`).
- Un test de vista o de modelo por estado.
- Añade tus líneas en `CHANGELOG.md`.
- No toques `hub/`, `gpui/`, `potion-siguiente.md` ni `app/androidApp/build.gradle.kts`. No arranques el emulador. **No lances subagentes ni tareas en segundo plano.**

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts`
- `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (con `ANDROID_HOME=$HOME/Android/Sdk` si hace falta), y después `./gradlew --stop` si no hay otro build en marcha.

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, los test tags, en qué te separaste y por qué, y las salidas reales.
