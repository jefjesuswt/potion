# Feature: Ajustes

> Lo usan los verificadores (skill `verify-feature`). Cumple este contrato la web única (0054).

## Propósito
Que los Ajustes sean un índice corto de secciones y cada sección viva en su propia subpágina, para que la página raíz no crezca con el contenido (learnings, memorias, rutinas).

## Archivos
- Web: `web/src/settings/*.tsx` (índice + una subpágina por sección).
- Nativos congelados (0054): sin pantallas nuevas en `app/ui` ni `gpui/`.

## Datos de prueba
- Hub de demo con 3 propuestas de memoria pendientes (`pending`) para una persona y `reflect: true`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Índice | Abrir Ajustes | `settings_index` con una fila por sección (`settings_nav_<seccion>`: Knowledge, Persona, Notificaciones, Hub, Versión…); cada fila abre su subpágina y volver deja en el índice |
| 2 | Subpágina | Tocar una fila | Solo el contenido de esa sección (`settings_section_<seccion>`); el índice no se ve |
| 3 | Contador de learnings | Índice con propuestas pendientes | La fila de memoria/learnnings lleva `learnings_badge` con el conteo («3 por revisar») sin listar propuestas |
| 4 | Pantalla propia | Tocar la fila de learnings | Pantalla `learnings_screen` fuera de Ajustes: lista `memory_proposals_list` paginada/plegada por persona, filas `memory_proposal_<id>` con aprobar/rechazar (detalle en `memoria-reflect.md`); la página de Ajustes no crece |
| 5 | Sin pendientes | Sin propuestas `pending` | `memory_proposals_empty` con «No learnings to review»; el contador no sale en el índice |

## Textos
| en | es |
|---|---|
| Settings | Ajustes |
| {n} to review | {n} por revisar |
| No learnings to review | No learnings to review |

## Fuera de alcance
- El contenido de cada sección (lo cubren sus mapas: `conocimiento.md`, `memoria-reflect.md`, `notificaciones.md`, `actualizar.md`).
- Edición inline de propuestas (se hace en el editor de persona, `memoria-reflect.md` fuera de alcance).
