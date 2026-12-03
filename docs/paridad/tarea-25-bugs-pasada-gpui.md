# Tarea: bugs de la pasada completa, GPUI (escritorio)

Lee primero `docs/evidence/verificacion-real/hallazgos-pasada-completa.md`: ahí está cada fallo, cómo verlo y su captura. Esta tarea es **solo `gpui/`**.

## Qué arreglar
1. **La lista de personas no se refresca.** Cuando otra app u otro agente crea, cambia o borra una persona, la barra lateral sigue igual hasta reabrir. Mira cómo se entera el cliente de los cambios: un evento del hub como `personas.changed` o lo que exista; búscalo en `hub/src/protocol/hub-messages.ts`, sin tocar el hub.
   - Si el hub ya avisa, escucha ese aviso y recarga `personas.list`.
   - Si no avisa, recarga la lista al volver el foco a la ventana y al reconectar, y dilo en el resumen.
2. **Los menús del compositor no se cierran con Escape** (modelo, esfuerzo y modo de permisos). Escape los cierra, y también al pulsar fuera, si no lo hacen ya. Aplícalo a todos los menús que usan el mismo componente, no solo a esos dos.
3. **Rutinas muestra «next 1796419800000».** Muestra la próxima ejecución como fecha legible y relativa («in 2 h», «tomorrow 17:30»), reutilizando el formateador de fechas que ya exista.
4. **Rutinas muestra «weekly 5 17:30».** El día va con su nombre: «weekly Fri 17:30». Mira en el hub (`hub/src/routines/`) si el 0 es domingo o lunes y usa la misma convención.
5. **`potion-ctl key enter` no envía.** Con el foco en el compositor, Enter del puerto de control escribe pero no envía, y Enter con el teclado de verdad sí. El puerto de control tiene que despachar la tecla igual que el sistema: revisa `gpui/src/control/handler.rs`, porque probablemente falten el `key_char` o el modificador. Shift+Enter sigue metiendo un salto de línea.
6. **Mensaje en cola sin señal.** El hub ya guarda tu primer mensaje aunque la sesión espere hueco (estado `queued`). En el chat:
   - tu burbuja tiene que verse;
   - en la cabecera y en la fila de la barra lateral tiene que poner «Queued», con un texto que explique «Starts when a slot frees up»;
   - la mascota de una sesión en cola queda en reposo.

   Comprueba que el estado `queued` se trata bien en todas partes: chips, colores, el botón de parar y el compositor.

## Reglas
Lee `CLAUDE.md`.
- **Busca antes de escribir:** formateadores de fecha, componentes de menú, chips de estado.
- 300 líneas como máximo por archivo.
- Un solo tamaño de texto (`theme::TEXT_SIZE`) y sin negritas.
- Textos en inglés, con su entrada en `tr()`.
- Cada arreglo con un test que falle sin él, de vista, de modelo o del puerto de control.
- Añade tus líneas en `CHANGELOG.md` bajo `## [Unreleased]`, en `### Fixed`.
- No toques `hub/`, `app/`, `~/.potion` ni `potion-siguiente.md`. **No lances subagentes ni tareas en segundo plano:** hazlo todo tú.

## Verificación antes de terminar (salida real en tu resumen)
- `cd gpui && cargo test --offline && cargo build --offline --features control`
- `bun scripts/invariants.ts`

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste, en qué te separaste y por qué, y las salidas reales.
