# 0011 — Ajustes de sesión en vivo: modelo, esfuerzo y modo

- **Fecha**: 2026-11-22
- **Estado**: aceptado

## Contexto
El pie del compositor del prototipo (`Opus 5.5 · Medium ▾ · Auto ▾ · contexto`) pide cambiar modelo, esfuerzo y modo de permisos de una sesión, y hasta ahora salían siempre de `persona.yaml`.

## Decisión
- **Cada sesión guarda sus ajustes**:
  - al crearla se copian los de la persona, salvo los que se indiquen en `session.start`;
  - `session.configure` los cambia;
  - `SessionSummary` lleva siempre los valores efectivos (`model`, `effort` y `permissionMode`);
  - `effort: null` es "el del modelo".
- **En vivo**: el Agent SDK permite cambiarlos sin reiniciar con `setModel()`, `applyFlagSettings({ effortLevel })` (que con `null` vuelve al valor por defecto) y `setPermissionMode()`. `ClaudeRuntime` declara la capacidad `liveSettings`.
- **Si la sesión no está viva**, solo se guardan y se aplican al reanudarla (`LaunchSpecBuilder` los pasa en `RuntimeStartSpec.settings`).
- **opencode no puede cambiarlos en vivo**: con la sesión viva responde `invalid` y pide detenerla. Detenida, se guardan como en cualquier otra.
- **Modos**: la app ofrece los tres del prototipo y muestra los demás solo si la persona los trae.

  | En la app | Modo del SDK |
  |---|---|
  | Auto | `auto` (un clasificador aprueba lo seguro y pregunta lo dudoso) |
  | Plan | `plan` |
  | Manual | `default` |
- **Catálogo de modelos** (`models.list`): sale de `supportedModels()` del SDK, con los niveles de esfuerzo de cada modelo, en cuanto hay una sesión de Claude viva. Hasta entonces se usa una lista de reserva (opus, sonnet, haiku).
- **Sesiones antiguas**: la migración añade las columnas. Al arrancar, el hub rellena las vacías con los ajustes de su persona (`backfillSettings`).
- `PersonaSummary` lleva también `effort` y `permissionMode`, para que el chat nuevo muestre el pie antes de crear la sesión.
- El payload de `session.configure` se arma a mano en la app, para que `effort: null` viaje (el JSON del protocolo omite los nulos).

## Verificación
- Tests del hub (134):
  - ajustes al crear;
  - cambio en vivo (llegan al runtime y se guardan);
  - sesión detenida (se aplican al reanudar);
  - runtime sin `liveSettings`;
  - `models.list` antes y después de que el runtime informe;
  - relleno de sesiones antiguas.
- Test de la app: el payload lleva `"effort":null`.
- **De punta a punta con Claude real** (paso 5 de `app/scripts/e2e-desktop.sh`): desde el pie se pasa a Plan y a Sonnet con la sesión viva, y la sesión sigue respondiendo.
- **Coste observado**: el primer turno tras cambiar de modelo costó ~20 veces más ($0.21 frente a $0.01), porque se pierde la caché de prompt y se vuelve a leer la conversación entera. Cambiar de modelo a mitad de una sesión larga sale caro.
