# Feature: notificaciones dentro de la app

> Decisión: `docs/decisions/0052-notificaciones-en-la-app.md` (**aceptada**, opción (a): servicio en primer plano). Lo usan los verificadores (skill `verify-feature`).

## Propósito
Que el teléfono avise de lo que espera al usuario aunque Potion no esté abierto: permisos, planes y preguntas, errores, veredictos nuevos y turnos terminados. La notificación es de Potion, se agrupa por canal, abre la sesión o la tarjeta y, en los permisos, permite Aprobar o Denegar sin abrir la app. En la v1 solo Android; el escritorio sigue con los avisos dentro de la app.

El **contrato de avisos** (canales, sobre, botones, deep links, privacidad y textos) no depende del transporte. La opción aceptada es (a) y el verificador prueba la tabla común más la de (a); las alternativas descartadas no tienen estados aquí.

## Transporte
La decisión acepta la **opción (a)**: un servicio en primer plano de Potion con el WebSocket vivo. No hay que instalar ninguna otra app. Las opciones (b) FCM, (c) distribuidor embebido y (d) distribuidor externo (ntfy) quedan como **alternativas descartadas**; su detalle está en la decisión, no en este mapa.

## Archivos
Comunes al contrato:
- Hub, protocolo: `hub/src/protocol/client-messages.ts` y `client-responses.ts` (`push.notify`, `push.cancel`, `push.test`, `push.status`, y `push.register` si el transporte lo pide), `hub/src/protocol/push.ts` (sobre y tipos).
- Hub, envío: `hub/src/push/push-dispatcher.ts` (eventos y cancelaciones), `hub/src/push/websocket-notifier.ts` (opción a), `hub/src/api/bus-broadcaster.ts` y `hub/src/api/presence.ts` (conexiones y primer plano).
- Android, recepción: `app/androidApp/.../push/PushNotifications.kt` (canales y notificación local), `PushActionReceiver.kt` (botones).
- Android, enlaces: `app/androidApp/.../MainActivity.kt` (`intent-filter` y `onNewIntent`), `app/androidApp/.../WebShell.kt` (WebView de la web) y `app/shared/.../DeepLinks.kt` (rutas `potion://session/<id>` y `potion://card/<id>`); test `app/shared/.../DeepLinksTest.kt`.
- Android, puente de la web: `app/androidApp/.../bridge/PotionBridge.kt` + `BridgeJs.kt` (`window.potionBridge`), `Dictation.kt` (voz on-device), `AttachmentUpload.kt` (`POST /attachments`) y `push/PushBridge.kt` (estado/acciones de A1–A7).
- Web: Ajustes → Notifications vive en `web/src/settings/Notifications.tsx` (mismos test tags A1–A7) y usa el puente; en navegador/Tauri muestra «Desktop notifications are not available yet.».
- Compose: `app/shared/.../protocol/Push.kt` (sobre, estado y canal por aviso), `app/shared/.../push/PushSettings.kt` (prioridad de la fila), `app/shared/.../data/PushRepository.kt` (eventos del hub, la prueba salta el filtro de primer plano), `app/ui/.../settings/NotificationsSection.kt` (fila por estado con sus test tags), `app/ui/.../settings/NotificationsAccess.kt` (estado y acciones por plataforma), `app/ui/.../app/WorkspaceNavigator.kt` y `app/ui/.../board/BoardRoute.kt` (tarjeta inicial).
- Tests: `hub/test/push.test.ts`, `app/.../PushPayloadTest.kt` (sobre y canales), `app/.../PushSettingsTest.kt` (prioridad de la fila), `app/shared/.../DeepLinksTest.kt`.

De la opción (a), que es la aceptada:
- `app/androidApp/.../push/NotificationRelayService.kt` (servicio en primer plano y WebSocket) y `BootReceiver.kt`.

Las alternativas (b), (c) y (d) no tienen estados ni archivos en este mapa; su detalle está en la sección de alternativas descartadas de la decisión.

## Datos de prueba
- Teléfono Android emparejado con el hub y el hub en marcha.
- Para la opción (a): notificaciones activadas en Potion y, para el estado A3, optimización de batería **no** excluida.
- Permiso de ejemplo: Kai pide ejecutar `Bash(./gradlew test)` en una sesión llamada «Arreglar el login».
- Tarjeta de ejemplo: `c3edd8f7-d4f7-49de-8ac0-d636857a6dfc`, «Decisión 0052».
- Para deep links sin notificación:
  ```
  adb shell am start -a android.intent.action.VIEW -d "potion://session/s-1"
  adb shell am start -a android.intent.action.VIEW -d "potion://card/c3edd8f7-d4f7-49de-8ac0-d636857a6dfc"
  ```

