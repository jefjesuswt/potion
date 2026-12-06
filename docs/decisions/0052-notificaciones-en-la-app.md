# 0052 — Notificaciones dentro de la app (servicio en primer plano)

**Estado:** aceptada · opción (a) · 2026-12-05

## Contexto

La decisión [0005](0005-push-con-ntfy.md) dejó el push en el hub: `PushDispatcher` decide qué merece un aviso, `NtfyNotifier` lo publica en un tema fijo y los botones Aprobar/Denegar llevan una firma HMAC de un solo uso. Pero la notificación la pinta la **app de ntfy**, no Potion.

Eso tiene tres problemas para el uso diario:

- hace falta configurar `push.ntfyUrl`, `push.topic` y suscribirse a mano en otra app;
- la notificación no se ve como Potion ni puede abrir directamente una sesión o una tarjeta;
- 0005 dejó para la fase 1c recibirlas dentro de Potion con UnifiedPush, y esa fase no se hizo.

El requisito del usuario es más estricto que 0005: **las notificaciones las muestra la propia app de Potion y no hay que instalar ninguna otra app**, tampoco ntfy ni otro distribuidor de UnifiedPush. Esta decisión compara cómo llega el aviso al teléfono con la app cerrada. El usuario eligió la **opción (a)** el 2026-12-05; (b), (c) y (d) quedan como alternativas descartadas. La implementación aún no está hecha.

Alcance: Android primero. El escritorio (GPUI) sigue mostrando sus avisos dentro de la app; las notificaciones del sistema en escritorio quedan para otra entrega.

## Opciones

Todas parten del mismo hub y del mismo contrato de avisos (apartado 3). Cambia cómo el teléfono mantiene el canal y qué piezas añade.

| Opción | Resultado | Apps extra | Dependencia de terceros | Batería | Latencia | Doze | Sin Google Play |
|---|---|---|---|---|---|---|---|
| **(a) Servicio en primer plano de Potion** con el WebSocket vivo | **Elegida** | Ninguna | Ninguna | Media: socket persistente y radio despierta; hay que medirla | Inmediata: el aviso viaja por el WS que ya está abierto | El servicio en primer plano queda fuera del Doze normal; los ahorros agresivos de algunos fabricantes pueden matarlo. Hay que pedir exclusión de optimización y probarlo | Sí |
| **(b) FCM** | Descartada | Ninguna, si el teléfono tiene Play Services | Google: FCM y un proyecto Firebase; el hub guarda credenciales | Baja: un solo socket del sistema, compartido entre apps | Baja, normalmente < 1 s, pero puede agruparse | FCM entrega en Doze con prioridad alta, con cuotas | No: sin GMS (o con microG) no es fiable |
| **(c) UnifiedPush con distribuidor embebido** | Descartada | Ninguna | Google si se usa el `embedded_fcm_distributor` oficial; ninguno si se escribe uno propio por WebSocket | Baja con el embebido FCM; media con el propio por WebSocket | Buena con FCM; inmediata con WebSocket | La del transporte que use: FCM la gestiona; el propio por WebSocket hereda el Doze de (a) | Solo con el distribuidor propio por WebSocket; el `embedded_fcm_distributor` no |
| **(d) UnifiedPush con distribuidor externo** (lo que proponía la primera versión) | Descartada | **Sí**: ntfy u otra app de distribuidor | El distribuidor y, si no es autoalojado, su servidor | Baja: el distribuidor mantiene una conexión y la multiplexa | Baja, según distribuidor y servidor | El distribuidor ya tiene su propio servicio en primer plano | Sí |

- **(c) tiene dos variantes y no son equivalentes.** El distribuidor embebido **oficial** (`embedded_fcm_distributor`) usa FCM y Google Play Services por debajo: no evita a Google. La otra variante es escribir un distribuidor propio por WebSocket; entonces la app sigue necesitando el servicio en primer plano de (a), con su notificación fija, y UnifiedPush solo añade una capa de protocolo. Para un solo hub no aporta nada sobre (a); solo tiene sentido si se quiere poder cambiar de distribuidor en el futuro.
- **(d) incumple el requisito principal**: obliga a instalar otra app. Se queda en la tabla como alternativa descartada.
- **(b) ya lo descartó 0005** por depender de Google. Sigue descartado salvo que el usuario prefiera esa dependencia a cambio de gastar menos batería.

