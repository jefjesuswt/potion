# 0044 — Auditoría de las tres capas: cerrar huecos de los gates

## Contexto

Revisamos Potion contra el modelo de Lauren Tan (0024–0031): capa blanda (prompts y revisor), intermedia (gates) y dura (arquitectura). La estructura cumplía, pero había huecos por donde un agente podía dar algo por bueno sin que nada lo ejecutara o sin que nadie lo viera:

1. El harness se leía primero del worktree del worker. `.potion/` no cuenta en la huella ni en el diff del revisor, así que un worker podía vaciar sus gates y entrar en review sin que nadie lo notara.
2. En Windows los gates daban rojo sin un error real: el chequeo de versión no casaba con CRLF y dos tests dependían de Linux o de una carrera. Un falso rojo hace que el worker "arregle" lo que no rompió.
3. El hook `pre-push` había que activarlo a mano, y en este clon no estaba activo. No hay CI (PR #72, decisión del usuario).
4. Sin harness, un PASS de un LLM bastaba para llegar a "verified" (0024: "sin harness todo sigue como antes").
5. La arena gastaba un juez LLM en intentos con gates en rojo.
6. La regla de evidencia era nominal: si el revisor de opencode no citaba nada, se le ponía toda la evidencia, y el log verde de los gates siempre estaba.
7. El chequeo de feature map se satisfacía tocando cualquier `docs/features/*.md`.
8. Ningún rol pedía aislar la causa antes de tocar el entorno (el caso de Android 17 y la red local).

## Decisión

1. `GateService` lee el harness solo de `card.projectDir`. El revisor ve los cambios a `.potion/harness.json`.
2. `version.ts` normaliza CRLF antes de comparar y `set` conserva el fin de línea. El test de `capture.sh` pone `python3` en el PATH del sandbox. Las vistas previas de artefactos se escriben a un temporal y se renombran.
3. `hub/package.json` tiene `prepare`: `bun install` deja `core.hooksPath=.githooks`.
4. Sin harness, `GateService.check` devuelve `needs_human`. `gateWaived` (card-rules) deja entrar en review, pero solo una persona pasa a "verified"; el PASS de un agente queda registrado sin mover la tarjeta. Sustituye a la regla de 0024.
5. La arena juzga solo los intentos con gates en verde. Con uno, gana sin juez; sin ninguno, no hay ganador.
6. `parseReview` ya no rellena la evidencia. Con feature map, el PASS de un agente tiene que citar una captura o un video.
7. Los gates reciben `POTION_CARD_FEATURE` y `invariants` exige el feature map de esa tarjeta cuando hay UI nueva.
8. `worker.yaml` y `verificador.yaml` piden aislar la causa con el experimento más barato antes de cambiar código o entorno. Es capa blanda: lo que se pudo, subió a código (puntos 1–7).

9. Si un PASS no mueve la tarjeta a "verified" (sin harness, sin evidencia, sin captura o con el código cambiado), el hub deja un comentario con el motivo. Las apps solo marcan «te necesita» en Verified, y sin el comentario el PASS se quedaba en review en silencio.

## Verificación

- Fuzz sin dependencias (`hub/test/fakes/fuzz.ts`, semilla repetible con `FUZZ_SEED`): reglas de la tarjeta, veredictos en un tablero real, `parseReview` con texto basura, la arena con gates al azar, `version.ts` con LF y CRLF mezclados y `checkFeatureMap` con cambios al azar.
- Cada fuzz se comprobó rompiendo a propósito la regla que vigila: las 6 mutaciones fallaron.

## Consecuencias

- `protocol/examples/board.json`: la tarjeta verificada con feature map cita una captura.
- Un proyecto sin harness ya no se verifica solo: el coordinador debe proponer uno primero.
- Sigue fuera: comprobar que la captura citada sea de la pantalla del feature map (no solo que exista una).
