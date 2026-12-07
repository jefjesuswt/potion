# Potion — reglas para agentes

Lee [docs/SPEC.md](docs/SPEC.md) antes de programar. Las decisiones tomadas están en `docs/decisions/`.

## Diseño de código (obligatorio)

1. **Busca antes de escribir.** Antes de crear una función, clase, componente o tipo, busca en el repo si ya existe algo que haga lo mismo o casi lo mismo.
   - Si ya existe dentro de otro servicio o módulo, **sácalo de ahí** a un helper, interfaz o módulo compartido, y haz que los dos lo usen. No lo copies.
   - En la descripción del PR, di qué buscaste y qué reutilizaste.
2. **Responsabilidad única (SRP).** Cada clase, módulo o composable hace una sola cosa. Si para describirlo necesitas "y", divídelo.
3. **Nada de god classes ni god objects.** Ningún "Manager", "Service" o "Utils" que lo sepa y lo haga todo. Señales de alarma: un archivo de más de ~300 líneas, una clase con más de ~7 dependencias, o un objeto de estado que todo el mundo lee y escribe.
4. **Componentiza lo reutilizable.** Si algo puede servir en otro sitio (un componente de UI, un parser, un cliente, una validación), hazlo componente desde el principio, con una interfaz clara.
5. **Patrones de diseño cuando resuelven algo, no por decoración.** Por ejemplo:
   - adaptadores para cada runtime de agente (Claude, opencode);
   - repositorios para el acceso a datos;
   - inyección de dependencias por constructor;
   - máquinas de estado para sesiones y tarjetas;
   - observer/eventos para el streaming.
6. **Depende de interfaces, no de implementaciones**, en los bordes: runtime de agente, almacenamiento, transporte, push.
7. **Simple antes que listo.** El cambio más pequeño que resuelve la tarea por completo. Nada de abstracciones especulativas: se extrae cuando hay un segundo uso real (regla 1).

## Verificación

- Nada se da por terminado sin evidencia: un test que falla y luego pasa, una captura o un log.
- Cuando un error se repite, súbelo de capa (arquitectura > tipos/lint > test > doc). Ver SPEC §13.
- Los worktrees nuevos enlazan `hub/node_modules` del repo (sin copiar ~800 MB) y el enlace va excluido de git; si un gate echa en falta dependencias, lo dice en una línea con el `bun install` exacto. Ojo: un `bun install` en el worktree escribe en el `node_modules` del repo y afecta a todos los worktrees: añade dependencias en el repo principal.

## Paridad Android / GPUI (escritorio)

- El cliente de escritorio migrará de Compose a **GPUI** (`potion-siguiente.md`). No inviertas en pantallas nuevas exclusivas de Compose Desktop.
- Cada pantalla o estado nuevo entra primero en `docs/features/<feature>.md` (sin acoplarse a la plataforma: propósito, datos de prueba, estados esperados, test tags y textos) y luego lo cumplen Android y GPUI.

## Recursos de la máquina

- Sigue `~/.claude/rules/ram.md`: `./gradlew --stop` al terminar (si no hay otro build en marcha), nada de `--no-daemon`, y el emulador `emulator-5556` solo por turnos con `kvm-turn`.
