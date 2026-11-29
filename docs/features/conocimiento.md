# Conocimiento (Ajustes → Knowledge)

## Propósito
Lo que saben los agentes se configura en un solo sitio: en Ajustes, la sección **Knowledge** (en español, «Conocimiento»). Allí están:
- `USER.md`: quién eres, compartido por todo el equipo;
- el `MEMORY.md` de cada persona;
- las propuestas de memoria que trae «Reflect».

Rutinas sigue siendo una página del menú de navegación, como el Tablero. Memoria deja de serlo.

## Estructura
1. **About you (USER.md).** Es lo que hoy está en Ajustes → You, que desaparece como sección aparte.
   - Un área de texto con el contador «x/1375» (`USER_MAX`) y el botón «Save».
2. **Memory per persona.** Una fila por persona: mascota, nombre y una barra de uso «x/2200» (`MEMORY_MAX`).
   - La barra se pone en el color de aviso al pasar el 85 %.
   - Al tocar la fila se despliega su `MEMORY.md` editable, con «Save» (guarda con `persona.save`, cambiando solo `memory`).
3. **Learnings to review.** Son las propuestas de memoria que hoy están en la página Memoria: línea propuesta, motivo, persona, aviso «Replaces N lines» cuando la propuesta compacta líneas existentes, «Approve» y «Reject», y el botón «Look for learnings».
   - Si aprobar falla porque la memoria está llena, el aviso dice «MEMORY.md of <persona> is full: trim it above first». Esa persona queda desplegada en la sección 2 para que la recortes ahí mismo.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Sección | Ajustes → Knowledge (`settings_nav_Knowledge`) | Las tres partes; no existe la sección You ni el ítem Memory del menú |
| 2 | Memoria casi llena | Una persona con > 85 % | Barra en color de aviso |
| 3 | Editar memoria | Tocar la fila (`knowledge_persona_<id>`) | Área de texto con su `MEMORY.md` y «Save» (`knowledge_save_<id>`) |
| 4 | Sin propuestas | No hay propuestas pendientes | «No learnings to review» (`empty_hint`) |
| 5 | Llena al aprobar | Aprobar con la memoria llena | Aviso de memoria llena y la persona desplegada |

Los dos clientes, Compose y GPUI, cumplen este mapa. Compose además necesita la página de Rutinas: ver `rutinas.md`.