## Estados esperados

Comunes a cualquier transporte:
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Permiso en primer plano | Disparar el permiso con Potion abierta | No aparece notificación; se ve la tarjeta de permiso `perm_impact` en el chat. Al pasar a segundo plano no llega la notificación atrasada. |
| 2 | Permiso en segundo plano | Disparar el permiso, pulsar Inicio | Notificación en el canal `potion_permissions`: título «Kai asks for permission», cuerpo con la herramienta y la sesión (minimal; `detail: full` añade el resumen). Botones «Allow» y «Deny» con `detail: full`; solo «Deny» con `defaultToNo`. Tocarla abre `potion://session/<id>`. |
| 3 | Plan o pregunta esperando | El agente pide un plan o hace una pregunta y se manda la app al fondo | Notificación en `potion_permissions` con el título de la persona; al tocarla se abre la sesión. Al responder en la app, la notificación desaparece. |
| 4 | Turno terminado | Enviar un mensaje y pasar la app a segundo plano antes de que termine | Notificación en `potion_agent`: título «Kai finished» y, con `detail: full`, el último texto del agente (minimal: «Open Potion to read it.»). Otro turno de la misma sesión sustituye al anterior; dos sesiones distintas dejan dos avisos. Tocarla abre `potion://session/<id>`. |
| 5 | Error de sesión | Hacer fallar una sesión con la app en segundo plano | Notificación en `potion_errors`: «Session error» y el título de la sesión. Tocarla abre `potion://session/<id>`. |
| 6 | Veredicto nuevo | Otro agente da PASS/FAIL/BLOCKED en una tarjeta | Notificación en `potion_verdicts`: «PASS · <título>» (o FAIL/BLOCKED). Tocarla abre `potion://card/<id>` y se ve el detalle de la tarjeta. |
| 7 | Aviso | Generar un `notice` de nivel warning/error (p. ej. cuota al 70 %) | Notificación en `potion_errors`: «Potion» y el texto del aviso. Tocarla abre la app. |
| 8 | Aprobar/Denegar desde la notificación | En el estado 2, pulsar «Deny» sin abrir Potion | La notificación se cancela; el agente recibe la denegación; si se vuelve a pulsar sobre una notificación vieja, el hub responde 409 y no se abre nada. Con «Allow» (solo `detail: full`), la sesión sigue. |
| 9 | Deep link a sesión | `adb shell am start -a android.intent.action.VIEW -d "potion://session/s-1"` | La app abre esa sesión (`chat_header_state` y el compositor); si ya estaba abierta, no duplica la actividad (`launchMode=singleTop`). |
| 10 | Deep link a tarjeta | `adb shell am start -a android.intent.action.VIEW -d "potion://card/<id>"` | La app abre el tablero con el detalle de esa tarjeta (`card_detail_title`). Si el id no existe: «That card no longer exists.» y se ve el tablero. |
| 11 | Enlace antes de emparejar | Abrir un deep link en una instalación sin hub | Primero se ve el emparejamiento; al terminar, se abre la sesión o tarjeta pendiente. |
| 12 | Canal silenciado | Silenciar `potion_agent` en los ajustes de Android | El turno termina sin sonido; el resto de canales sigue avisando. |
| 13 | Notificaciones bloqueadas | Desactivar las notificaciones de Potion en el sistema (Android 13+) | Fila `notifications_status_blocked`: «Android is blocking Potion notifications.» Botón `notifications_open_settings` («Open Android settings»). |
| 14 | Sin emparejar | Abrir Ajustes → Notifications sin hub emparejado | Fila `notifications_status_unpaired`: «Pair this phone with your hub first.» Botón `notifications_pair` («Pair»). |
| 15 | Hub antiguo | Hub anterior a esta decisión; la app no recibe `push.notify` ni conoce `push.status` | Fila `notifications_status_outdated`: «Update the hub to send notifications here.» Botón `notifications_retry`. |
| 16 | Escritorio | Abrir Ajustes → Notifications en GPUI | «Desktop notifications are not available yet.» No intenta registrar nada. |
| 17 | Privacidad en pantalla de bloqueo | Con el teléfono bloqueado, recibir un permiso con `detail: full` | La versión pública solo dice «Potion · needs your attention»; el comando y la sesión no se ven hasta desbloquear. |
| 18 | Cancelación al responder | Responder un permiso desde la app | La notificación de ese permiso desaparece (`push.cancel` o cancelación local); las demás siguen. |

## Estados de transporte

