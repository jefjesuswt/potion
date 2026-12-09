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
3. **Learnings to review.** No vive aquí: es su propia pantalla (`learnings_screen`, mapa `ajustes.md` estado 4). Desde Knowledge hay una fila que la abre, con el contador de pendientes (`learnings_badge`, «{n} por revisar») y sin listar propuestas: la página de Ajustes no crece con los learnings.
   - Si aprobar falla porque la memoria está llena, el aviso dice «MEMORY.md of <persona> is full: trim it above first». Esa persona queda desplegada en la sección 2 para que la recortes ahí mismo.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Sección | Ajustes → Knowledge (`settings_nav_Knowledge`) | Las tres partes (la tercera es la fila con el contador, sin lista); no existe la sección You ni el ítem Memory del menú |
| 2 | Memoria casi llena | Una persona con > 85 % | Barra en color de aviso |
| 3 | Editar memoria | Tocar la fila (`knowledge_persona_<id>`) | Área de texto con su `MEMORY.md` y «Save» (`knowledge_save_<id>`) |
| 4 | Sin propuestas | No hay propuestas pendientes | La fila de learnings no lleva contador; en `learnings_screen`, «No learnings to review» (`empty_hint`) |
| 5 | Llena al aprobar | Aprobar con la memoria llena | Aviso de memoria llena y la persona desplegada |

Los dos clientes, Compose y GPUI, cumplen este mapa. Compose además necesita la página de Rutinas: ver `rutinas.md`.
