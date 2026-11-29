# Tarea: GPUI arranca el hub y Ajustes → Hub controla los servicios locales

Repo Potion. Antes de empezar, lee:
- `CLAUDE.md`. Las reglas: SRP, archivos de 300 líneas como máximo, buscar antes de escribir y reutilizar.
- `docs/features/servicios-locales.md`. Es el contrato; cúmplelo al pie de la letra.
- `docs/features/componentes.md`. Usa los componentes de `gpui/src/ui/kit/` (`pill` + `Tone`, `pill_button`, `list_row`, `card`, `section_label`, `empty_hint`). No dibujes a mano lo que ya existe. `kit_rule_test.rs` lo comprueba.

## Lo que ya existe (no lo dupliques)
- Hub: `hub.shutdown`, `search.status` y `search.control` (`hub/src/api/handlers.ts`, `hub/src/protocol/search.ts`).
- GPUI: tipos `SearchStatus`, `SearchServiceState`, `SearchControlAction` y `SearchControlPayload` (`gpui/src/protocol/search.rs`).
- GPUI: descubrimiento del hub local, `discover_local_hub` y `read_hub_port` (`gpui/src/launch.rs`).
- GPUI: reconexión automática del cliente (`gpui/src/client/`).
- GPUI: Ajustes → Hub, que hoy solo muestra `pairing_section` (`gpui/src/ui/settings_sections.rs` y `settings_pairing.rs`).

## Qué hacer (solo GPUI)
1. **Lanzador del hub**: un módulo nuevo y pequeño, por ejemplo `gpui/src/services/hub_launcher.rs`.
   - Lee `hubCommand` (string) de `<POTION_HOME o ~/.potion>/config.yaml`. Haz el parseo simple, como `read_hub_port`, y acepta comillas.
   - `is_hub_up(port)`: intenta una conexión TCP a 127.0.0.1:port con un timeout corto.
   - `spawn_hub(cmd, potion_home)`: lanza `sh -c <hubCommand>` como proceso **independiente**. Que no sea hijo de la app: grupo de procesos propio (`CommandExt::process_group(0)` en unix), stdin a null, y stdout/stderr añadidos a `<POTION_HOME>/logs/hub.log` (crea la carpeta). Pasa `POTION_HOME` en el entorno. La app no espera al proceso.
   - `wait_port_free(port, timeout)` para el reinicio.
   - Separa la lógica pura (parseo, construcción del comando) de los efectos para poder testearla.
2. **Al abrir la app**: si el destino es el hub local descubierto (no `--url`/`--token`), `is_hub_up` es falso y hay `hubCommand`, lanza el hub y muestra «Starting the hub…» (con `tr()`) mientras se conecta. Sin `hubCommand`, todo sigue como hoy.
3. **Ajustes → Hub**: una sección «Local services» **encima** del emparejamiento, en su propio archivo (por ejemplo `gpui/src/ui/settings_services.rs`), con dos filas:
   - **Hub**: pastilla Running/Stopped/Starting/Restarting… y el texto «vX · :puerto».
     - Si es local y hay `hubCommand`: «Restart» y «Stop» cuando corre, y «Start» cuando está parado.
     - Stop = petición `hub.shutdown`.
     - Restart = `hub.shutdown` + `wait_port_free` + `spawn_hub`. La reconexión la hace el cliente solo.
     - Hub remoto (url que no es 127.0.0.1/localhost): solo el estado (estado esperado 5).
   - **SearXNG**: pastilla según `search.status`, más la URL.
     - Botones Start/Stop/Restart que mandan `search.control`.
     - Si está `not_installed`: sin botones, y la nota «Run SearXNG with Podman as `searxng`».
     - Al abrir la sección y después de cada acción, vuelve a pedir `search.status`.
   - Las acciones van en el host de ajustes (`shell_settings_actions.rs` o un archivo nuevo `shell_services_actions.rs`), igual que las demás.
4. **Textos**: todos con `tr()`, y sus traducciones en `gpui/src/i18n/es/` (en el archivo de dominio que toque).
5. **Doc**: en `docs/features/servicios-locales.md`, añade una sección «Datos de prueba» con un ejemplo de `hubCommand`, como `hubCommand: "bun /ruta/a/potion/hub/src/main.ts"`. Añade también los test tags si los usas.

## Tests (obligatorios)
- **Lanzador**:
  - parseo de `hubCommand`: presente, con comillas, ausente y comentado;
  - `is_hub_up` contra un `TcpListener` real en un puerto libre, y en falso cuando el puerto está cerrado;
  - el comando que se construye.
- **Vista**: los 5 estados esperados del contrato, comprobando textos y botones como en `settings_modal_test.rs` / `knowledge_test.rs`. El soporte de test solo encuentra texto dentro de `Label` y `Button`.
- **Arranque**: la decisión de lanzar o no lanzar, como función pura testeada (hub local caído + comando → lanzar; con `--url`, o sin comando, o con el hub arriba → no lanzar).

## Verificación antes de terminar
- `bun scripts/invariants.ts && bun test scripts` en verde. No subas límites y no añadas excepciones.
- `cd gpui && cargo test && cargo build`, sin warnings nuevos.
- No toques el hub ni Compose.
- No lances la app ni toques `~/.potion` real. Para los tests usa directorios temporales.

Al terminar, resume:
- qué archivos creaste o cambiaste;
- qué reutilizaste;
- la salida real de las suites.
