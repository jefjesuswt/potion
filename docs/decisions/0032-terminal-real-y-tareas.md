# 0032 — Terminal real y tareas en segundo plano

## Contexto

El panel "Terminal" solo enseñaba los Bash del agente. Desde el móvil no había forma de usar la máquina del hub (`sudo pacman -Syu`, `htop`, `vim`), y los comandos que un agente deja corriendo en segundo plano (`run_in_background`) no se veían en ningún sitio.

## Decisión

### Hub

- **PTY nativo de Bun**: `Bun.spawn({ terminal })` (openpty en Linux/macOS, ConPTY en Windows; probado en Bun 1.3.14). Sin dependencia nueva: `node-pty`/`bun-pty` no hacen falta.
- **Shell del usuario**: `$SHELL -l` en Linux/macOS; `pwsh -NoLogo` en Windows (o `powershell.exe` si no hay pwsh). Arranca en el home, con `TERM=xterm-256color` y `COLORTERM=truecolor`.
- **`TerminalService`**: guarda las shells abiertas (máximo 8) con los últimos 64 KB de salida. Una shell sobrevive a una reconexión de la app: `terminal.open { terminalId }` se reengancha y devuelve ese backlog. Al cerrar el hub, se cierran todas.
- **Protocolo 0.21.0**:
  - Cliente → hub: `terminal.open { cols, rows, terminalId? }` → `{ terminalId, shell, backlog }`, `terminal.input { terminalId, data }`, `terminal.resize`, `terminal.close`, `tasks.list`, `task.output { sessionId, taskId }`.
  - Hub → cliente: `terminal.output { terminalId, data }`, `terminal.exit { terminalId, exitCode }` y `task.changed`.
- **Tareas en segundo plano**: `TaskEventMapper` lee del SDK los `task_started` / `task_updated` / `task_notification` de tipo `local_bash` que quedan en segundo plano (también los que se mandan al fondo después). `BackgroundTasks` las guarda en memoria (máximo 100) y las emite. La salida se lee con `getTaskOutput` del SDK: devuelve los últimos 8 KB, y la app la pide cada segundo mientras la tarea corre. El SDK 0.3.330 implementa ese método pero no lo declara en `Query`, de ahí el cast. Llega al hub por `RuntimeCallbacks.onTask`, así que `session-service.ts` no crece. Cuando el proceso de una sesión muere, sus tareas pasan a `stopped`.

### Seguridad ⚠️

**La terminal es una shell completa con los permisos del usuario que corre el hub.** Quien la abre puede hacer lo mismo que ese usuario, `sudo` incluido.

- Solo la usa un cliente autenticado: los mensajes `terminal.*` pasan por el Router, y el Router solo atiende después de un `hello` con el token (256 bits, emparejado por QR o PIN).
- Los agentes no pueden abrirla. Sus herramientas de hub también pasan por el Router, pero con un actor `session`, y los handlers `terminal.*` exigen actor humano (`forbidden` en otro caso).
- La salida va por el bus, así que solo la reciben las conexiones autenticadas, que son todas tuyas.
- El hub sigue escuchando solo en localhost y Tailscale (SPEC §15). Si el token se filtra, el riesgo deja de ser "alguien ve mis sesiones" y pasa a ser "alguien tiene una shell". Para revocarlo, hay que regenerar el token.
- Las peticiones de portapapeles OSC 52 de la shell se rechazan.

### App

- **Emulador**: `io.github.johnan:terminal-core` y `terminal-ui` 1.1.0 (Apache-2.0, KMP, en Maven Central). Cubre 16/256/truecolor, cursor, pantalla alternativa, regiones de scroll, modo de cursor de aplicación y lienzo Compose con IME. Se buscó antes de escribir nada:
  - composetty usa libghostty por JNI;
  - BossTerm y JediTerm son solo de escritorio;
  - vt100-kotlin es un port a medias.
- **Java 21 en toda la app**: la lib está compilada para Java 21 (class 65) en todas sus versiones. Con eso se decidió, a petición del usuario, pasar todos los módulos de `app/` a Java 21, también Android:
  - `jvmToolchain(21)`;
  - `compileOptions` en `VERSION_21`;
  - `jvmTarget` en `JVM_21`.

  El plugin `foojay-resolver-convention` (en `settings.gradle.kts`) descarga el JDK 21 en `~/.gradle/jdks` si falta, sin instalar nada en el sistema. Gradle en sí puede seguir corriendo con el JDK 17 de la máquina.
- **Nerd Font**: JetBrains Mono Nerd Font Mono v3.4.0 (`composeResources/font/nerd_mono.ttf`, OFL-1.1), solo en la terminal. El resto de la app sigue con `jetbrains_mono.ttf`.
- **`ShellSession`**:
  - pasa la salida del hub al emulador;
  - devuelve al hub lo que se teclea y las respuestas del emulador (posición del cursor, DA);
  - se suscribe a la salida antes de `terminal.open` para no perder nada.
- **Barra de teclas del móvil**: Esc, Tab, Ctrl (se queda pulsado para la siguiente tecla), flechas, `|`, `~` y un botón para el teclado. Las flechas respetan el modo de cursor de aplicación (vim, htop).
- **Panel "Terminal"**: ahora es la shell, con la salida del gate encima si se abrió una. Los últimos Bash del agente siguen en "Agent screen".
- **Sidebar**: sección "Background tasks" encima de las personas, con las que corren y las 3 últimas terminadas. Tocar una abre su salida (`ReadOnlyTerminal`, con colores).

## Consecuencias

- La app (escritorio y Android) se compila con JDK 21. Gradle lo descarga solo la primera vez. La de escritorio, empaquetada, corre sobre JDK 21.
- Si el hub se reinicia, se pierden las shells y la lista de tareas, igual que los procesos que las corrían.
- Pendiente: varias pestañas de terminal en la app, y matar una tarea desde la lista (`stopTask` del SDK).
