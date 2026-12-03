# Feature: debates con objetivo

> Decisiones: `docs/decisions/0021-debates-en-grupo.md` y `docs/decisions/0047-debates-con-objetivo.md`. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Poner a varias personas a discutir algo concreto y salir con un resultado que se pueda usar: la opción elegida con sus motivos, un borrador de decisión, tarjetas para el tablero o una lista de riesgos. Ese resultado lo apruebas o lo descartas tú.

## Archivos
- **Hub:**
  - `hub/src/debates/`: `debate-goal.ts` (tipos, esquemas y validación), `debate-outcome.ts` (redactar, validar y reintentar) y `debate-outcome-apply.ts` (escribir la decisión o crear tarjetas);
  - `hub/src/store/debate-repository.ts`;
  - `hub/src/protocol/debate.ts`.
- **GPUI:** `gpui/src/ui/debates.rs` (formulario), `gpui/src/ui/debate_room.rs` y `gpui/src/ui/debate_outcome.rs`.
- **Compose (Android):**
  - formulario: `app/ui/.../debate/NewDebateSheet.kt` y `NewDebateGoalFields.kt` (tipo, pregunta, opciones y moderador);
  - sala: `DebateScreen.kt` y `DebateGoalBanner.kt`;
  - resultado: `DebateOutcome.kt` (estados), `DebateOutcomeViews.kt` (cada tipo), `DebateOutcomeEdit.kt` (editar) y `DebateOutcomeActions.kt` (llamadas al hub);
  - modelo sin interfaz: `DebateGoalModel.kt` (formulario, borrador por tipo y textos);
  - protocolo: `app/shared/.../protocol/DebateGoal.kt`.
- **Tests:** reglas y validación de cada tipo, redacción con JSON inválido y su reintento, aplicar cada tipo, persistencia tras reiniciar y tests de vista por estado. En Compose: `DebateGoalModelTest`, `DebateOutcomeScreenTest`, `ProtocolFixturesTest.debatesConObjetivo` y el paso 2 de `DesktopParityTest`.

## Datos de prueba
- Personas Kai (worker), Rex (revisor) y Ada (coordinadora), con runtime falso en los tests.
- Carpeta de proyecto `demo-app` con `docs/decisions/0001-*.md`, para comprobar que el siguiente número es el 0002.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Nuevo debate | «+» → «New debate» | Selector de tipo `debate_goal_<kind>` («Choose between options», «Draft a decision», «Plan cards», «Find risks»); campo de la pregunta `debate_goal_question`; con `choose`, entre 2 y 5 opciones (`debate_option_<i>`, «Add option»); con `decision` y `cards`, carpeta obligatoria; moderador `debate_moderator` (si no hay coordinador); personas y tope de turnos como antes. «Start» desactivado hasta que esté completo. |
| 2 | En marcha | Empezar | Arriba de la sala, `debate_goal_banner` con el tipo y la pregunta (y las opciones). Rondas como antes. |
| 3 | Redactando | El debate se cierra | `debate_outcome_drafting`: «Rex is drafting the result…» con la mascota de quien redacta en «writing». |
| 4 | Propuesta | Llega el borrador válido | Tarjeta `debate_outcome`, según el tipo: opción ganadora, motivos y descartes (`choose`); título y secciones de la decisión (`decision`); lista de tarjetas (`cards`); tabla de riesgos con gravedad (`risks`). Botones «Approve» (`debate_outcome_approve`), «Edit» (`debate_outcome_edit`) y «Discard» (`debate_outcome_discard`). En la lista de sesiones, el debate lleva la pastilla «Result ready». |
| 5 | Editar | «Edit» | Campos editables del borrador; «Save» guarda (`debate.outcome.update`) y vuelve al estado 4. |
| 6 | Aprobado | «Approve» | `debate_outcome_applied`: «Saved docs/decisions/0002-…md» (sin commit), «3 cards added to Backlog» con enlace al tablero, o «Choice saved». La tarjeta queda en solo lectura. |
| 7 | Descartado | «Discard» | El resultado se ve tachado y apagado, con «Discarded». «Draft again» (`debate_outcome_redraft`) lo vuelve a pedir. |
| 8 | Falló la redacción | El moderador devuelve dos veces algo que no es válido | `debate_outcome_failed`: «Couldn't get a valid result» con el texto crudo plegado y «Draft again». |
| 9 | Cerrar sin resultado | Menú de la sala → «Close without result» | El debate se cierra sin redactar y sin tarjeta de resultado. |
| 10 | Tras reiniciar el hub | Reiniciar con un resultado en `proposed` | El debate y su propuesta siguen ahí, y se pueden aprobar. |

## Textos (inglés en la app; español en `tr()` de GPUI)
«Choose between options», «Draft a decision», «Plan cards», «Find risks», «What should come out of this?», «Add option», «Moderator», «… is drafting the result…», «Result ready», «Approve», «Edit», «Discard», «Draft again», «Close without result», «Couldn't get a valid result», «Saved …», «… cards added to Backlog», «Choice saved».

## Fuera de alcance
- Debates sin objetivo: ya no existen. Los que había antes se muestran como «Free discussion», sin resultado.
- Hacer commit de la decisión escrita: lo haces tú.
- El logro lúdico de un debate aprobado: va en el contrato lúdico.
