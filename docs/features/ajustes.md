# Feature: Ajustes

> Lo usan los verificadores (skill `verify-feature`). Cumple este contrato la web única (0054).

## Propósito
Que los Ajustes sean un índice corto de secciones y cada sección viva en su propia subpágina, para que la página raíz no crezca con el contenido (learnings, memorias, rutinas).

## Archivos
- Web: `web/src/settings/*.tsx` (índice `Settings.tsx` + subpáginas `General.tsx`, `ChatSettings.tsx`, `Knowledge.tsx`, `Notifications.tsx`, Hub; `Learnings.tsx` es la pantalla propia `/settings/learnings`), `web/src/persona/*` (Personas y su editor), bloques del kit en `web/src/kit/Page.tsx` (como `Page.kt`).
- Preferencias de vista: `web/src/settings/appearance.ts` (tema y «Reduce motion» en localStorage).
- Tests: `web/src/settings/settings.test.tsx`, `web/e2e/visual-j5.spec.ts` (capturas y recorridos).
- Emparejar (primera sección viva): `web/src/pairing/*`, `web/src/settings/Settings.tsx` (índice con `settings_nav_hub` + `settings_section_hub` con `unpair_button`); mapa propio en `emparejar.md`.
- Nativos congelados (0054): sin pantallas nuevas en `app/ui` ni `gpui/`.

## Dónde vive cada ajuste
- Las preferencias de vista (como `show_agent_messages`) se guardan en el contenedor del cliente (localStorage en dev, Tauri store, EncryptedSharedPreferences en Android), no en el hub. `show_agent_messages` vive en la subpágina Chat (`settings_section_chat`).

## Datos de prueba
- Hub de demo con `reflect: true`: Kai con 2 propuestas `pending` y Ada con 1 (ejercita el plegado por persona); caso aparte con más de 20 pendientes (ejercita `memory_proposals_more`).

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Índice | Abrir Ajustes | `settings_index` con grupos App · Agents · Hub y una fila por sección (`settings_nav_<seccion>` en minúsculas: `general`, `chat`, `notifications`, `knowledge`, `personas`, `hub`) y la fila de Learnings (`settings_nav_learnings`); cada fila abre su subpágina y volver deja en el índice. Sin controles nativos |
| 2 | Subpágina | Tocar una fila | Solo el contenido de esa sección (`settings_section_<seccion>`); el índice no se ve |
| 3 | Contador de learnings | Índice con propuestas pendientes | La fila de learnings lleva `learnings_badge` con el conteo («3 por revisar») sin listar propuestas |
| 4 | Pantalla propia | Tocar la fila de learnings | Pantalla `learnings_screen` fuera de Ajustes: propuestas plegadas por persona (`memory_proposal_group_<persona>`), filas `memory_proposal_<id>` con aprobar/rechazar (detalle en `memoria-reflect.md`); con más de 20 pendientes, botón `memory_proposals_more` («Mostrar más», páginas de 20); la página de Ajustes no crece |
| 5 | Sin pendientes | Sin propuestas `pending` | `memory_proposals_empty` con «No hay aprendizajes por revisar»; el contador no sale en el índice |
| 6 | Mostrar avisos en línea | `settings_nav_chat` → subpágina Chat (`settings_section_chat`, `/settings/chat`) | Interruptor `show_agent_messages` (role switch, apagado por defecto); se guarda en el cliente (`potion_show_agent_messages`), no en el hub. Es el único sitio donde se cambia: la cabecera del chat no lo lleva, y el chat lo lee al abrirse |
| 7 | General | `settings_nav_general` | `settings_section_general`: Appearance con `theme_choice_system/light/dark` (se aplica al momento y se guarda en el cliente), `reduce_motion_toggle` (role switch; pone `data-reduce-motion` en `<html>`), idioma de solo lectura «English»; Coming soon con «Keyboard shortcuts» y «Soon» |
| 8 | Personas | `settings_nav_personas` | `settings_section_personas`: píldoras `persona_chip_<id>`, ficha `persona_card_<id>` (mascota grande, nombre, rol, `persona_edit` «Edit <name>» y `persona_new`), campos de solo lectura; el editor `persona_editor` (`/settings/personas/<id>` o `/new`) con `persona_name`, forma/color, rol, runtime, modelo (menú del kit), permisos, `persona_max_turns`, Tools (`permisos-persona.md`), soul, memoria, `persona_reflect_toggle` y `persona_save` |

## Textos
| en | es |
|---|---|
| Settings | Ajustes |
| Learnings to review | Aprendizajes por revisar |
| {n} to review | {n} por revisar |
| No learnings to review | No hay aprendizajes por revisar |
| Show more | Mostrar más |
| Show agent messages in chat | Mostrar mensajes de agentes en el chat |
| General · Theme, motion and language | General · Tema, movimiento e idioma |
| Reduce motion | Reducir movimiento |
| Edit {name} · New persona | Editar a {name} · Persona nueva |

## Fuera de alcance
- La fila **Versión** del índice: llega con `actualizar.md` / `servicios-locales.md` (versión del hub y actualizar), que la web aún no tiene; mientras, el índice no la enseña (sin filas muertas).
- El contenido de cada sección (lo cubren sus mapas: `conocimiento.md`, `memoria-reflect.md`, `notificaciones.md`, `actualizar.md`).
- Edición inline de propuestas (se hace en el editor de persona, `memoria-reflect.md` fuera de alcance).
