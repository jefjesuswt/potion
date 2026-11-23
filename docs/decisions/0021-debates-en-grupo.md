# 0021 · Debates en grupo

## Qué
Un grupo de personas debate un tema por rondas. En cada ronda habla cada una una vez, en el orden del grupo; la ronda r la abre `personaIds[r % n]` (rota). Cuando le toca, una persona aporta algo o responde `[PASS]`.

## Cuándo se cierra (por prioridad)
1. El coordinador, si está en el grupo, termina su turno con `[CLOSE]`.
2. Al acabar una ronda, si pasaron todos menos quien la abrió: `others_passed` (la regla que manda).
3. Al acabar una ronda, si pasaron todos: `all_passed`.
4. Se agotan los turnos (`maxTurns`, lo eliges tú; cada intervención o pase cuenta uno): `max_turns`.
5. Lo cierras tú desde la app (`user`), o una sesión no puede seguir (`error`).

## Cómo
- `hub/src/debates/`: `debate-rules.ts` (puras: orden, lectura de `[PASS]`/`[CLOSE]`, cierre), `debate-prompts.ts`, `debate-service.ts`.
- Cada persona habla en su propia sesión (se ve en la app y recuerda el debate). La primera vez recibe el tema, el grupo, las reglas y lo dicho; después, solo lo dicho desde su último turno. El hub junta su texto al acabar el turno, como `CardReview`.
- Marcas en el texto y no herramientas: así vale también para personas de opencode, que no tienen las del hub.
- Protocolo 0.11.0: `debates.list`, `debate.start`, `debate.close` y el evento `debate.changed`.
- App: "+" de la portada → New debate (tema, personas en el orden en que las tocas, tope de turnos). Los debates salen arriba de la lista de sesiones; la pantalla del debate muestra las rondas, quién pasó, a quién le toca y por qué se cerró.

## Límites
- Los debates viven en memoria del hub: si se reinicia, los abiertos se pierden (sus sesiones quedan).
- En escritorio aún no hay entrada para abrir un debate (solo en la portada móvil).

## Evidencia
- `hub/test/debate.test.ts` (8): reglas y servicio con sesiones falsas.
- `DebateModelTest` (2) en la app.
- Debate real Nova vs Rex (opencode, modelo gratuito) con 4 turnos: la ronda 2 la abrió Rex, se respondieron entre sí y se cerró por `max_turns`.