## Decisión: opción (a)

**Un servicio en primer plano de Potion que mantiene el WebSocket del hub.** El usuario la eligió el 2026-12-05.

Es la única que cumple a la vez: ninguna app extra, ninguna dependencia de Google, funciona sin Play y entrega en el momento. Además arregla de paso la tarjeta `a7db8040` (la conexión ya no se corta al minimizar): el servicio mantiene el mismo WebSocket que usa la app, así que los eventos llegan aunque la pantalla esté apagada.

Costes que hay que aceptar y verificar en un teléfono real:

- **Notificación fija discreta.** Android obliga a mostrar una notificación permanente mientras el servicio corre. Va en un canal propio de importancia mínima, sin sonido ni vibración: «Potion · connected».
- **Batería.** Un socket persistente y un proceso vivo cuestan más que FCM o que un distribuidor compartido. Se mitiga con heartbeat largo (ping cada 30–60 s), reconexión con backoff y sin despertar la pantalla. **No está medido**: es el primer dato que hay que tomar antes de dar la opción por buena.
- **Doze y fabricantes.** El servicio en primer plano evita el Doze normal, pero algunas capas (Xiaomi, Huawei, Samsung) matan servicios igualmente. La app pedirá exclusión de optimización de batería y explicará por qué; Ajustes dirá si el servicio está vivo.
- **Tipo de servicio en primer plano.** `targetSdk 37` exige declarar `foregroundServiceType`. Hay que elegir entre `remoteMessaging` y `specialUse` (o `dataSync`, que en Android 15+ tiene límite de 6 h/día y, además, no se puede arrancar desde `BOOT_COMPLETED`). Es otra razón para preferir `remoteMessaging`; **no está verificado** cuál acepta mejor el sistema en los teléfonos del usuario.
- **Arranque tras reiniciar.** El servicio se relanza al arrancar el teléfono (`BOOT_COMPLETED`) solo si el usuario había activado las notificaciones.

Las opciones (b), (c) y (d) quedan descartadas y se detallan al final. Si en el futuro se reabre la decisión, el contrato (canales, botones, enlaces, textos) no cambia: solo cambia el transporte.

## Opción (a) aceptada

### 1. Reparto de piezas

- **Android** mantiene un servicio en primer plano (`NotificationRelayService`) con el WebSocket del hub. Al recibir un evento que merece aviso, construye la notificación local. El servicio también atiende los botones y los enlaces.
- **El hub** no necesita un proveedor externo: `PushDispatcher` sigue decidiendo qué se avisa y manda el sobre por el WebSocket que ya está abierto, con un mensaje nuevo `push.notify`. Distingue Android por el `hello.client` que añade la 0051; sin ese campo no manda nada. Reutiliza el bus y el registro de conexiones (`hub/src/api/bus-broadcaster.ts`, `hub/src/api/presence.ts`) para llegar solo a las conexiones Android que no estén en primer plano.
- **`PushNotifier`** se mantiene como puerto. Entran:
  - `WebSocketNotifier` (opción a): manda `push.notify` y `push.cancel` a las conexiones Android que no estén en primer plano.
  - `NtfyNotifier` (0005): se conserva para quien ya tenga el modo antiguo.
  - `FcmNotifier` / `UnifiedPushNotifier`: pertenecen a las alternativas descartadas; no se implementan.

### 2. El sobre

Es independiente del transporte: el hub construye el mismo `PushPayload` y cada transporte solo cambia cómo lo lleva.

```ts
type PushPayload = {
  v: 1;
  kind: "permission" | "question" | "plan" | "verdict" | "error" | "turn" | "notice";
  title: string;
  body: string;
  tag: string;              // p. ej. "permission:<requestId>" o "turn:<sessionId>"
  sessionId?: string;
  cardId?: string;
  priority?: 1 | 2 | 3 | 4 | 5;
  actions?: PushAction[];   // misma forma que 0005
};
```

- `push.cancel { tag }` retira el aviso con ese `tag` (permiso resuelto, plan respondido, etc.).
- Los textos se recortan: el sobre va por el WS, pero no conviene engordar el canal de eventos.
- La app **no** reenvía el mensaje a la app de ntfy: lo interpreta y publica una notificación local. Así el texto, los canales y los botones son de Potion.

### 3. Qué se notifica y en qué canal

