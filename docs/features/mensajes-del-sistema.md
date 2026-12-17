# Feature: Mensajes de Potion y de otros agentes en el chat

> Lo usan los verificadores (skill `verify-feature`). Los estados 1–6 los cumplen la web única (0054), Android (Compose) y el escritorio (GPUI); los estados 7–12, solo la web (nativos congelados por 0054).

## Propósito
En el chat del coordinador (y en el de un worker) salían como burbujas tuyas los avisos automáticos de Potion («[potion] … finished a turn», un gate que falla, un FAIL del revisor) y los encargos que un agente le manda a otro. Y el revisor terminaba con un JSON crudo. Ahora cada mensaje dice quién lo escribió y se dibuja según eso: lo tuyo como siempre, lo de otro agente con su nombre, los avisos de Potion como una línea centrada y discreta, y el veredicto como una tarjeta.

## Archivos
- Protocolo: `user_message.from` (`MessageFrom` en `hub/src/protocol/turn-origin.ts`): `{kind:"agent", sessionId, personaId}` o `{kind:"potion", topic}`. Sin `from`, el mensaje es tuyo.
- Hub: `SessionService.notify(sessionId, text, topic)` para los avisos; `send` con una sesión como actor marca `agent`; el primer mensaje de una sesión lanzada por Potion lleva el `topic` de su `startedBy` (`session-user-message.ts`). Tests: `hub/test/coordinator.test.ts`, `hub/test/coordinator-notifier.test.ts`, `hub/test/session-starter.test.ts`.
- Fixture: `protocol/examples/system-messages.json`.
- Android: transcripción del chat (`app/ui/.../chat/`).
- GPUI: transcripción del chat (`gpui/src/ui/chat/`).

## Modelo
- **`from` ausente** → tu mensaje: la burbuja de siempre, sin cambios.
- **`from.kind == "agent"`** → mensaje de otro agente: burbuja alineada a la izquierda (no a la derecha como las tuyas), con la mascota y el nombre de la persona de `from.personaId` encima («Ada»; si la persona no existe, el `personaId`). Test tag `agent_message`.
- **`from.kind == "potion"`** → aviso de Potion: sin burbuja, centrado, en una línea con color secundario: un chip con el tema y la primera línea del texto (sin el prefijo `[potion] `), cortada con «…». Test tag `potion_notice`. Plegado por defecto; al tocarlo se despliega el texto entero debajo (y se vuelve a plegar). Temas:
  | topic | chip (en) |
  |---|---|
  | `child_turn` | Agent update |
  | `gate` | Gate |
  | `verdict` | Review verdict |
  | `answers` | Answers |
  | `review` | Review request |
  | `arena` | Arena |
  | `debate` | Debate |
  | `routine` | Routine |
  Un `topic` desconocido (hub más nuevo) usa el chip «Potion».