### Opción (a) — servicio en primer plano (elegida)
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| A1 | Servicio activo | Activar notificaciones y cerrar la app | Notificación fija `potion_connection`: «Potion · connected», importancia mínima, sin sonido ni vibración. Fila `notifications_status_on`: «Notifications are on · connected» y «This phone receives notifications from your hub.» Botones `notifications_test` («Send test notification») y `notifications_off` («Turn off»). |
| A2 | Servicio apagado | Pulsar «Turn off» o desactivar notificaciones | La notificación fija desaparece. Fila `notifications_status_off`: «Potion isn't listening for notifications.» Botón `notifications_enable` («Turn on notifications»). No llega ningún aviso. |
| A3 | Optimización de batería | Quitar la exclusión de batería de Potion y cerrar la app | Fila `notifications_status_battery`: «Android may stop Potion in the background.» Botón `notifications_battery` («Allow background»). El aviso puede retrasarse; al abrir la app se reconcilia. |
| A4 | Servicio matado por el fabricante | Activar ahorro agresivo y dejar el teléfono con la pantalla apagada | No llega el aviso. Al abrir Potion, el servicio vuelve, la notificación fija reaparece y se reconcilian permisos, planes y preguntas pendientes. Los avisos de turno/veredicto perdidos no vuelven. |
| A5 | Hub desconectado | Parar el hub con el servicio activo | Fila `notifications_status_hub_down`: «Can't reach the hub.» Botón `notifications_retry`. Vuelve sola al arrancar el hub. |
| A6 | Arranque tras reiniciar | Reiniciar el teléfono con las notificaciones activadas | El servicio arranca solo (`BOOT_COMPLETED`), la notificación fija reaparece y Ajustes dice «Notifications are on · connected». |
| A7 | Sin sección `push` | Quitar `push` de `config.yaml`, reiniciar el hub y abrir Ajustes | Sigue notificando con `detail: minimal`: no hay fila de error y el aviso de prueba llega. |

Cuando se cumplen varias condiciones, Ajustes muestra una sola fila, en este orden: bloqueadas > sin emparejar > hub antiguo > servicio apagado > hub desconectado > batería > activo. A1 y A3 no se ven a la vez: si falta la exclusión de batería, gana A3. El hub antiguo va antes que el interruptor: con un hub anterior a la 0052 no se pide encender nada, solo actualizar.

En la web única (0054, tarjeta 1.5) esta sección vive en **Settings → Notifications** (`web/src/settings/Notifications.tsx`) y el puente Android presta estado y acciones (`PushBridge.kt`); la web pinta las mismas filas y test tags. En navegador/Tauri no hay puente y se ve «Desktop notifications are not available yet.».

## Textos
| en | es |
|---|---|
| Notifications on this phone | Notificaciones en este teléfono |
| Android is blocking Potion notifications. | Android está bloqueando las notificaciones de Potion. |
| Potion isn't listening for notifications. | Potion no está escuchando notificaciones. |
| Android may stop Potion in the background. | Android puede parar Potion en segundo plano. |
| Pair this phone with your hub first. | Empareja este teléfono con tu hub primero. |
| Notifications are on · connected | Notificaciones activas · conectado |
| This phone receives notifications from your hub. | Este teléfono recibe notificaciones de tu hub. |
| Can't reach the hub. | No se puede contactar con el hub. |
| Update the hub to send notifications here. | Actualiza el hub para mandar notificaciones aquí. |
| Send test notification · Turn off · Turn on notifications · Check again · Pair · Open Android settings · Allow background | Mandar notificación de prueba · Desactivar · Activar notificaciones · Comprobar otra vez · Emparejar · Abrir ajustes de Android · Permitir en segundo plano |
| Potion · connected | Potion · conectado |
| Kai asks for permission | Kai pide permiso |
| Kai finished | Kai terminó |
| Session error | Error en la sesión |
| Potion · needs your attention | Potion · necesita tu atención |
| Open Potion to read it. | Abre Potion para leerlo. |
| Couldn't reach the hub. Open Potion. | No se pudo contactar con el hub. Abre Potion. |
| That card no longer exists. | Esa tarjeta ya no existe. |
| Desktop notifications are not available yet. | Las notificaciones de escritorio aún no están disponibles. |

## Fuera de alcance
- iOS y web.
- Notificaciones de sistema en GPUI: el escritorio solo muestra avisos dentro de la app.
- Historial de notificaciones dentro de la app.
- Recuperar avisos de turno, veredicto o error que se perdieron con el servicio muerto.
- Notificaciones de tarjetas en nodos: primero tienen que llegar al hub principal.
- Cambiar a mano los canales de Android desde Potion; se enlaza a los ajustes del sistema.
- Implementar las alternativas descartadas (b/c/d) salvo que se reabra la decisión.