Se mantienen los avisos de 0005 y se añade el turno terminado:

| Aviso | Se dispara con | Canal de Android | Al tocarlo |
|---|---|---|---|
| Permiso pendiente | `permission.requested` | `potion_permissions` | `potion://session/<id>` |
| Plan o pregunta esperando | `plan.changed` / `questions.changed` con `pending` | `potion_permissions` | `potion://session/<id>` |
| Sesión con error | `session.status` con `error` | `potion_errors` | `potion://session/<id>` |
| Aviso `warning`/`error` | `notice` | `potion_errors` | Abre la app |
| Veredicto nuevo | `verdict.submitted` | `potion_verdicts` | `potion://card/<id>` |
| El agente terminó | `session.turn_ended` con `outcome: "success"` | `potion_agent` | `potion://session/<id>` |

Canales de Android (se crean al arrancar, con nombre y descripción en inglés; GPUI los traducirá cuando tenga notificaciones de sistema):

| id | Nombre | Importancia | Contenido |
|---|---|---|---|
| `potion_connection` | Connection | Min | notificación fija del servicio (solo opción a) |
| `potion_permissions` | Permissions | High | permisos, planes y preguntas |
| `potion_errors` | Session errors | High | errores y avisos |
| `potion_verdicts` | Verdicts | Default | PASS, FAIL o BLOCKED nuevos |
| `potion_agent` | Agent finished | Default | fin de turno |

- **Un aviso por evento que espera respuesta** (permiso, plan o pregunta), con un `tag` estable para poder retirarlo.
- **Un aviso por sesión para el fin de turno**: uno nuevo sustituye al anterior de esa sesión. Los permisos no se colapsan entre sí, porque cada uno tiene sus propios botones.
- **Nada si alguna app está en primer plano.** Se mantiene `client.presence { foreground }` y `Presence.hasForegroundClient()`. Si el aviso llega justo cuando la app pasa a primer plano, la app lo descarta.
- **Privacidad:** con `detail: minimal` (por defecto) no viaja el comando ni la ruta. La notificación muestra el título; la versión pública de la pantalla de bloqueo solo dice «Potion · needs your attention». Con `detail: full` el cuerpo lleva el resumen y el botón Aprobar, pero la versión pública sigue sin detalles.
- **`defaultToNo`:** nunca hay botón Aprobar, ni con `detail: full`; prioridad 5 y solo Denegar.

### 4. Aviso nuevo: el agente terminó su turno

- `PushDispatcher` escucha `session.turn_ended` con `outcome: "success"` y manda un aviso `kind: "turn"` con `tag: "turn:<sessionId>"`.
- Un turno nuevo de la misma sesión sustituye al anterior; dos sesiones distintas dejan dos avisos.
- Con `detail: minimal` el cuerpo no lleva el texto del agente: «Open Potion to read it.»
- No se avisa si la app está en primer plano. Si el servicio estaba muerto cuando terminó el turno, el aviso se pierde: no hay historial de notificaciones en esta entrega.

### 5. Botones Aprobar/Denegar

Son los mismos de 0005, sin cambios en el hub:

- `POST /push/permission` con `{ requestId, decision, sig }`;
- `sig` = HMAC-SHA256 de `requestId:decision` con `~/.potion/push-secret`;
- el token del hub nunca viaja al teléfono;
- una firma solo vale para esa petición y esa decisión; el `PermissionBroker` devuelve 409 si ya no está pendiente.

En Android, cada acción de la notificación es un `PendingIntent` a un `BroadcastReceiver` propio. El receptor de botones **no se exporta**: solo lo lanzan nuestros `PendingIntent`. El receptor hace el POST con el cuerpo que ya trae el sobre y, al terminar:

- éxito: cancela la notificación;
- 403/409: cancela igualmente (la petición ya no existe) y no muestra un error molesto;
- fallo de red: deja la notificación y muestra «Couldn't reach the hub. Open Potion.» como texto secundario, sin abrir la app.

No se usa el botón HTTP de ntfy: la notificación es de Potion y el POST lo hace Potion.

### 6. Enlaces profundos

Se mantienen los formatos de 0005:

- `potion://session/<id>`: abre esa sesión en el chat.
- `potion://card/<id>`: abre el tablero con el detalle de esa tarjeta.

Cambios en Android:

- `MainActivity` gana un `intent-filter` para `android.intent.action.VIEW` con esquema `potion` y `launchMode="singleTop"`; `onNewIntent` reenvía el enlace al grafo.
- El grafo guarda un **enlace pendiente** si la app aún no está emparejada o el hub está desconectado, y lo consume al estar lista.
- Si la tarjeta ya no existe, se muestra «That card no longer exists.» y se abre el tablero; si la sesión no existe, se muestra el mismo aviso y se vuelve al inicio.
- El enlace no lleva token ni firma: solo navega dentro de la app.

### 7. Ajustes → Notifications

La sección muestra el estado real del teléfono y del hub. Los estados de transporte van por opción; esta tabla es la de la opción (a):

| Estado | Texto principal | Acción |
|---|---|---|
| Sin permiso de notificaciones | «Android is blocking Potion notifications.» | «Open Android settings» |
| Servicio apagado | «Potion isn't listening for notifications.» | «Turn on notifications» |
| Optimización de batería | «Android may stop Potion in the background.» | «Allow background» |
| Sin emparejar | «Pair this phone with your hub first.» | «Pair» |
| Activo | «Notifications are on · connected» / «This phone receives notifications from your hub.» | «Send test notification» + «Turn off» |
| Hub desconectado | «Can't reach the hub.» | «Check again» |
| Hub antiguo | «Update the hub to send notifications here.» | «Check again» |
| Escritorio | «Desktop notifications are not available yet.» | — |

- Si se cumplen varias condiciones, Ajustes muestra una sola fila, en este orden: bloqueadas > sin emparejar > servicio apagado > hub desconectado > batería > activo.
- «Send test notification» manda una notificación de prueba **aunque la app esté abierta**: no respeta la presencia.
- Los canales se listan con nombre y un enlace a los ajustes de Android (`Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS`).
- «Allow background» abre la pantalla de optimización de batería del sistema para Potion.
- La sección es la misma en GPUI, pero allí muestra el aviso de escritorio y no intenta registrar nada.

### 8. Configuración

En la opción (a) **no hace falta la sección `push`**: si el teléfono está emparejado y el servicio activo, el hub manda los avisos. La sección solo ajusta el detalle y conserva el modo antiguo:

```yaml
host: 100.x.y.z              # para que el teléfono llegue al hub
push:
  detail: minimal            # o full; por defecto minimal
  hubUrl: http://100.x.y.z:7317   # opcional: solo si los botones no pueden usar la URL del emparejamiento
  ntfyUrl: https://ntfy...   # opcional, modo antiguo
  topic: potion-...          # opcional, modo antiguo
```

- Sin sección `push`, la opción (a) sigue notificando con `detail: minimal`. Esto es lo que pasa hoy en la máquina del hub principal, que no tiene sección `push`.
- `ntfyUrl`/`topic`/`accessToken` siguen siendo válidos para el modo antiguo; si están y no hay servicio (a) ni otro transporte, se usa `NtfyNotifier`.
- `push.hubUrl` solo es obligatorio para los transportes que devuelven botones desde fuera del WS (b/c/d); en (a) la app ya conoce la URL del hub por el emparejamiento.

### 9. Compatibilidad y errores

- El protocolo sube a **0.39.0**, la siguiente a la **0.38.0** de la decisión 0051 (que sigue en otra rama). Cambios aditivos:
  - `push.notify { payload: PushPayload }` (hub → cliente Android);
  - `push.cancel { tag }` (hub → cliente Android);
  - `push.test {}` (cliente → hub; manda un aviso de prueba por el transporte activo);
  - `push.status {}` devuelve `{ transport, detail, connected }`, sin endpoints ni secretos.
  - Si se elige (b), (c) o (d), la misma 0.39.0 añade `push.register { transport, ... }`, `push.unregister { registrationId }` y los campos de cada transporte. Se definen antes de implementar; no hay dos subidas de versión.
