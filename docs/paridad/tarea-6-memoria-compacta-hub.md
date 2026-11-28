# Tarea: memoria que se compacta, código de error de memoria llena y largo de memoria (hub)

Repo Potion. El hub está en Bun/TypeScript, en `hub/`. Lee primero `CLAUDE.md`, `docs/features/memoria-reflect.md` y `docs/features/conocimiento.md`.

## Objetivo
1. **Reflect compacta.** Hoy `reflectPrompt` (`hub/src/personas/memory-reflector.ts:142`) solo propone añadir líneas. Cuando la memoria de la persona pase del 85 % de `MEMORY_MAX`, el prompt también debe pedir una **propuesta de compactación**: una línea nueva que resume o fusiona otras, más la lista exacta de líneas que reemplaza.
   - Protocolo: añade a `MemoryProposal`, en `hub/src/protocol/`, un campo opcional `replaces: string[]` con las líneas exactas de `MEMORY.md` que desaparecen.
   - `parseReflectJson` acepta `replaces`. Descarta las líneas de `replaces` que no estén en la memoria actual.
   - Al aprobar (`resolve`), si hay `replaces`, primero quita esas líneas y luego añade `line`. La comprobación de `MEMORY_MAX` se hace sobre el resultado.
   - Una propuesta sin `replaces` se comporta exactamente como hoy.
2. **Código de error propio.** Cuando aprobar falla porque la memoria está llena, lanza un `DomainError` con código `memory_full` (hoy es `invalid`), manteniendo el mensaje. Aplica lo mismo donde `persona.save` o `memory_write` rechazan por tamaño de memoria. No cambies `USER_MAX` ni el error de `USER.md`.
3. **Largo de memoria en la lista de personas.** Añade a `PersonaSummary` un campo opcional `memoryChars: number` (caracteres de `MEMORY.md`), calculado al listar las personas. Así los clientes pueden mostrar la barra de uso sin pedir cada perfil.

## Protocolo y clientes
- Después de cambiar el protocolo, ejecuta `cd hub && bun run schema` para regenerar `protocol/schema/*.json`. Actualiza los ejemplos de `protocol/examples/` si los tests de fixtures lo piden.
- Haz cambios mínimos en los modelos de los clientes para que acepten los campos nuevos y sus tests de fixtures pasen. No toques la UI:
  - Kotlin: `app/shared/src/commonMain/kotlin/dev/potion/shared/protocol/` (`replaces: List<String> = emptyList()` y `memoryChars: Int? = null`);
  - Rust: `gpui/src/protocol/` (`#[serde(default)]`).

## Reglas
- No toques UI en `app/ui` ni en `gpui/src/ui`.
- No hagas commits ni cambies de rama.
- No lances la app ni el emulador.
- Si usas Gradle, ejecuta `./gradlew --stop` al final.

## Hecho cuando
1. Tests en `hub/test/`, junto a los de memory-reflector y persona:
   - con la memoria al 90 %, el prompt de reflect pide compactar;
   - una propuesta con `replaces` aprobada quita esas líneas y añade la nueva;
   - aprobar sin espacio devuelve el código `memory_full`;
   - `personas.list` trae `memoryChars`.
2. Pasan `cd hub && bun test` y `bunx tsc --noEmit -p .`, también `cd gpui && cargo test`, y `cd app && ./gradlew -q :shared:desktopTest`.
3. Actualiza `docs/features/memoria-reflect.md` con la compactación y el código de error.
4. Resumen corto al final: archivos, tests y la línea real de cada suite.
