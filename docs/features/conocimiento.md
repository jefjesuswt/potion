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
3. **Learnings to review.** No vive aquí: es su propia pantalla (`learnings_screen`, mapa `ajustes.md` estado 4, estados en `memoria-reflect.md`). Ni la lista ni el contador están en Knowledge: el contador vive solo en el índice de Ajustes (`learnings_badge`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Sección | Ajustes → Knowledge (`settings_nav_knowledge`, `settings_section_knowledge`) | En la web, las dos partes; en nativos congelados, las tres de antes (con la bandeja dentro). No existe la sección You ni el ítem Memory del menú |
| 2 | Memoria casi llena | Una persona con > 85 % | Barra en color de aviso |
| 3 | Editar memoria | Tocar la fila (`knowledge_persona_<id>`) | Área de texto con su `MEMORY.md` y «Save» (`knowledge_save_<id>`) |
| 4 | Sin learnings aquí | Buscar propuestas o contador en Knowledge | No hay ni lista ni `learnings_badge`: están en `learnings_screen` y en el índice de Ajustes |

La web única cumple este mapa; Compose y GPUI cumplen los estados 1–3 con la bandeja dentro de Ajustes → Knowledge (congelados por 0054, sin pantalla propia). Compose además necesita la página de Rutinas: ver `rutinas.md`.
