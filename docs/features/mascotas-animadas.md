# Feature: mascotas animadas (escritorio primero)

> Motor y estados: `docs/decisions/0022-mascotas-expresivas.md`, `design/mascots/PORTING.md` y la implementación de Compose en `app/ui/.../mascot/`. Dirección: `docs/decisions/0043-potion-ludica.md`. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Que las mascotas de GPUI estén vivas como las de Compose: respiran y hacen cosas distintas en reposo, y mientras su sesión trabaja se nota **qué** está haciendo (pensar, escribir, usar una herramienta), sin distraer.

## Archivos
- GPUI:
  - `gpui/src/ui/mascot/`: el motor de animación, a la par con `MascotLife`, `MascotAnimator`, `Keyframes` y `MascotStates` de Compose; las capas y pivotes de `PORTING.md`;
  - `gpui/src/state/`: la actividad de la sesión (lógica pura);
  - quién la usa: la barra lateral (fila de persona y de sesión), la cabecera del chat y la fila «X is thinking…» del chat.
- Compose:
  - `app/shared/src/commonMain/kotlin/dev/potion/shared/session/SessionActivity.kt`: función pura `sessionActivity` y `ActivityTracker` (conectado a `SessionActivityStore` y `TranscriptRepository`);
  - `app/ui/src/commonMain/kotlin/dev/potion/ui/mascot/`: `MascotStates.kt`, `MascotAnims.kt`, `MascotMotion.kt`, `MascotLife.kt`, `MascotAction.kt`, `MascotAnimator.kt`, `MascotTime.kt` (reloj compartido `MascotClock`), `Mascot.kt` (`mascot_activity` y visibilidad) y `SystemReducedMotion.kt` (fase 2 de este contrato);
  - quién la usa: `MobileHome.kt`, `SessionList.kt`, `ChatHeader.kt`, `ChatScreen.kt` (fila `chat_thinking_row`), `DebateScreen.kt` y `SettingsSections.kt` (`reduce_motion_toggle`).
- Tests: la actividad a partir de los eventos (pura, en los dos clientes), el planificador de reposo con semilla fija y un test de vista por estado en GPUI.

## Estados de la mascota
Los 9 de Compose (`MascotState`): Idle, Starting, Running, WaitingPermission, Error, Stopped, Done, Sleeping y Reading, con la misma animación que describe `PORTING.md` §States. Este contrato añade **tres estados de actividad**, que sustituyen a Running cuando se sabe qué hace la sesión:

| Actividad | Cuándo (función pura `session_activity`/`sessionActivity`) | Animación |
|---|---|---|
| **Thinking** | Sesión en marcha y nada desde tu mensaje o desde el último `tool_result` | Ojos arriba y a un lado, cabeza algo ladeada, puntitos que laten encima (`Dots`), balanceo lento |
| **Writing** | Llegan `text_delta` (o un `text` hace menos de 1,5 s) | Mira abajo hacia su texto, cabeceo corto al ritmo, de vez en cuando parpadea |
| **Working** | Hay un `tool_use` sin su `tool_result`. Matiz según la herramienta: *leer o buscar* (`Read`, `Grep`, `Glob`, `WebFetch`, `WebSearch`): mirada que recorre de lado a lado. *Editar* (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`): ojos abajo y «tecleo», un rebote corto y rápido. *Ejecutar* (`Bash` y el resto): concentrada (`Focused`) con burbujas | Las tres llevan el «bob» de trabajo de Running; cambia la mirada y el efecto |

### Reposo con variedad (Idle y Sleeping)
- **Siempre respiran:** escala suave del cuerpo, con el ciclo de `PORTING.md`. Ninguna mascota queda congelada en pantalla salvo Stopped.
- **Parpadeo y mirada al azar**, con el planificador de `MascotLife` (blink & glance).
- **Gestos de reposo variados** (*fidgets*), uno cada 8–20 s y nunca dos seguidos iguales:
  - mirar alrededor (LookAround);
  - botecito (Bounce);
  - asentir (Nod);
  - bostezo (Sleepy y vuelta);
  - estirarse (un estirón vertical breve);
  - girarse a mirar a la mascota de al lado en la lista.
- **Sleeping** solo respira despacio y a veces cambia de postura.

## Datos de prueba
- Hub de demo con `seed --turns` (`skills/verify-potion-desktop`): cuatro personas, una sesión terminada, una pregunta pendiente y un plan.
- Para la actividad: una sesión en marcha que piense, escriba y use `Read`, `Edit` y `Bash` (un turno corto en Haiku que lea un archivo, lo edite y ejecute un comando).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Reposo vivo | Barra lateral con personas sin sesión activa | Cada `persona_row-<n>` lleva su mascota (`mascot_<persona>`) respirando y parpadeando. En 60 s, al menos dos gestos de reposo distintos. Dos mascotas nunca van sincronizadas (fase aleatoria) |
| 2 | Pensando | Enviar un mensaje y mirar antes de la respuesta | La mascota de la sesión, en la fila (`session_row_<id>`), la cabecera del chat y «X is thinking…», en Thinking (`mascot_activity` = `thinking`) |
| 3 | Escribiendo | Mientras llega el texto | `mascot_activity` = `writing` |
| 4 | Trabajando | Mientras corre `Read`, `Edit` o `Bash` | `mascot_activity` = `working` y su matiz (`reading`/`editing`/`running`) |
| 5 | Termina | Llega `turn_end` | Done (un saltito y destello) y vuelta a Idle |
| 6 | Pide permiso o pregunta | Una herramienta pide permiso | WaitingPermission (la de Compose) |
| 7 | Movimiento reducido | El sistema pide menos movimiento o el ajuste «Reduce motion» (`reduce_motion_toggle`) en Ajustes → General (o modo lúdico «Off», cuando exista) | Sin gestos ni rebotes. Quedan la respiración (más suave), el parpadeo y el cambio de cara o de ojos que dice el estado. Así se sigue sabiendo qué hace cada una |
| 8 | Muchas en pantalla | Barra lateral con 10 o más personas | Fluido (sin caída visible de fps). Solo se animan las mascotas visibles; las que quedan fuera del scroll no piden frames |

## Reglas (0043)
- Nada tapa texto ni dura tanto que distraiga: los gestos de reposo duran menos de 1,2 s.
- La animación no cambia el tamaño ni el sitio de la fila (todo dentro de su caja).
- Un solo reloj por ventana. Nada de un temporizador por mascota.

## Fuera de alcance
- Escenas de dos (peleas, risas entre mascotas) de 0022: se quedan en Compose y en los debates.
- Sonido.
