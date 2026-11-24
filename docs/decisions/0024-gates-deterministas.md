# 0024 — Gates deterministas antes de la revisión

## Contexto

Hasta ahora una tarjeta llegaba a "verified" con un PASS de alguien distinto al autor (`card-rules.ts`). Ese PASS lo puede dar un modelo sin ejecutar nada: un diff que no compila podía acabar verificado. Siguiendo a Lauren Tan, *confianza primero, paralelismo después*: lo que dice si algo funciona tiene que ser código que se ejecuta, no la opinión de un LLM. El revisor opina sobre diseño y casos borde; no decide si compila.

## Decisión

- Cada proyecto declara sus comandos de verificación en `.potion/harness.json`:

  ```json
  { "gates": [
      { "name": "hub tests", "run": "bun test", "cwd": "hub", "timeoutSec": 600 },
      { "name": "app build", "run": ["./gradlew", ":ui:desktopTest", "-q"], "cwd": "app" }
  ] }
  ```

  `run` es una cadena (se lanza con la shell del sistema) o una lista de argumentos. Los invariantes de arquitectura (capa 3) son gates más: un script que falla si se rompe una frontera.
- **→ review pasa por los gates.** Mover una tarjeta a review (desde la app o con `card_move`) lanza los gates en la carpeta de trabajo del owner (su worktree, como el revisor). La tarjeta sigue en "in_progress" con `gateRun.status = "running"` mientras corren. Si todos pasan, el hub la mueve a review. Si alguno falla, se queda en "in_progress", se comenta en la tarjeta y **el final de la salida del gate que falló vuelve al worker** en su siguiente turno, sin pasar por ningún juez.
- La regla vive en `card-rules.ts` (`needs_gates`): no se entra en review sin un `gateRun` en verde **para el estado actual de la carpeta** (huella: `HEAD` + `git status` + `git diff`). Si el worker cambia algo después de pasar, hay que volver a pasar.
- Sin `harness.json` todo sigue como antes (proyectos que aún no lo tienen).
- El revisor solo se ejecuta sobre tarjetas en review, así que ya no se gastan tokens en algo que no compila.
- **El coordinador ayuda a definirlo:** no edita archivos, así que tiene `harness_run` (prueba un harness propuesto o el guardado y devuelve el resultado de cada gate) y `harness_save` (lo valida y lo escribe). El worker tiene `harness_run` para comprobarse antes de pedir review: el camino correcto es el más corto.

## Qué queda fuera (de momento)

- Etapas (`on_turn_end`, `on_merge`): solo hay una, al pedir review.
- Una rama o worktree por tarjeta y "verde para el HEAD de la rama": hoy los gates corren en la carpeta del owner.
- La UI (GateRunCard en el chat, semáforo en las tarjetas del Board): siguiente paso; el protocolo ya lleva `gateRun`.

## Evals y gates

Comparten motor (`GateRunner`) pero no propósito. Los gates juzgan **un trabajo** en el repo real y el agente debe conocerlos: así se autocomprueba. Los evals juzgan **a la persona** (modelo + prompt) en directorios neutrales que el agente no reconoce como examen, para que no se comporte distinto cuando sabe que lo miran. Por eso los evals van en su propio paso, reutilizando el runner.
