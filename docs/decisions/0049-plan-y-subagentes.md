# 0049 · Plan y subagentes: progreso del trabajo y panel de subagentes

**Estado:** aceptada · 2026-12-05

## Contexto

Cuando un agente de Potion delega en subagentes (la herramienta `Agent` del SDK), el usuario no ve casi nada: ni cuántos hay, ni qué hace cada uno, ni cuánto le falta. El mod de Claude Code [savvy-progress](https://github.com/JohnnyVizz/claude-kit/tree/main/plugins/savvy-progress) (MIT) resuelve eso con dos piezas:
- una barra de progreso encima del prompt (título, fase y tareas hechas de las planeadas);
- un panel con los subagentes (modelo, pasos, contexto, coste y tiempo).

Lo traemos a Potion como función propia, en los dos clientes. Es también el primer caso real para una futura capa de mods (#113 trata la otra pregunta abierta: un solo cliente web).

## Decisión

- **El hub sigue a los subagentes** de cada sesión de Claude con los mensajes del Agent SDK:
  - `task_started` con `task_type: "local_agent"` (tipo, descripción, profundidad);
  - `task_progress` (tokens, herramientas usadas, duración, última herramienta);
  - `task_updated` y `task_notification` (final y resumen);
  - los mensajes del subagente (`parent_tool_use_id`): su modelo y el contexto de su última petición.

  Vive en memoria, por sesión, como los conectores de la pestaña Agent.
- **Dos herramientas del hub para todos los roles**, como `clarify`:
  - `progress`: el agente principal informa del plan (título, fase, tareas planeadas, hechas, terminado). Si la llama un subagente, se ignora: un subagente no puede cambiar el plan.
  - `step`: un subagente informa de sus pasos (`done`, `total`, `note`). El hub sabe qué subagente llama porque los mensajes de ese subagente llevan el `tool_use_id` de la llamada y el `parent_tool_use_id` de su `Agent`.
- **Protocolo:** petición y aviso `session.crew` con `{ sessionId, plan, agents }` (la lista entera cada vez).
- **Clientes:** una barra encima del compositor y, al pulsarla, el detalle (en el escritorio, secciones de la pestaña Agent; en Android, una hoja). Cada subagente lleva una mascota de Potion en vez de los cangrejos del original.

## Fuera de esta versión

- **Coste por subagente:** el hub no tiene tabla de precios. Se muestran tokens y contexto.
- **Persistencia:** tras reiniciar el hub se pierde el plan y la lista; los subagentes no sobreviven al proceso de todos modos.
- **opencode y agy:** no informan de subagentes. La barra solo sale si su agente usa `progress`.
