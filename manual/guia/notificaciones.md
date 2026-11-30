# Notificaciones push

Si no estás mirando la app, Potion puede avisarte en el móvil cuando un agente te necesita. Usa **[ntfy](https://ntfy.sh)**: no depende de Google, se puede alojar en tu propio servidor y sus notificaciones admiten botones.

## Qué se notifica

Solo cuando **ninguna app de Potion está en primer plano**:

- **permisos pendientes**, con botones;
- **preguntas** de un agente: «&lt;Persona&gt; has a question for you» o «… has N questions for you»;
- **planes por revisar**: «&lt;Persona&gt; has a plan for you» (sin botones: el plan se revisa en la app);
- **sesiones con error**;
- **veredictos nuevos**, una vez por veredicto;
- **avisos**, como la cuota al 70 %.

Al tocar una notificación se abre la sesión o la tarjeta. Si respondes desde la app, la notificación se retira sola.

## Cómo activarlas

Desde la app todavía no se puede («Push with ntfy» aparece como «Soon» en escritorio, y Android dice «Today this lives in ~/.potion/config.yaml (push).»). Se hace en el archivo:

![Ajustes → Notifications en escritorio, con las opciones marcadas Soon](/capturas/escritorio/32-ajustes-notifications.png)


1. Instala la app **ntfy** en el móvil y suscríbete a un tema (en tu servidor o en ntfy.sh).
2. Añade la sección `push` a `~/.potion/config.yaml`:

   ```yaml
   host: 100.x.y.z          # IP de Tailscale del PC, para que el móvil llegue al hub
   push:
     ntfyUrl: https://ntfy.tu-dominio.example   # o https://ntfy.sh
     topic: potion-algo-largo-y-aleatorio       # 16–64 caracteres [A-Za-z0-9_-]
     accessToken: tk_...                        # opcional, si el tema está protegido
     hubUrl: http://100.x.y.z:7317              # cómo llega el MÓVIL al hub
     detail: minimal                            # o full
   ```

3. Reinicia el hub.

::: warning El tema es un secreto
En un servidor público, quien conozca el nombre del tema puede leer tus notificaciones. Usa un nombre largo y difícil de adivinar, un tema con token o tu propia instancia de ntfy.
:::

## `minimal` o `full`

| | `minimal` (por defecto) | `full` |
|---|---|---|
| Qué cuenta | Que una persona espera, sin el comando ni rutas | El resumen, por ejemplo «Bash · ./gradlew test» |
| Botones | Solo **Denegar** (tocarla abre la app) | **Aprobar** y **Denegar** |
| Recomendado para | Servidores públicos como ntfy.sh | ntfy propio o temas protegidos por token |

Con `minimal` no puedes aprobar a ciegas algo que no ves. Y en las peticiones arriesgadas **nunca** hay botón Aprobar, ni siquiera en `full`.

## Seguridad de los botones

Los botones llaman directamente al hub, en `hubUrl`, con una firma de un solo uso para esa petición y esa decisión. **El token del hub nunca viaja por ntfy.** Por eso `hubUrl` tiene que ser una dirección que el móvil alcance (por ejemplo la IP de Tailscale) y el hub tiene que escuchar en ella (`host`).

Una firma alterada se rechaza, y un segundo toque sobre la misma notificación no hace nada.
