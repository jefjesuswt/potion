# 0018 — OpenCode como provider en la app

Fecha: 2026-11-23. Estado: aceptada.

## Contexto

El hub ya sabía ejecutar personas con `runtime: opencode` (0009), y esas sesiones no ocupan hueco del límite de Claude. Pero la app no lo sabía:
- ofrecía los modelos, el esfuerzo, los modos y el anillo de cuota de Claude en cualquier chat;
- en Ajustes, OpenCode salía siempre como "Available", sin estado real.

Al probarlo de verdad en Windows aparecieron tres fallos del runtime.

## Decisión

### Modelos por runtime
- `ModelOption.runtime` (sin él, `claude`). `PersonaSummary.runtime`.
- `AgentRuntime.listModels?()`. El de opencode lee `opencode models --verbose`:
  - el nombre de cada modelo ("DeepSeek V4.1 Flash Free");
  - sus esfuerzos: las `variants` que coinciden con los niveles de Potion. Cada modelo trae los suyos (unos `low/high/max`, otros `none/high`, otros solo `max`), así que `EffortLevel` suma `none` ("Off") y `minimal`. En Claude esos dos son el esfuerzo por defecto del modelo. La variante `thinking` (solo MiniMax) no se ofrece.
- El hub los pide al arrancar. `models.list` espera esa carga, porque si no, la app que se conecta justo después solo recibe los de Claude.

### Pie del compositor de una persona de opencode: lo mismo que Claude, con lo suyo
- **Modelos**: solo los de opencode, agrupados por proveedor (OpenCode Zen, OpenCode Go). El esfuerzo va arriba para no tener que bajar al final de la lista.
- **Esfuerzo**: se manda como `--variant`.
- **Modo**: elige el agente de opencode.
  - **Build** (Default): el agente de la persona, por defecto `build`.
  - **Plan**: el agente `plan`, de solo lectura.
  - **Auto**: `build` con `--auto`, que aprueba lo que opencode preguntaría y no está denegado.

  Lo traduce `settingsArgs`.
- **Anillo de uso**: opencode no publica los límites de su plan, así que no hay porcentaje.
  - Al pulsarlo, `runtime.usage` lee de la base de opencode (`opencode db`) los tokens y el coste de las últimas 5 h y 7 días. Eso cuenta todo su uso en el equipo, no solo el de Potion.
  - El arco del anillo muestra el contexto de la sesión.
- **En vivo**: cada turno de opencode es un proceso nuevo, así que `configure` cambia modelo, esfuerzo y modo desde el turno siguiente (`liveSettings: true`).

### Menús
- Los menús del pie tienen un alto máximo y se desplazan. Cada vez que se abren empiezan arriba.
- Las etiquetas van en una línea, cortadas con "…".
- Son un `Popup` propio (`AnchoredMenuPosition`), no el `DropdownMenu` de Material: ese deja 48 dp libres hasta el borde de la ventana y, en el móvil, el pie está más cerca, así que el menú se iba casi encima del campo de texto. Ahora va pegado a su etiqueta: debajo si cabe, si no encima (`MenuPositionTest`, `movil-4-menu-anclado`).

### Ajustes
- Providers dice si el hub encontró opencode y cuántos modelos tiene.
- Personas muestra el runtime.
- Models lista solo los de Claude.
- La barra lateral muestra el nombre corto del modelo de cada persona.

## Fallos encontrados con opencode real (1.18 en Windows)

- `--archived` no existe en 1.18: todos los turnos fallaban. Se quita el flag.
- El mensaje iba como argumento. En Windows, unas comillas dentro rompían la línea de órdenes (`opencode.exe` es un intermediario de bun) y el modelo recibía el texto mutilado. Ahora **va por stdin**.
- Un error del proveedor (p. ej. 401 "Invalid credential") llega como línea `{"type":"error"}` y el proceso sale con 0. El turno acababa en `success` y vacío. Ahora es `runtime_error` con el motivo y el turno se cierra con `error`.

## De paso

- Hover en filas redondeadas (persona y sesión de la barra lateral, resultados de herramientas, tarjetas del tablero, selector de entorno): el resaltado de `clickable` no seguía la forma del fondo y pintaba un rectángulo encima. Ahora se recorta (`clip`) antes del fondo y del click.
- Bienvenida de un chat nuevo: el chip con menú (escritorio) y hoja (móvil) para elegir carpeta se cambia por dos tarjetas a la vista, como en Claude Code: carpetas recientes y "No environment" (la elegida, marcada), y debajo "Browse folders…" y "Clone from GitHub…". Las filas son `MenuOption` (con icono opcional), con el hover redondeado dentro de la tarjeta. Con un hub en Windows la carpeta se mostraba con la ruta entera y la carpeta de chats no se filtraba: ahora se entiende `\` (`UiLogicTest`, `EnvironmentPickerTest`, `docs/evidence/entorno/e1-entorno.png`).

## Verificación

- **`hub/test/phase4.test.ts`**:
  - `configure` con modelo, esfuerzo y modo;
  - `settingsArgs`;
  - `listModels` con la salida real de `--verbose` (fixture);
  - la espera del catálogo;
  - `usage` con su TSV;
  - la línea de error real.
- **`ComposerTest.pieDeOpencode`**: proveedores, esfuerzo, modo Build/Plan y uso con tokens y coste. Capturas `c7`–`c9` en `docs/evidence/opencode/`.
- **En el Pixel** (`movil-1..3`), contra el hub de demo con la persona Nova:
  - el pie con nombre real, esfuerzo, Build y anillo;
  - el menú por proveedor con scroll;
  - el uso real de opencode (274k tokens en 5 h).
- **Smoke real** (`smoke-hub-real.log`):
  - el primer turno responde;
  - el cambio de modelo se aplica;
  - el 401 de OpenCode Go se ve como error.

## Pendiente

- La credencial de OpenCode Go de esta máquina da 401: hay que renovarla con `opencode auth login`. Los modelos `opencode/*-free` funcionan sin ella.
- El menú de modelos no baja solo hasta el elegido al abrirse.
- Crear personas de opencode desde la app (hoy, en `persona.yaml`).
