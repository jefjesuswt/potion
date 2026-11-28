# Tarea: herramienta `web_search` del hub (SearXNG local)

Repo Potion. El hub está en Bun/TypeScript, en `hub/`. Lee primero `CLAUDE.md` y `docs/features/browser.md`.

## Objetivo
Los agentes pueden buscar en la web sin pasar por el navegador compartido (Google bloquea al Chromium sin ventana). Para eso, el hub tiene una herramienta MCP `web_search` que consulta un **SearXNG local**.

## Diseño
- **URL:** sale de `config.yaml` del hub, en la clave `search.searxngUrl` (mira cómo se leen las demás claves en `hub/src/config/`), o de la variable de entorno `POTION_SEARXNG_URL`. Por defecto es `http://127.0.0.1:8888`.
- **Petición:** `GET <url>/search?q=<query>&format=json&language=<lang>&pageno=1`, con 10 segundos de timeout.
- **Entrada:** `{ query: string (1-400), language?: string (por defecto "auto"), limit?: number (1-10, por defecto 5) }`.
- **Salida:** `{ results: [{ title, url, snippet }] }`, con `snippet` tomado de `content` y recortado a 300 caracteres. Se descartan los resultados sin `url`.
- **Errores:** si SearXNG no responde, la herramienta devuelve un error claro: «web_search: SearXNG is not reachable at <url> (is the container running?)». El hub no se cae.
- **Dónde:**
  - el cliente HTTP va en su propio módulo, `hub/src/search/searxng-client.ts`, con `fetch` inyectable para los tests;
  - la herramienta se añade en `hub/src/coordinator/hub-toolset.ts`, como las demás;
  - `web_search` se añade a `hubTools` en los cuatro roles de `roles/*.yaml`.
- **Descripción para el agente:** «Search the web (local SearXNG). Use it instead of opening google.com in the shared browser. Returns title, url and snippet; open a result with the browser only if you need the full page.»

## Arranque de SearXNG
Al arrancar, el hub comprueba si SearXNG responde (`GET <url>/healthz`, o `/search?q=ping&format=json`, con 2 segundos de timeout). Si no responde, y además `search.autostart` (por defecto `true`) lo permite, existe `podman` en el PATH y el contenedor `searxng` existe (`podman container exists searxng`), ejecuta `podman start searxng`.
- Todo esto va en segundo plano: el hub no espera a SearXNG para escuchar.
- Si falla, deja un aviso en el registro («SearXNG not started: …») y sigue funcionando.
- Va en su propio módulo, `hub/src/search/searxng-autostart.ts`, con el lanzador de procesos inyectable para los tests.
- Test: con el lanzador falso, si SearXNG no responde y el contenedor existe, se llama a `podman start searxng`; si responde, no se llama; si `autostart` es `false`, no se llama.

## Control desde la app
Cumple la parte del hub de `docs/features/servicios-locales.md`:
- Peticiones nuevas en el protocolo:
  - `search.status`, que devuelve `{ url, state, autostart }`;
  - `search.control { action: "start" | "stop" | "restart" }`, que ejecuta `podman <action> searxng` y devuelve el nuevo `search.status`;
  - `hub.shutdown`, que responde `{}` y luego sale limpiamente con el mismo camino que SIGTERM (mira `hub/src/main.ts`).
- Después ejecuta `cd hub && bun run schema`. Añade los modelos mínimos a `app/shared/.../protocol/` (las `Request` en `Requests.kt`) y a `gpui/src/protocol/`, sin UI, para que los tests de fixtures pasen.
- Tests: `search.status` informa `not_installed` si `podman container exists` falla; `search.control` llama a `podman` con la acción; `hub.shutdown` llama al cierre inyectado.

## Reglas
- No toques `app/` ni `gpui/`.
- No hagas commits ni cambies de rama.
- No lances la app.
- SearXNG ya corre en `127.0.0.1:8888`. Puedes usarlo para una prueba manual, pero los tests no dependen de él.

## Hecho cuando
1. `hub/test/web-search.test.ts`, con un `fetch` falso, comprueba:
   - la URL y los parámetros de la petición;
   - cómo se transforman los resultados (`snippet` recortado y sin resultados sin `url`);
   - el error claro cuando SearXNG no responde;
   - que los cuatro roles reciben `web_search` (mira cómo `coordinator.test.ts` comprueba los `hubTools`).
2. Pasan `cd hub && bun test` y `bunx tsc --noEmit -p .`.
3. `docs/features/browser.md` gana la sección «Búsqueda web», que dice que SearXNG se levanta con Podman (`podman start searxng`) y cuál es la clave de configuración.
4. Resumen corto al final: archivos, tests y la línea real de `bun test`.
