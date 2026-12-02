# Tarea: bugs de la pasada completa, Compose (Android)

Lee primero `docs/evidence/verificacion-real/hallazgos-pasada-completa.md`: ahí está cada fallo, cómo verlo y su captura. Esta tarea es **solo `app/`**. Lo que cuenta es Android; Compose Desktop está congelado, pero tiene que seguir compilando.

## Qué arreglar
1. **Código en línea en tu burbuja.** Dentro de tu propia burbuja de mensaje (fondo oscuro), el código en línea sale como un bloque claro con el texto casi invisible: «Ejecuta ▇▇▇ con Bash».
   - Dentro de tu burbuja, el código en línea necesita un fondo y un color de texto con contraste, y en las burbujas del agente tiene que seguir viéndose igual que ahora.
   - Pasa los colores desde quien pinta la burbuja; no metas un caso especial en el parser de markdown.
2. **Vistas previas con markdown crudo.** En la portada y en las listas de sesiones, la vista previa muestra `**2 commits**` y comillas invertidas.
   - La vista previa tiene que ser texto plano: sin `**`, `_`, backticks, `#`, enlaces `[t](u)` ni viñetas.
   - Haz un helper `plainPreview(markdown)` en un solo sitio, que usen todas las listas y la búsqueda.
3. **Rutinas muestra «weekly 5 17:30».** El día va con su nombre: «weekly Fri 17:30». Mira en el hub (`hub/src/routines/`) si el 0 es domingo o lunes y usa la misma convención. Comprueba también que la próxima ejecución no salga como timestamp en crudo.
4. **Mensaje en cola sin señal.** El hub ya guarda tu primer mensaje aunque la sesión espere hueco (estado `queued`). En el chat:
   - tu burbuja tiene que verse;
   - en la cabecera y en la fila de la lista tiene que poner «Queued», con un texto que explique «Starts when a slot frees up»;
   - la mascota de una sesión en cola queda en reposo.

   Comprueba que el estado `queued` se trata bien en todas partes: chips, colores, el botón de parar y el compositor.

## Reglas
Lee `CLAUDE.md`.
- **Busca antes de escribir:** formateadores de fecha, render de markdown, chips de estado.
- 300 líneas como máximo por archivo.
- Textos en inglés, con su `testTag` donde aporte.
- Cada arreglo con un test que falle sin él.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`, en `### Fixed`.
- No toques `hub/`, `gpui/`, `~/.potion`, `potion-siguiente.md` ni `app/androidApp/build.gradle.kts`. No arranques el emulador. **No lances subagentes ni tareas en segundo plano:** hazlo todo tú.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts`
- `cd app && ./gradlew -q :shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin` (con `ANDROID_HOME=$HOME/Android/Sdk` si hace falta), y después `./gradlew --stop` si no hay otro build en marcha.

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste y por qué, y las salidas reales.
