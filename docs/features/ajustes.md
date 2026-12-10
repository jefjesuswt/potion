# Feature: Ajustes

> Lo usan los verificadores (skill `verify-feature`). Cumple este contrato la web única (0054).

## Propósito
Que los Ajustes sean un índice corto de secciones y cada sección viva en su propia subpágina, para que la página raíz no crezca con el contenido (learnings, memorias, rutinas).

## Archivos
- Web: `web/src/settings/*.tsx` (índice + una subpágina por sección).
- Emparejar (primera sección viva): `web/src/pairing/*`, `web/src/settings/Settings.tsx` (índice con `settings_nav_hub` + `settings_section_hub` con `unpair_button`); mapa propio en `emparejar.md`.
- Nativos congelados (0054): sin pantallas nuevas en `app/ui` ni `gpui/`.

## Dónde vive cada ajuste
- Las preferencias de vista (como `show_agent_messages`) se guardan en el contenedor del cliente (localStorage en dev, Tauri store, EncryptedSharedPreferences en Android), no en el hub. `show_agent_messages` vive en la subpágina Chat (`settings_section_chat`).

## Datos de prueba
- Hub de demo con `reflect: true`: Kai con 2 propuestas `pending` y Ada con 1 (ejercita el plegado por persona); caso aparte con más de 20 pendientes (ejercita `memory_proposals_more`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Índice | Abrir Ajustes | `settings_index` con una fila por sección (`settings_nav_<seccion>`: Chat, Knowledge, Persona, Notificaciones, Hub, Versión…) y la fila de Learnings (`settings_nav_learnings`); cada fila abre su subpágina y volver deja en el índice |
| 2 | Subpágina | Tocar una fila | Solo el contenido de esa sección (`settings_section_<seccion>`); el índice no se ve |
| 3 | Contador de learnings | Índice con propuestas pendientes | La fila de learnings lleva `learnings_badge` con el conteo («3 por revisar») sin listar propuestas |
| 4 | Pantalla propia | Tocar la fila de learnings | Pantalla `learnings_screen` fuera de Ajustes: propuestas plegadas por persona (`memory_proposal_group_<persona>`), filas `memory_proposal_<id>` con aprobar/rechazar (detalle en `memoria-reflect.md`); con más de 20 pendientes, botón `memory_proposals_more` («Mostrar más», páginas de 20); la página de Ajustes no crece |
| 5 | Sin pendientes | Sin propuestas `pending` | `memory_proposals_empty` con «No hay aprendizajes por revisar»; el contador no sale en el índice |
| 6 | Mostrar avisos en línea | Subpágina Chat (`settings_section_chat`) | Interruptor `show_agent_messages` (apagado por defecto); se guarda en el cliente, no en el hub |

## Textos
| en | es |
|---|---|
| Settings | Ajustes |
| Learnings to review | Aprendizajes por revisar |
| {n} to review | {n} por revisar |
| No learnings to review | No hay aprendizajes por revisar |
| Show more | Mostrar más |
| Show agent messages in chat | Mostrar mensajes de agentes en el chat |

## Fuera de alcance
- El contenido de cada sección (lo cubren sus mapas: `conocimiento.md`, `memoria-reflect.md`, `notificaciones.md`, `actualizar.md`).
- Edición inline de propuestas (se hace en el editor de persona, `memoria-reflect.md` fuera de alcance).
