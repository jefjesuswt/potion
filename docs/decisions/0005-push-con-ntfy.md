# 0005 — Notificaciones push con ntfy

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Contexto

SPEC §14 dejaba abierta la elección entre ntfy/UnifiedPush y FCM. Se eligió **ntfy**: no depende de Google, se puede autoalojar y sus notificaciones admiten botones que hacen peticiones HTTP directamente.

## Decisión

- **Puerto `PushNotifier`** y adaptador **`NtfyNotifier`**: publicación JSON en la raíz del servidor, con `Authorization: Bearer` si hay token de acceso. Usa `sequence_id` = `requestId` para poder **retirar** la notificación (`DELETE /<topic>/<seq>`) cuando el permiso se resuelve desde la app.
- **`PushDispatcher`** decide qué se notifica:
  - permisos pendientes, con botones;
  - sesiones con error;
  - veredictos **nuevos** (una vez por veredicto, aunque la tarjeta cambie después);
  - avisos `warning`/`error`, como la cuota al 70 %.
- **Presencia**: no se manda push si alguna app conectada está en primer plano. La app informa con `client.presence { foreground }`. Al hacer `hello` se asume primer plano, y al desconectarse cuenta como segundo plano.
- **Botones firmados**: los botones llaman a `POST /push/permission` del hub con `{ requestId, decision, sig }`.
  - `sig` es un **HMAC-SHA256** de `requestId:decision`, con un secreto propio (`~/.potion/push-secret`, 0600).
  - **El token del hub nunca viaja por ntfy.**
  - Una firma solo vale para esa petición y esa decisión, y el broker ya impide usarla dos veces (409).
  - Firma inválida: 403.
- **Privacidad (`detail`)**:
  - `minimal` (por defecto): la notificación no lleva el comando ni rutas, y **no tiene botón Aprobar**. Solo Denegar, y tocarla abre la app. Así no apruebas a ciegas algo que no ves, y en un servidor público no viaja nada sensible.
  - `full`: incluye el resumen (`Bash · ./gradlew test`) y el botón Aprobar. Recomendado solo con **ntfy autoalojado** o con un tema protegido por token.
  - Con `defaultToNo`, **nunca** hay botón Aprobar, ni en modo `full`, y la prioridad es 5.
- **Accesibilidad**: los botones los pulsa el teléfono, así que `push.hubUrl` debe ser una URL que el teléfono alcance (p. ej. la IP de Tailscale) y el hub debe escuchar en esa interfaz (`host`).
- **Deep links**: `potion://session/<id>` y `potion://card/<id>`. La app los registrará en la fase 1c.

## Configuración

Si falta la sección `push` en `~/.potion/config.yaml`, no hay push:

```yaml
host: 100.x.y.z          # IP de Tailscale del PC (para que el teléfono llegue al hub)
push:
  ntfyUrl: https://ntfy.tu-dominio.example   # o https://ntfy.sh
  topic: potion-<algo-largo-y-aleatorio>      # 16–64 caracteres [A-Za-z0-9_-]
  accessToken: tk_...                         # opcional, si el tema está protegido
  hubUrl: http://100.x.y.z:7317
  detail: minimal                             # o full
```

## Alcance de la v1

Las notificaciones las muestra la **app de ntfy**. Recibirlas dentro de la app de Potion (UnifiedPush, con ntfy como distribuidor) queda para la fase 1c.

## Verificación

- `bun test`: 55 tests (10 nuevos). Cubren:
  - firma: vale solo para esa petición y esa decisión;
  - formato exacto del JSON de ntfy y del `DELETE`;
  - nada de push con la app en primer plano;
  - `minimal` frente a `full`;
  - `defaultToNo` sin Aprobar;
  - un solo aviso por veredicto;
  - Aprobar desde la notificación desbloquea al agente y una segunda pulsación da 409;
  - una firma alterada da 403;
  - la notificación se retira al responder desde la app;
  - el token del hub no aparece en el mensaje.
- Test de mutación: ignorar `defaultToNo` hace fallar el test esperado.
- **No verificado**: el envío real a un servidor ntfy y la pulsación desde un teléfono. Para eso hace falta tu teléfono suscrito al tema (ver `hub/README.md`).
