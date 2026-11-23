# 0009 — Fase 4: runtime opencode, evals a ciegas y skills de verificación

- **Fecha**: 2026-11-22
- **Estado**: aceptado (parcial respecto al criterio de la fase, ver abajo)

## Criterio de la fase (SPEC §19)

> Una tarjeta real de la app pasa con video y capturas; el revisor puntúa dos variantes de un `soul.md` a ciegas.

- ✅ **Eval a ciegas con el revisor real** (`hub/scripts/eval-souls.ts`):
  - Kai (haiku) hizo la misma tarea con dos souls, cada vez en una carpeta limpia y sin memoria.
  - Rex (opencode, `deepseek-v4.1-flash`, agente `plan`) juzgó sin ver los souls ni las etiquetas: 9/10 a la variante breve y 4/10 a la extensa, con razones concretas.
- ⏳ **Tarjeta real de la app con video y capturas**: depende de que exista la app (fase 1c). La skill `control-android` ya está lista (probada con un `adb` falso). Ver "Entorno".

## Diseño

### Runtimes
- `AgentRuntime.capabilities`:
  - `steer`: si un mensaje puede entrar en el turno en curso;
  - `hubTools`: si puede usar las herramientas del hub;
  - `countsTowardLimit`: si ocupa hueco del límite de Claude.

  El hub degrada lo que falte. Sin `hubTools`, la sesión no recibe herramientas del hub ni se le mencionan en el prompt. Sin `countsTowardLimit`, la persona no compite por hueco (solo se mira la RAM, SPEC §6.1).
- `RuntimeRegistry`: cada persona elige el suyo con `runtime:` en `persona.yaml` (por defecto, `claude`). Un runtime desconocido da `invalid_persona`. `HubOptions.extraRuntimes` y `main.ts` registran opencode si está en el PATH.
- **`OpencodeRuntime`** sobre `opencode run --format json` (opencode 2.x):
  - un proceso por mensaje, y la conversación sigue con `-s <sessionID>`;
  - las instrucciones de la persona van al inicio del primer mensaje, porque no hay system prompt por CLI;
  - **sin steer**: un mensaje durante un turno se encola;
  - **interrupt** mata el proceso del turno (`interrupted`);
  - si el proceso sale con un código distinto de 0 sin `stop`, se registra un `runtime_error` con el final de stderr y el turno se cierra como `error`;
  - los permisos los decide opencode según el agente (`plan` = solo lectura).
- `OpencodeEventMapper` traduce `tool_use` (con su resultado), `text` y `step_finish` (`stop` = fin de turno, con los tokens de todos los pasos sumados). Se prueba con la **salida real** de opencode 2.3, guardada como fixture.

### Evals a ciegas (`EvalRunner`)
- Las dos variantes usan la configuración de una persona base y solo cambian el soul. **Sin memoria**: el `MEMORY.md` de la base no se ve.
- Cada candidata trabaja en una **carpeta temporal limpia**, con solo los archivos de la tarea, y recibe la tarea tal cual. Nunca ve "eval", "candidata" ni "variante": así se evita el efecto observador.
- El juez ve las dos respuestas como "A" y "B" **en orden aleatorio**, con la rúbrica. Nunca ve los souls ni sus etiquetas, y responde con un JSON (se extrae contando llaves).
- El resultado se guarda en `~/.potion/evals/<id>.json`, con el mapeo ciego para poder auditarlo.
- `runOnce`: pieza reutilizable que ejecuta un único turno fuera de las sesiones del hub, con todos los permisos denegados.

### Verificación
- `skills/control-android`: `SKILL.md` + `scripts/android.sh`. Comandos:
  - turno del emulador: `take` / `release` (con `kvm-turn` si existe);
  - captura y evidencia: `screenshot`, `record-start` / `record-stop`, `ui-dump`, `logcat`, `meminfo`, `gfxinfo`;
  - interacción: `tap` / `text` / `key`, `launch`.

  Cada uno guarda su evidencia en `EVIDENCE_DIR` e imprime la ruta, lista para `evidence_attach`. Siempre usa `-s <dispositivo>`.
- `skills/verify-feature`: el procedimiento para pasar del feature map a la evidencia y al veredicto, con `decisions.tsv`.
- `docs/features/_template.md`: plantilla de feature map (archivos, datos de prueba, estados esperados con test tags).

## Verificación

- `bun test`: 118 tests. Los nuevos cubren el mapper con la salida real, el adaptador con un `spawn` falso, el registro de runtimes en el hub, el eval a ciegas en los dos órdenes, `parseJudgement` y `android.sh` con un `adb` falso.
- Test de mutación, los 6 detectados:
  - opencode no ocupa hueco;
  - un runtime sin herramientas del hub no las recibe;
  - sin steer, se encola;
  - interrupt deja el turno como `interrupted`;
  - el orden del juez se baraja;
  - la candidata corre sin memoria.

  Los dos últimos **no se detectaban** al principio: los tests solo miraban que la nota volviera a la variante correcta. Se añadieron las comprobaciones.
- Un bug real encontrado por los tests: una persona de opencode quedaba en cola porque la admisión se decidía antes de mirar su runtime.

## Entorno (encontrado al hacer esta fase)

- `~/.local/bin/opencode` es un script que lanza el CLI de la **app de escritorio** de OpenCode (2.3.0). Ese CLI depende de un servicio en segundo plano (`serve --service`) que tarda en arrancar: mientras tanto falla con "Location plugins did not finish activating". Tras unos segundos funciona.
- **`kvm-turn` no está instalado**, aunque `~/.claude/rules/ram.md` lo exige para el emulador compartido. `android.sh take` avisa y sigue. Habría que instalarlo o ajustar la regla.
- `adb` solo ve un **teléfono físico** por Wi‑Fi, no `emulator-5556`. La skill nunca lo usa sin `ANDROID_SERIAL` explícito, y su SKILL.md pide preguntar antes de usar un teléfono físico.

## Pendiente

- ~~La tarjeta real de la app con video y capturas~~: hecho en 0019.
- ~~El revisor en opencode **sin herramientas del hub**~~ (resuelto en 0019: el hub saca el veredicto de su respuesta): hoy puede juzgar evals, pero no dar `verdict_submit` sobre una tarjeta. Opciones: exponer el MCP "potion" por HTTP para opencode, o que el hub extraiga el veredicto de su respuesta, como hace el eval.
- Las skills hay que instalarlas donde trabajen los agentes, por ejemplo con un enlace en `~/.claude/skills/`. No se hace automáticamente.
