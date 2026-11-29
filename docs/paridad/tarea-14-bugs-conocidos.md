# Tarea: bugs conocidos de la UI (GPUI y Compose)

Arregla estos fallos, todos vistos en la app real. Cada uno es pequeño. Para cada uno, busca la causa antes de cambiar nada.

1. **GPUI, chat sin auto-scroll.** Cuando llegan mensajes nuevos el chat no baja solo, y no hay botón «Jump to latest». Compose ya lo hace bien (`app/ui/.../chat/StickToBottom.kt`): pegado al final si estabas al final; si subiste, no te mueve y muestra «Jump to latest». Replica ese comportamiento en `gpui/src/ui/chat/`.
2. **GPUI, Knowledge: barra de memoria solo al desplegar.** La fila de cada persona en Ajustes → Knowledge debe mostrar la barra «usados/2200» **plegada** también, usando `PersonaSummary.memoryChars` (ya viene del hub) sin pedir el perfil entero. Contrato: `docs/features/conocimiento.md`.
3. **GPUI, la pista de la barra de memoria desaparece** cuando la fila está resaltada (hover o desplegada): la pista y el fondo de la fila tienen el mismo color. Usa un color de pista que contraste en los dos estados (`kit::progress`).
4. **Aprobar una compactación no avisa.** Una propuesta de memoria con `replaces` (ver `docs/features/memoria-reflect.md`) borra N líneas de MEMORY.md al aprobarse. En la tarjeta de la propuesta, en GPUI y en Compose, muestra «Replaces N lines» y las líneas que se van a quitar, antes de aprobar.
5. **Compose, el historial de rutinas muestra el id de sesión en crudo.** En el historial de ejecuciones (`app/ui/.../routines/`) muestra el título de la sesión, o la fecha y hora si no tiene título, en vez del id.
6. **GPUI, cabecera de la home incoherente.** Sin sesión abierta, la cabecera dice «Kai / New session» mientras el cuerpo dice «Pick a persona…». Sin sesión, la cabecera no debe nombrar una persona ni una sesión.
7. **GPUI, los placeholders no cambian de idioma.** Al cambiar el idioma en Ajustes → General, los placeholders de los campos de texto (buscador «Search» de `sidebar_state.rs`, USER.md «I am…», el compositor…) se quedan en el idioma de arranque, porque se fijan al crear el `InputState`. Haz que se actualicen al cambiar el idioma, en todos los campos.
8. **GPUI, «expires» en crudo.** En Ajustes → Hub → emparejar, «expires 1795919469418» muestra el timestamp en ms. Muéstralo como tiempo restante, por ejemplo «expires in 4 min», y en español «caduca en 4 min».
9. **GPUI, SearXNG con estado viejo cuando el hub está parado.** En Ajustes → Hub → Local services, con el hub parado la fila de SearXNG sigue diciendo «Running» (es el último estado conocido). Con el hub desconectado, muestra «Unknown» y sin botones.

## Reglas comunes
Antes de empezar, lee `CLAUDE.md`, `docs/features/componentes.md` y el contrato `docs/features/*.md` de cada cosa que toques.
- Usa los componentes compartidos: en GPUI `gpui/src/ui/kit/`, en Compose `app/ui/.../components/`. Los tests `kit_rule_test` y `ComponentRuleTest` lo comprueban.
- En GPUI, todo texto visible pasa por `tr()`, con su traducción en `gpui/src/i18n/es/`.
- Archivos de 300 líneas como máximo. No subas límites ni añadas excepciones.
- Cada arreglo lleva un test que falle sin él, cuando se pueda testear (lógica, estado o vista con el soporte de test). Si un estado nuevo cambia lo que se ve, actualiza su `docs/features/<feature>.md`.
- No toques `~/.potion`, ni el emulador, ni lances la app. No toques `app/androidApp/build.gradle.kts` ni `potion-siguiente.md`.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- Si tocaste GPUI: `cd gpui && cargo test && cargo build` (sin warnings nuevos)
- Si tocaste Compose: `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (no ejecutes `./gradlew --stop`: otra tarea puede estar compilando a la vez)
- Si tocaste el hub: `cd hub && bun test && bunx tsc --noEmit -p .`

Al terminar, resume qué cambiaste en cada punto, qué reutilizaste y la salida real de las suites. Si un punto ya estaba resuelto o no lo pudiste reproducir, dilo.
