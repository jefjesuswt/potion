# Tarea: puerto de control de GPUI y `potion-ctl`

Lee primero `docs/decisions/0044-palanca-de-control-gpui.md` (el porqué) y `CLAUDE.md`. Esto es la «palanca» para que un agente use la app de escritorio como un usuario, sin tocar el cursor del sistema.

## Qué construir
1. **Feature `control` en `gpui/Cargo.toml`**, que activa `gpui-kit/test-support`. Sin la feature no se compila nada de esto: ni el socket, ni el flag, ni el CLI. `release.ts` compila sin ella.
2. **Flag `--control <ruta-del-socket>`** (solo con la feature). La app abre un socket Unix en esa ruta, con permisos 600 y borrando uno viejo si existe, y atiende peticiones JSON, una por línea, cada una con su respuesta en una línea.
   - Las peticiones llegan a un hilo aparte y se ejecutan en el hilo de la app (canal + `cx.spawn` o equivalente) sobre la ventana principal.
   - La respuesta es `{"ok":true,...}` o `{"ok":false,"error":"<qué pasó y qué hacer>"}`.
3. **Comandos:**
   - `ping` → versión de Potion, tamaño de la ventana y número de elementos registrados.
   - `tree` (`visible_only` opcional) → los elementos registrados (`gpui_base::test_support`), cada uno con `id` (el último `ElementId` del path, como en los tests), `path`, `label`, `role`, `bounds` {x,y,w,h}, `visible`, `value`, `checked`, `selected`, `expanded`, `disabled` y `focused`.
   - `click {id, index?}` → mueve el ratón y pulsa en el centro del elemento, con `MouseMove` + `MouseDown` + `MouseUp` por `Window::dispatch_event`.
     - Si el id no existe: error con los ids visibles más parecidos.
     - Si es ambiguo: error con los paths, para elegir con `index`.
     - Si está deshabilitado o fuera de vista: error que lo dice.
   - `hover {id, index?}` → solo `MouseMove` (para tooltips).
   - `type {text}` → escribe en el campo con foco, como lo haría el teclado. Reutiliza lo que hace `gpui_kit::test::TestInput` o la entrada de la plataforma.
   - `key {keys}` → atajos como `escape`, `enter` o `ctrl-a`, con el formato de `Keystroke::parse`.
   - `scroll {id, dy}` → evento de scroll sobre el elemento.
   - `wait {id, state?: "present"|"visible"|"absent", timeout_ms}` → espera a que se cumpla, sondeando frame a frame.
   - `text {id}` → etiqueta y valor del elemento.
4. **`potion-ctl`**: binario en `gpui/src/bin/potion_ctl.rs` (solo con la feature).
   - Se usa así: `potion-ctl [--socket <ruta>] <comando> [args]`, con `POTION_CONTROL` como ruta por defecto. Por ejemplo `potion-ctl tree --visible`, `potion-ctl click sidebar_plus`, `potion-ctl type "hola"`, `potion-ctl key escape`, `potion-ctl wait board_title --timeout 5000`.
   - Salida JSON con `--json` y una legible por defecto. `--help` completo, con ejemplos.
   - Código de salida distinto de 0 si la app responde `ok:false` o no hay socket. En ese caso, el error dice cómo arrancar la app con `--control`.
5. **Tests**, que deben fallar sin la implementación:
   - Lógica pura (parseo de comandos, resolver id/index, centro de unos bounds, formato de errores) con tests unitarios.
   - Un test de integración con la feature (`cargo test --features control`) que monte una vista pequeña con `TestAppContext`, haga `tree` y `click` por el manejador de comandos (sin socket) y compruebe que el clic llegó. Otro que haga lo mismo por un socket real en una ruta temporal.

## Reglas
- Archivos de 300 líneas como máximo. Separa el servidor (socket), el manejador de comandos (lógica sobre la ventana) y el CLI.
- No uses `ydotool`, `wtype`, ni nada que toque el cursor o el teclado del sistema.
- No lances la app con ventana ni toques `~/.potion`, el emulador o `hub/`. No toques `app/androidApp/build.gradle.kts`, `potion-siguiente.md` ni `VERSION`.
- Respeta `kit_rule_test` (un solo tamaño de texto, sin negritas): el puerto no dibuja nada.
- Añade una línea en `CHANGELOG.md`, bajo `## [Unreleased]` → `### Added`.

## Verificación antes de terminar (salida real en tu resumen)
- `bun scripts/invariants.ts && bun test scripts`
- `cd gpui && cargo test && cargo test --features control && cargo build && cargo build --features control` (sin warnings nuevos)
- `cargo build --release` (sin la feature) no incluye `potion-ctl` ni el flag: compruébalo, por ejemplo con `strings` o `--help`.

Al terminar, haz commit en la rama actual (sin push) y resume qué hiciste, qué reutilizaste de gpui-kit y la salida real de las suites. Si algo de gpui-kit no permite lo que pide esta tarea (por ejemplo, que `test_support` no registre fuera de tests), dilo con el detalle exacto y lo que hiciste en su lugar.
