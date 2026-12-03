# Tarea: rutinas v2, pantallas en GPUI (escritorio)

Lee primero, enteros:
- `docs/features/rutinas.md`: modelo, la tarjeta y los estados 1 a 9. Es el contrato.
- `hub/src/protocol/routine.ts`, en protocolo 0.29.0: `schedule` con `cron` y `once`, `timezone`, `access`, `missedRuns`, `notify`, `recent`, `failureStreak`, `lastSummary` y `lastDurationMs`.
- `gpui/src/ui/routines.rs`, `routines_editor.rs` y `routines_runs.rs`: lo que hay hoy.

El hub ya está hecho en esta rama: no lo toques. Esta tarea es **solo `gpui/`**.

## Qué hacer
1. **Modelo:** los campos nuevos en `gpui/src/protocol/`, con `serde(default)` para los opcionales.
2. **Tarjeta:** rehazla tal y como dice el contrato, con su cabecera, Schedule, Trigger, Does, Can run without asking y pie con barritas.
   - Que se vea profesional y den ganas de usarla:
     - secciones con su icono y etiqueta en `muted`;
     - bloques Schedule y Trigger lado a lado en `surface2`;
     - chips de comandos en monoespaciada;
     - el interruptor alineado con el nombre.
   - La pastilla de estado solo sale en Paused, Running, Overdue, Failing o Done.
   - En escritorio, rejilla de 2 columnas si caben.
3. **Descripción del horario en lenguaje natural:** «Weekdays at 09:00», «Every Friday at 17:30», «Every 2 hours», «Once on Dec 4 at 10:00», y para crones que no sepa describir, «Custom schedule».
   - Va en una función pura con tests: `describe_schedule(schedule, timezone)`.
   - Debajo, el patrón cron equivalente: daily `m h * * *`, weekly `m h * * d`.
4. **Editor**, por secciones:
   - **Basics;**
   - **Schedule:** pestañas Daily, Weekly, Interval, Cron y Once. Con Cron, un campo y la vista previa de las 3 próximas en vivo. Para calcularlas, añade un crate de cron solo si no hay otra opción; si no, muestra solo la descripción y deja que el hub valide. Y la zona horaria;
   - **What it does;**
   - **Access:** interruptores Edits y Web, y lista de comandos para añadir y quitar;
   - **Missed runs y Result.**

   «Save» muestra el error del hub si algo no vale.
5. **Historial:** cada corrida con estado, disparador, hora, duración y resumen. Las `missed`, en gris.
6. Estados 1 a 9 del contrato, cada uno con su test de vista o de modelo.

## Reglas
Lee `CLAUDE.md`.
- **Busca antes de escribir:** kit (pill, segment, switch, card, page), `ago`/`duration_short`, mascota y selector de carpetas.
- 300 líneas como máximo por archivo: parte la tarjeta y el editor en módulos.
- Un solo tamaño de texto (`theme::TEXT_SIZE`) y sin negritas.
- Textos en inglés, con su `tr()` en español.
- Añade tus líneas en `CHANGELOG.md`.
- No toques `hub/`, `app/` ni `potion-siguiente.md`. **No lances subagentes ni tareas en segundo plano.**

## Verificación antes de terminar (salida real en tu resumen)
- `cd gpui && cargo test --offline && cargo build --offline --features control`
- `bun scripts/invariants.ts`

Haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste y por qué, y las salidas reales.
