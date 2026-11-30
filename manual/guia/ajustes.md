# Ajustes

En escritorio, «Menu → Settings» abre Ajustes como una ventana sobre la app, con las secciones a la izquierda. Se cierra con ✕, con `Esc` o haciendo clic fuera. En Android, Ajustes es **una sola página** que se abre con el icono de persona de la portada; tiene las mismas partes una debajo de otra.

Varias opciones todavía se cambian solo en archivos. La app lo dice con «Soon» o con un aviso como «Editing from the app is coming soon. Today this lives in ~/.potion/config.yaml.».

## General

![Ajustes → General en escritorio](/capturas/escritorio/25-ajustes-general.png)

- **Theme**: «System», «Light» o «Dark». «System» sigue al sistema operativo en vivo. Se recuerda.
- **Language**: «English» o «Español». En escritorio el cambio es inmediato.
- **Keyboard shortcuts**: próximamente.

## Knowledge

Tu `USER.md`, el `MEMORY.md` de cada persona y los aprendizajes por revisar. Todo en [Memoria y conocimiento](./memoria).

## Providers

![Ajustes → Providers en escritorio](/capturas/escritorio/27-ajustes-providers.png)

**Agent runtimes**: quién ejecuta a los agentes y cuántos modelos encontró el hub para cada uno.

| Runtime | Qué es |
|---|---|
| **Claude** | El Agent SDK, runtime por defecto. Usa tu suscripción y su cuota de 5 horas. |
| **OpenCode** | Límite y cuota propios. Para usarlo, pon `runtime: opencode` en una persona. |
| **agy** (Gemini) | Antigravity CLI, con su propio límite. `runtime: agy` en una persona. |

Si un runtime no aparece, el hub no encontró su comando: revisa que esté en el `PATH` o indica la ruta en `config.yaml` (`opencodeExecutable`, `agyExecutable`).

## Personas

La lista del equipo con su rol y modelo, y «Edit» para abrir el [editor](./personas-y-roles#como-crear-o-editar-una-persona).

## Sessions

![Ajustes → Sessions en escritorio](/capturas/escritorio/29-ajustes-sessions.png)

**Limits**, los frenos que protegen tu cuota y tu RAM. Hoy se cambian en `~/.potion/config.yaml`:

| Límite | Por defecto | Para qué |
|---|---|---|
| **Concurrent sessions per runtime** | Claude 2 · OpenCode 4 · agy 2 | Las que sobran esperan en la cola de su runtime (`runtimeLimits`). |
| **Max turns per session** | Worker 60 · Verifier 25 · Coordinator 40 | Corta los bucles antes de que gasten cuota. Se ajusta por persona. |
| **Pause the queue at** | 70 % | Parte de la ventana de 5 horas a partir de la cual te pregunta antes de arrancar más. |
| **Free memory needed to start** | 2 GB | RAM libre que se comprueba antes de cada sesión (`minFreeMemoryMb`). |

## Skills & MCP

![Ajustes → Skills & MCP en escritorio](/capturas/escritorio/30-ajustes-skills-mcp.png)

- **MCP servers**: `potion`, el servidor que trae el hub («Built in»): sesiones, tablero, evidencia y veredictos. Cada rol recibe solo sus herramientas. Añadir otros servidores MCP desde la app llegará pronto.
- **Skills**: instrucciones reutilizables que una persona puede cargar. Se sugieren `show-me-your-work` (llevar un `decisions.tsv` mientras se trabaja) y `create-verification-skill` (convertir una comprobación manual en un script). Instalar y gestionar skills desde la app llegará pronto.

## Evals

Las evals a ciegas de souls y los logs de decisiones. Ver [Evals](./rutinas-debates-evals#evals).

## Notifications

![Ajustes → Notifications en escritorio](/capturas/escritorio/32-ajustes-notifications.png)

Las notificaciones push con ntfy. Hoy se configuran en `config.yaml`: ver [Notificaciones push](./notificaciones).

## Hub

![Ajustes → Hub en escritorio](/capturas/escritorio/33-ajustes-hub.png)

**Local services** («Closing the app keeps local services running.»): el estado del hub y de SearXNG, cada uno con una pastilla «Running», «Stopped», «Starting» o «Not installed».

**Hub.** Muestra la versión de Potion y el puerto, por ejemplo «Potion 0.1.0 · :7419» (la versión del protocolo va en el tooltip).

- «Restart» y «Stop» solo aparecen si el hub es local (127.0.0.1) y hay un comando para lanzarlo (`hubCommand` o el `potion-hub` del paquete).
- «Restart» lo para, espera a que se libere el puerto y lo vuelve a lanzar; la app se reconecta sola.
- Con el hub parado, la fila ofrece «Start».
- Con un hub remoto solo ves el estado.

**SearXNG.** Un buscador local que da a los agentes la herramienta `web_search` sin chocar con las páginas anti-bots de Google o DuckDuckGo. Corre como un contenedor de Podman llamado `searxng`.

- «Start», «Stop» y «Restart» los ejecuta el hub, así que también funcionan desde el móvil.
- Si el contenedor existe pero no responde, el hub lo arranca solo al iniciar. Para evitarlo: `search.autostart: false`.
- Su dirección por defecto es `http://127.0.0.1:8888` (`search.searxngUrl` o `POTION_SEARXNG_URL`).
- Sin Podman o sin contenedor: «Not installed» y la nota «Run SearXNG with Podman as `searxng`».
- Con el hub parado, SearXNG sale como «Unknown».

**Pair a device.** El QR, la URL y el PIN para emparejar otro dispositivo. Ver [Emparejar el móvil](./emparejar).

## Ajustes en Android

La página única de Android incluye, además, los límites como desplegables, los runtimes con su estado («Default», «Available») y, al final, **«This hub»** con la dirección del hub conectado y la versión de Potion.

<div class="moviles">

![Ajustes Android: aprendizajes y runtimes](/capturas/android/13-ajustes-3.png)

![Ajustes Android: límites y MCP](/capturas/android/13-ajustes-4.png)

![Ajustes Android: skills y evals](/capturas/android/13-ajustes-5.png)

![Ajustes Android: logs de decisiones, push y This hub](/capturas/android/13-ajustes-6.png)

</div>

::: info Idioma en Android
En Android el selector de idioma dice «The app is in English for now»: el cambio a español está disponible en la app de escritorio.
:::
