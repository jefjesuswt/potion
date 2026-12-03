# Tarea: rutinas v2, pantallas en Compose (Android)

Lee primero, enteros:
- `docs/features/rutinas.md`: modelo, la tarjeta y los estados 1 a 9. Es el contrato.
- `hub/src/protocol/routine.ts`, en protocolo 0.29.0: `schedule` con `cron` y `once`, `timezone`, `access`, `missedRuns`, `notify`, `recent`, `failureStreak`, `lastSummary` y `lastDurationMs`.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/routines/` y `app/shared/.../protocol/Routine.kt`: lo que hay hoy.

El hub ya está hecho en esta rama: no lo toques. Esta tarea es **solo `app/`**. Lo que cuenta es Android; Compose Desktop está congelado, pero tiene que seguir compilando.

## Qué hacer
1. **Modelo:** los campos nuevos en `app/shared/.../protocol/Routine.kt`, con valores por defecto, y el ejemplo `protocol/examples/routines.json` en su test.
2. **Tarjeta:** rehazla tal y como dice el contrato, con su cabecera, Schedule, Trigger, Does, Can run without asking y pie con barritas.
   - Que se vea profesional y den ganas de usarla:
     - secciones con su icono y etiqueta en `muted`;
     - bloques Schedule y Trigger lado a lado en `surface2`;
     - chips de comandos en monoespaciada;
     - el interruptor alineado con el nombre.
   - La pastilla de estado solo sale en Paused, Running, Overdue, Failing o Done.
   - En el móvil, una columna con bloques apilados.
3. **Descripción del horario en lenguaje natural:** «Weekdays at 09:00», «Every Friday at 17:30», «Every 2 hours», «Once on Dec 4 at 10:00», y para crones que no sepa describir, «Custom schedule».
   - Va en una función pura con tests: `describeSchedule(schedule, timezone)`.
   - Debajo, el patrón cron equivalente: daily `m h * * *`, weekly `m h * * d`.
4. **Editor**, por secciones:
   - **Basics;**
   - **Schedule:** pestañas Daily, Weekly, Interval, Cron y Once. Con Cron, un campo y la vista previa de las 3 próximas en vivo. No añadas librerías: muestra la descripción y deja que el hub valide. Y la zona horaria;
   - **What it does;**
   - **Access:** interruptores Edits y Web, y lista de comandos para añadir y quitar;
   - **Missed runs y Result.**

   «Save» muestra el error del hub si algo no vale.
5. **Historial:** cada corrida con estado, disparador, hora, duración y resumen. Las `missed`, en gris.
6. Estados 1 a 9 del contrato, cada uno con su test de vista o de modelo.

## Reglas
Lee `CLAUDE.md`.
- **Busca antes de escribir:** componentes (`StatusPill`, `SegmentChip`, `ListRow`, `Banner`), `ago`, mascota y `EnvironmentPicker`.
- 300 líneas como máximo por archivo: parte la tarjeta y el editor en módulos.
- Textos en inglés, con `Modifier.testTag`.
- Añade tus líneas en `CHANGELOG.md`.
- No toques `hub/`, `gpui/`, `potion-siguiente.md` ni `app/androidApp/build.gradle.kts`. No arranques el emulador. **No lances subagentes ni tareas en segundo plano.**

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts`
- `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (con `ANDROID_HOME=$HOME/Android/Sdk`), y después `./gradlew --stop`. Si tu sandbox no puede escribir en `~/.gradle`, dilo y no lo ejecutes.

Haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste y por qué, y las salidas reales.