- El filtro de primer plano usa el `client.presence { foreground }` que ya existe en el protocolo y en `presence.ts`: no es un mensaje `push.*` nuevo. El hub manda `push.notify` solo a las conexiones Android en segundo plano; la app también descarta localmente lo que llegue justo al pasar a primer plano.
- Un **cliente viejo con hub nuevo** ignora `push.notify` y sigue como hoy; no se rompe nada.
- Un **cliente nuevo con hub viejo** no recibe `push.notify` y no conoce `push.status`; la app lo traduce a «Update the hub to send notifications here.».
- Si el sistema mata el servicio, la app reconecta con backoff y, al volver, **reconcilia** permisos, planes y preguntas pendientes (esos estados están en el hub). Los avisos de turno, veredicto y error que se perdieron no se recuperan.
- Un fallo de red no borra nada; Ajustes muestra «Can't reach the hub.».
- No se implementa FCM de respaldo ni UnifiedPush embebido en la opción (a): sin servicio vivo, no hay notificaciones del sistema. Es una decisión explícita, no un fallo silencioso.

## Alternativas descartadas

No se implementan. Se documentan para que la decisión quede completa y para saber qué implicaría reabrirla. Solo cambia el transporte; canales, sobre, botones, enlaces, privacidad y textos de Ajustes se mantienen.

- **(b) FCM:** `push.register { transport: "fcm", token, deviceName? }`; el hub habla con FCM HTTP v1 con una cuenta de servicio (`push.fcmCredentials`). Sin servicio en primer plano; el teléfono necesita Play Services. La app nueva debe pedir el token y renovarlo. Google ve el aviso y puede agruparlo; con `detail: full` vería el resumen, así que la privacidad empeora frente a (a).
- **(c) Distribuidor embebido:** si se usa el `embedded_fcm_distributor` oficial, por debajo es (b): `push.register { transport: "fcm", token, deviceName? }` y Google Play Services, sin notificación fija de Potion. Si se escribe un distribuidor propio por WebSocket, es (a) con `push.register { transport: "unifiedpush", endpoint, p256dh, auth, deviceName? }`: sigue el servicio en primer plano y la notificación fija, y añade capas sin ahorrar batería.
- **(d) Distribuidor externo:** el diseño de la primera versión. `push.register { transport: "unifiedpush", endpoint, p256dh, auth, deviceName? }` con el endpoint que da la app de ntfy; el hub guarda la tabla `push_registrations`, cifra con Web Push (RFC 8291, `aes128gcm`, sin VAPID en la v1) y borra el registro con 404/410. Necesita `push.hubUrl` y, si se usa, `ntfyUrl`/`topic` como en 0005. Es la única que incumple el requisito de no instalar otra app.

## Consecuencias

- La opción (a) es la única que cumple el requisito del usuario sin depender de Google. A cambio, el teléfono muestra una notificación fija y gasta más batería; ambas cosas hay que medirlas antes de dar la feature por cerrada.
- El hub gana un transporte por WebSocket y deja de necesitar un proveedor externo. `PushDispatcher` y los botones de 0005 no cambian de contrato.
- La app necesita `POST_NOTIFICATIONS` (Android 13+), un servicio en primer plano con su tipo declarado y un `BroadcastReceiver` para los botones.
- Siguen sin notificarse los nodos ni los avisos de escritorio. El detalle de cada estado y sus textos están en `docs/features/notificaciones.md`.
- El coste real de batería, el comportamiento en Doze y la supervivencia del servicio en cada fabricante **no están verificados**: son la primera prueba de la implementación.

## Verificación

- **Hub:** tests nuevos para el sobre, `push.notify` solo a conexiones Android en segundo plano, `push.test` sin respetar presencia, fin de turno, `push.cancel` y compatibilidad con `NtfyNotifier`.
- **Android:** tests de `PushPayload` y del estado de Ajustes; test de que un `potion://session/<id>` y un `potion://card/<id>` abren la pantalla correcta; Compose test de los estados de Ajustes; test de que el servicio se para y arranca con el interruptor.
- **Manual, con el teléfono:** activar notificaciones, disparar un permiso con la app en segundo plano, Denegar sin abrir Potion, deep link a sesión y tarjeta, y medir batería durante un día. Capturas y video en `.potion/runs/<tarjeta>/`.
- **Antes de aceptar la opción elegida:** medir batería real en 24 h, comprobar Doze y el ahorro del fabricante (matar la app, bloquear la pantalla, cambiar de red), medir la latencia de un permiso en segundo plano y verificar que con `detail: minimal` no viaja el comando ni la ruta.
- **No verificado en esta entrega:** la opción (a) está aceptada, pero la implementación no ha empezado; la batería, el Doze y la supervivencia del servicio siguen sin medir.