- **Veredicto** → un mensaje del agente (`text`) que **termina** en un objeto JSON con `"verdict"` `PASS`, `FAIL` o `BLOCKED` (puede ir dentro de un bloque ```` ```json ````; solo espacios después): se quita el JSON del texto y debajo sale una tarjeta `verdict_card` con el veredicto como insignia (PASS verde, FAIL rojo, BLOCKED ámbar) y su `reason`. Si no quedaba texto antes del JSON, solo la tarjeta. Un JSON que no es un veredicto, o que no está al final, se deja tal cual. Mientras el texto llega en streaming no se transforma: solo el `text` final.
- Los avisos y los mensajes de agentes no cambian nada más: siguen contando para el orden, el scroll y el estado de la sesión.

## Hilos de agentes (chat humano sin ruido; solo web)
En el chat que abriste tú (sesión con `startedBy == you`), los mensajes con `from` **no** se dibujan en línea: cada uno sale como una sola fila de notificación `agent_notice_row`: mascota + nombre de la persona de `from.personaId` (o chip del tema si es Potion), la hora y una línea de resumen (primera línea del texto, cortada con «…»). Al tocarla:
- Si la fila trae enlace de sesión (`from.sessionId` en `agent`, o `from.sessionId` en `potion` cuando el hub lo mande —propuesto en `notes.md` de la tarjeta web—), al tocarla se abre ese hilo agente↔agente: se lee todo, se anota sin mandar nada al agente (`chats-de-agentes.md` estado 8) y se manda un mensaje como steer (estado 5).
- Si no trae enlace (Potion hoy: `child_turn`, `gate`, `verdict` sin `sessionId`; hub antiguo), la fila se despliega en línea como el `potion_notice` de arriba: no hay hilo que abrir.
- Varias filas seguidas con el mismo `sessionId` se agrupan en una sola: `agent_notice_group` con «{n} avisos de agentes» («{n} agent updates»); al tocarla se abre el hilo de ese `sessionId`. Las filas de Potion sin enlace no se agrupan (no se sabe si son del mismo hilo).
- Ajuste «Mostrar mensajes de agentes en el chat» (`show_agent_messages`, **apagado por defecto**): encendido vuelve al dibujo en línea de los estados 1–5. En la web vive solo en Settings → Chat (`ajustes.md` estado 6), no en la cabecera del chat, y se guarda en el cliente (`potion_show_agent_messages`); nada de checkbox nativo.
- El resumen es la primera línea del texto; si el hub manda `from.summary` (propuesto), se usa ese en vez de truncar en el cliente.

## Datos de prueba
- `protocol/examples/system-messages.json` con las sesiones de `protocol/examples/sessions.json`:
  - `s-ada-1` (Ada · plan fase 2): un mensaje tuyo y un aviso `child_turn`.
  - `s-kai-1` (Kai · pantalla de login): el encargo de Ada (`agent`), un aviso `gate` y uno `verdict`.
  - `s-vera-1` (Vera · verificar login): el encargo de revisión (`review`) y la respuesta de Vera que termina en `{"verdict":"FAIL",…}`.
- `protocol/examples/agent-threads.json` (estados 7–11): tu chat `s-you-1` (Ada · coordinar, `startedBy: you`) con un mensaje tuyo, un mensaje de Gum (`agent`, `from.sessionId: s-gum-1`, `personaId: gum`), un aviso `child_turn` de Potion sin enlace, tres avisos seguidos más de `s-gum-1` (para el grupo) y un aviso `gate` sin enlace. El hilo `s-gum-1` (Gum · encargo, `startedBy: agent`, lanzado por tu chat) trae el encargo y su respuesta. Sesiones y persona van en el propio fixture (no en `sessions.json`/`personas.json`: sus tests nativos afirman conteos exactos).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Aviso plegado | Abrir «Ada · plan fase 2» (en la web, con `show_agent_messages` encendido; en nativos congelados, siempre en línea, sin interruptor) | Tu burbuja «Haz la pantalla de login y que Vera la verifique»; debajo `potion_notice` con «Agent update» y ««Kai · pantalla de login» (s-kai-1) finished a turn: success.»; no hay burbuja tuya con ese texto ni se ve «[potion]» |
| 2 | Aviso desplegado | Tocar `potion_notice` (igual que 1) | Se ve también «Hecho. Formulario con el TextField compartido y tests en verde.»; al tocarlo otra vez se pliega |
| 3 | De otro agente | Abrir «Kai · pantalla de login» (hilo de agente: siempre en línea) | `agent_message` con «Ada» encima y «Implementa la tarjeta card-3…», a la izquierda |
| 4 | Gate y FAIL | Misma sesión | Dos `potion_notice`: «Gate» con «The gate "test" failed when card card-3…» y «Review verdict» con «Card card-3 «Pantalla de login» was rejected (FAIL)…» |
| 5 | Veredicto | Abrir «Vera · verificar login» | `potion_notice` «Review request»; el texto de Vera «El diff hace lo pedido salvo un caso…» sin el JSON; `verdict_card` con «FAIL» y «El botón de entrar no se desactiva con el formulario vacío.» |
| 6 | Hub antiguo | Mensajes sin `from` | Todo como burbujas tuyas, como antes |
| 7 | Fila de aviso (agente) | Abrir tu chat «Ada · coordinar» (fixture `agent-threads.json`: mensaje de Gum con `from.sessionId` s-gum-1) | Una sola `agent_notice_row`: «Gum respondió →» con mascota, hora y una línea de resumen; el texto completo no sale en línea. («Gum terminó un turno →» solo cuando el hub mande el enlace, propuesta 1; con el hub actual ese aviso cae en el estado 11) |
| 8 | Leer, anotar y mandar | Tocar `agent_notice_row` | Se abre el hilo de `from.sessionId`: se lee todo, se anota sin interrumpir (`chats-de-agentes.md` estado 8) y se manda un mensaje como steer, que interrumpe (estado 5) |
| 9 | Agrupadas | Tres filas seguidas con el mismo `sessionId` (fixture) | Una sola `agent_notice_group` con «3 avisos de agentes»; al tocarla se abre ese hilo |
| 10 | En línea (opt-in) | Encender `show_agent_messages` en Settings → Chat y volver al chat | Los mensajes con `from` se dibujan en línea como en los estados 1–5 |
| 11 | Aviso de Potion sin enlace | Aviso `gate`/`verdict`/`child_turn` sin `from.sessionId` (hub actual) | Fila con el chip del tema y el resumen; al tocarla se despliega en línea (no abre hilo). Cuando el hub mande el enlace, se comporta como 7–8 |
| 12 | En hilo ajeno | Abrir el hilo de otro agente | Dentro del hilo, sus mensajes salen en línea (estados 1–5); las filas solo aplican a tu chat |

## Textos
| en | es |
|---|---|
| Agent update | Aviso de agente |
| Gate | Gate |
| Review verdict | Veredicto |
| Answers | Respuestas |
| Review request | Petición de revisión |
| Arena · Debate · Routine · Potion | Arena · Debate · Rutina · Potion |
| PASS · FAIL · BLOCKED | PASS · FAIL · BLOCKED |
| {name} replied → · {name} finished a turn → | {name} respondió → · {name} terminó un turno → |
| {n} agent updates | {n} avisos de agentes |
| Show agent messages in chat | Mostrar mensajes de agentes en el chat |

## Fuera de alcance
- Que el revisor hable directamente con el worker: el único canal sigue siendo el veredicto de la tarjeta (verdict-feedback).
- Agrupar llamadas a herramientas y tarjetas de las herramientas de Potion: en la web los cubre `chat.md` (estados 14–16).
- Filtrar u ocultar los avisos (el interruptor los dibuja en línea, no los quita).
