# Feature: Permisos de una persona, sin escribir reglas

> Lo usan los verificadores (skill `verify-feature`). Sustituye los campos de texto «Allowed tools» y «Denied tools» del editor de personas.

## Propósito
Decidir qué puede hacer una persona sin escribir `Bash(git push *)` a mano, cómodo también en el móvil: las reglas habituales con tres botones, y las propias como fichas.

## Archivos
- Catálogo compartido: `protocol/examples/tool-rules.json` (id, reglas, etiqueta en/es).
- GPUI: `gpui/src/state/tool_rules.rs` (lógica pura), sección en `gpui/src/ui/persona_editor.rs`.
- Compose: `app/ui/.../persona/ToolRules.kt` (lógica pura + sección), en `PersonaEditor.kt`.
- Tests: `gpui/src/state/tool_rules.rs` (tests), `app/.../ToolRulesTest.kt`.

## Modelo
- `tools.allow` y `tools.deny` del perfil de la persona siguen siendo la verdad; el hub no cambia.
- Una regla del catálogo está en **Allow** si todas sus `rules` están en `allow`; en **Deny** si todas están en `deny`; si no, en **Ask**, que pregunta en la tarjeta de permiso.
- Elegir un estado quita esas reglas de las dos listas y las pone en la que toque (en ninguna para Ask).
- Las reglas de las listas que no son del catálogo son **propias**: se ven como fichas «✓ regla» (allow) o «✕ regla» (deny) y se quitan con su botón.
- Añadir una propia: se escribe en el campo y se pulsa «Allow» o «Deny». Vacía o repetida, no se añade.
- Los cambios se guardan con «Save», como el resto del editor.

## Datos de prueba
Kai: `allow: [Read, Grep, Glob, mcp__potion__board_get]`, `deny: [Bash(git push *), Bash(rm -rf *)]`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Reglas habituales | Editar a Kai | Sección «Tools»; fila `tool_rule_read` en Allow, `tool_rule_git_push` y `tool_rule_rm_rf` en Deny, el resto en Ask. Cada fila con `tool_rule_<id>_allow`, `_ask`, `_deny` |
| 2 | Cambiar una | Pulsar `tool_rule_rm_rf_ask` y guardar | `deny` ya no tiene `Bash(rm -rf *)`; `allow` tampoco |
| 3 | Propias | Editar a Kai | Ficha `tool_custom_0` «✓ mcp__potion__board_get» con su `tool_custom_remove_0` |
| 4 | Añadir propia | Escribir `Bash(npm test)` en `tool_custom_input` y pulsar `tool_custom_allow` | Nueva ficha «✓ Bash(npm test)»; el campo queda vacío |
| 5 | Quitar propia | Pulsar `tool_custom_remove_0` | La ficha desaparece y la regla sale de su lista |

## Textos
| en | es |
|---|---|
| Tools | Herramientas |
| Allow · Ask · Deny | Permitir · Preguntar · Denegar |
| Other rules | Otras reglas |
| Add a rule, e.g. Bash(npm test) | Añade una regla, p. ej. Bash(npm test) |
| (etiquetas de `tool-rules.json`) | |

## Fuera de alcance
- Editar reglas de MCP de forma guiada (van como propias).
- Cambiar el modo de permisos (ya existe: «Permissions»).
