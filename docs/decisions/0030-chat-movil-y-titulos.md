# 0030 — Scroll del chat, botón del Board en móvil y títulos de sesión

## Contexto
- El chat bajaba al fondo con cada trozo de texto aunque hubieras subido a leer.
- En móvil, el Board era una píldora más en la tira de avisos.
- La mascota "trabajando" al final del chat se pisaba con el texto que llegaba.
- El título de una sesión era su primer mensaje.

## Decisión
1. **Chat** (`StickToBottom.kt`).
   - Si estás al fondo, lo nuevo empuja lo viejo. Si subes, te quedas donde estás y sale un botón ↓ abajo a la derecha (`jump_to_latest`), con un spinner mientras el agente escribe.
   - Solo el scroll del usuario (`isScrollInProgress`) decide si sigues; el nuestro es instantáneo.
2. **Board en móvil.** El botón redondo `BoardFab` va en la esquina de abajo a la derecha de `MobileHome`, con el número de tarjetas por confirmar. La tira de avisos queda solo para permisos.
3. **Mascota.** Sale del chat; su animación ya está en `ChatHeader`.
4. **Títulos** (`hub/src/sessions/session-titler.ts`). Tras el primer turno, una sola vez, y solo si quien creó la sesión no le dio título:
   - primero el título del runtime: en Claude, `getSessionInfo` (`customTitle`, o un `summary` que no sea el primer mensaje); en opencode, `session list`, y para eso ya no se pasa `--title`;
   - si no hay, se genera uno de 3–5 palabras con la cadena `DEFAULT_TITLE_MODELS`: un modelo gratis de opencode, el Gemini "hydrogen" de agy y Haiku. Se salta lo que no esté instalado o falle;
   - si todo falla, se queda el del primer mensaje.
   - El título nuevo llega a la app en `session.status.title` (protocolo 0.18.0).
   - La columna `sessions.title_auto` marca qué sesiones se pueden retitular.
   - La cadena se activa con `HubOptions.titleModels`, que pasa `main.ts`. Los tests no generan títulos.

5. **Lista de conversaciones** (`MobileHome`).
   - Debajo del título va el comienzo del último mensaje, tuyo o del agente, en una línea con "…". Llega en `SessionSummary.preview` (hasta 200 caracteres, protocolo 0.19.0) y se actualiza en vivo con cada `text` o `user_message`.
   - Sin mensajes, se muestra el estado. Esperar permiso sigue teniendo prioridad.
   - Las sesiones de cada participante de un debate no salen: solo sale el debate. Las de debates que ya no existen se reconocen por el título "Debate: …".

## Descartado
- Retitular en cada turno: gasta modelo y el título bailaría.
- La cadena en `config.yaml`: va fija en código hasta que alguien quiera otra.
