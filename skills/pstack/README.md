# pstack (subconjunto)

Copia sin cambios de cuatro skills de **pstack**, de Lauren Tan (poteto). Licencia MIT (`LICENSE`). Origen: <https://github.com/cursor/plugins/tree/main/pstack>, commit `4d5593ed7f5d978ab643800443aad3d8c131d289` (2026-11-29). Por qué están aquí: `docs/decisions/0044-palanca-de-control-gpui.md`.

| Skill | Para qué la usa Potion |
|---|---|
| `skills/create-verification-skill` | Generar las skills `verify-potion-*`: Launch, Doctor, Drive, Evidence, Cleanup y Helpers, probadas de punta a punta antes de entregarlas. |
| `skills/maintain-verification-skill` | Auditar esas skills contra la app real. Pensada como rutina diaria de Potion. |
| `skills/correct` | Subir de capa un error que se repite (SPEC §13): arquitectura, tipos, lint con el arreglo en el mensaje, test y, en último lugar, docs. |
| `skills/show-me-your-work` | El formato del `decisions.tsv` de cada tarjeta (`scripts/log.sh` añade filas). |

## Cómo leerlas en Potion
Están escritas para Cursor. `docs/harness/claude-code.md` traduce nombres y rutas para Claude Code, que es el runtime de las personas de Potion. Además:

- **El mapa de features vive en `docs/features/<feature>.md`**, no en `features/` dentro de la skill. Usa su tabla «Estados esperados» como recetas. `invariants` obliga a mantenerlo cuando un PR añade UI.
- **Skills del proyecto**: donde ponga `.cursor/skills/verify-<app>/`, en Potion es `skills/verify-<app>/`. Los contratos de los roles (`roles/*.yaml`) las nombran por ruta.
- **El log de decisiones de una tarjeta** es `.potion/runs/<id-de-tarjeta>/decisions.tsv`.
- **Revisión con otro modelo** (`show-me-your-work`): en Potion ya la hace el revisor (Rex, en opencode) con `card.review`.

Para actualizarlas, descarga de nuevo desde el origen, cambia el commit de arriba y revisa el diff antes de commitear.
