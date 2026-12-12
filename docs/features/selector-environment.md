# Feature: Selector de environment

> Lo usan los verificadores (skill `verify-feature`). Cumplen este contrato Android (Compose) y el escritorio (GPUI).

## Propósito
Con varios proyectos a la vez (Potion, gInm.Net…), las conversaciones y el tablero se mezclan. Un selector en la pantalla principal deja ver solo lo de un proyecto (su *environment*) o todo junto.

## Archivos
- Hub: `hub/src/workspace/environment.ts` (`environmentOf`), columna `sessions.environment`, `Card.environment`. Test: `hub/test/environment.test.ts`.
- Protocolo: `SessionSummary.environment` (string | null), `Card.environment` (string, opcional). Fixtures: `protocol/examples/sessions.json`, `board.json`.
- Android: selector en la portada (`MobileHome.kt`) y en el tablero (`BoardScreen.kt`); estado compartido `EnvironmentFilterStore` (shared).
- GPUI: lógica en `state/environments.rs`, elección guardada en `state/environment_pref.rs`, componente `ui/env_selector.rs` en el sidebar y en la cabecera del tablero.
- Web: `web/src/sessions/EnvSelector.tsx` sobre el `Select` del kit (`web/src/kit/Menu.tsx`): botón de texto con flecha y menú propio, sin `<select>` nativo (`portada-y-shell.md` estado 5).
- Android: lógica en `ui/environment/EnvironmentOptions.kt`, componente `EnvironmentSelector.kt`, elección en `shared/EnvironmentFilter.kt`.

## Modelo
- **Environment de una sesión** = `environment` del hub. `null` = chat sin carpeta («No environment»). Si falta (hub antiguo), su `projectDir`.
- **Environment de una tarjeta** = `environment` o, si falta, su `projectDir`.
- El hub lo calcula al crear la sesión o la tarjeta: si la carpeta es un worktree enlazado de git (los de los workers en `~/.potion/worktrees`, los de la arena), es el repo principal. Así el trabajo de un worker sale en el proyecto de su coordinador.
- **Opciones del selector:** «All environments», luego un environment por cada uno que tenga sesiones o tarjetas, del más reciente al más antiguo (por `updatedAt`), y «No environment» si hay algún chat sin carpeta. Cada opción muestra el nombre de la carpeta (`basename`); si dos se llaman igual, se añade la carpeta de arriba («coding/potion»).
- **Qué filtra:** la lista de sesiones (portada del móvil y sidebar del escritorio, con sus grupos por persona) y el tablero. Una sola elección para las dos: cambiarla en una cambia la otra.
- **Se recuerda** en el dispositivo (no en el hub): al volver a abrir la app sigue el último elegido. Si el elegido ya no tiene sesiones ni tarjetas, sigue en el selector hasta que elijas otro.
- **Nueva sesión:** con un environment elegido, «+» → nueva sesión propone esa carpeta. Con «All environments» o «No environment», como siempre.
- Los avisos que cuentan cosas pendientes (permisos, tarjetas por confirmar) **no** se filtran: algo que te espera en otro proyecto se tiene que ver.

## Datos de prueba
- `protocol/examples/sessions.json`: 4 sesiones de `/home/user/coding/potion` (una en el worktree `/home/user/.potion/worktrees/potion-kai1`, con `environment` potion) y 1 de `/home/user/coding/kitto` («Kai · bug del carrito»).
- `protocol/examples/board.json`: 7 tarjetas de potion. Para el estado 3, una tarjeta más en kitto («Carrito: total con descuento»).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Todos | Primera vez | Selector `env_selector` con «All environments»; las 5 sesiones |
| 2 | Menú | Tocar `env_selector` | Opciones `env_option_all` «All environments», `env_option` «potion» y «kitto» (en ese orden si potion es más reciente); en GPUI cada una es `("env_option", i)` porque gpui_kit no busca ids repetidos; `env_option_none` «No environment» solo si hay chats sin carpeta |
| 3 | Uno elegido | Elegir «potion» | Selector «potion»; las 4 sesiones de potion (incluida la del worktree) y no «Kai · bug del carrito»; en el tablero, las 7 de potion y no la de kitto |
| 4 | Otro | Elegir «kitto» | Solo «Kai · bug del carrito»; tablero solo con la de kitto |
| 5 | Vacío | Un environment elegido sin sesiones | `env_empty`: «No sessions in potion» |
| 6 | Recordado | Elegir «kitto», cerrar y abrir la app | Selector «kitto» y la lista filtrada |
| 7 | Nueva sesión | Con «potion» elegido, «+» → nueva sesión | La carpeta propuesta es `/home/user/coding/potion` |
| 8 | Hub antiguo | Sesiones sin `environment` | Se agrupan por `projectDir` |

## Textos
| en | es |
|---|---|
| All environments | Todos los entornos |
| No environment | Sin entorno |
| No sessions in {name} | No hay sesiones en {name} |

## Fuera de alcance
- Filtrar rutinas, artefactos, debates y evals (siguiente paso si hace falta).
- Gestionar environments (renombrar, ocultar): son las carpetas tal cual.
- Que dos máquinas distintas con la misma ruta sean environments distintos (se juntan).
