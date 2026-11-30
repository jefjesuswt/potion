# Personas y roles

Una **persona** es un agente con identidad propia. No es un chat suelto: tiene nombre, mascota, un rol en el equipo, un modelo, unos permisos, un `soul.md` con su forma de trabajar y una memoria que conserva entre sesiones. Puedes abrir tantas sesiones como quieras con cada persona; todas comparten su memoria.

## Los cuatro roles

El equipo base tiene cuatro roles, pensados para repartir el trabajo y que la suscripción de Claude aguante. Cada rol lleva su sombrero en la mascota, así lo reconoces de un vistazo.

| Rol | Sombrero | Hace | No hace |
|---|---|---|---|
| **Coordinador** | gorra de capitán | Divide el trabajo en tarjetas, las asigna, lanza a los workers (cada uno en su worktree), pide revisiones y ayuda a definir los gates del proyecto. Puede crear y ajustar personas y rutinas. | **No edita código.** No da veredictos. |
| **Worker** | casco de obra | Implementa una tarjeta de punta a punta en su propio worktree, deja evidencia (un test que falla antes y pasa después, capturas…) y pasa los gates antes de pedir revisión. | Nunca da su propio trabajo por verificado. |
| **Verificador** | gorra de detective | Reproduce el cambio en la app real (con las skills de verificación) y da un veredicto PASS, FAIL o BLOCKED con evidencia. | No arregla el código: explica qué falla. |
| **Revisor** | birrete | Lee el diff y el diseño de otro e intenta romperlo: si hace lo pedido, legibilidad, casos borde sin test, coherencia con el feature map. | No decide si compila (eso es de los gates). No edita. |

Por qué así:

- **Quien hace el trabajo no lo verifica.** Una tarjeta solo pasa a «Verified» con un PASS de alguien distinto.
- **Que compile lo dice un comando, no un modelo.** Los [gates](./tablero#gates-deterministas) se ejecutan antes de la revisión; el revisor juzga lo que un comando no ve.
- **El revisor puede ir en otro runtime** (por ejemplo, OpenCode con un modelo DeepSeek) para no gastar cuota de Claude y tener una segunda opinión de otro modelo.

Cada rol recibe solo sus herramientas del hub (el MCP `potion`): el coordinador puede lanzar sesiones y mover tarjetas; el revisor solo leer el tablero, comentar y dar veredictos. Todos tienen búsqueda web y pueden [preguntarte](./chat#preguntas-del-agente).

::: info Ejemplos incluidos
El repositorio trae dos personas de ejemplo en `personas.example/`: **Kai** (worker, Claude Sonnet) y **Rex** (revisor en OpenCode, con un agente de solo lectura). Las capturas de este manual usan además a **Ada** (coordinadora) y **Vera** (verificadora).
:::

## Cómo crear o editar una persona

- **Escritorio**: «+» de la barra lateral → «New persona», o el lápiz de la fila de una persona. También desde «Settings → Personas» → «Edit».
- **Android**: «+» de la portada → «New persona».

![Editor de personas en escritorio, editando a Kai](/capturas/escritorio/15-editor-persona.png)

<p class="pie">Editor de personas en escritorio. A la izquierda, la lista de personas; a la derecha, la ficha de Kai.</p>

El editor tiene, de arriba abajo:

| Campo | Para qué |
|---|---|
| **Mascota y nombre** | Pestañas «Shape» y «Color» para elegir forma y color. |
| **Role** | Coordinador, Worker, Verificador o Revisor. |
| **Runtime** | «Claude», «OpenCode» o «agy». Cambia la lista de modelos. |
| **Model** | El modelo por defecto de sus sesiones. |
| **Effort** | «Model's default», «Low», «Medium», «High», «Extra high», «Max». Más esfuerzo, más razonamiento y más tokens. |
| **Permissions** | Modo de permisos por defecto: «Manual», «Accept edits», «Plan» o «Auto». Ver [modos de permiso](./chat#modos-de-permiso). |
| **Agent** | Solo en OpenCode: qué agente de OpenCode usa (por ejemplo, uno de solo lectura para un revisor). |
| **Max turns per session** | Corta los bucles antes de que gasten cuota. |
| **Allowed tools / denied tools** | Herramientas que puede usar sin preguntar y las que tiene prohibidas, una por línea (por ejemplo `Bash(git push *)`). |
| **Soul** | Su `soul.md`: cómo habla y cómo trabaja. Lo escribes tú. |
| **Memory** | Su `MEMORY.md`. Ver [Memoria](./memoria). |
| **Reflect** | Si está activo, al terminar una sesión se proponen aprendizajes para su memoria. |
| **Evals** | Historial de evals A/B de su soul (solo lectura). Ver [Evals](./rutinas-debates-evals#evals). |

«Save» queda fijo al pie.

<div class="pareja">

![Editor de personas en Android](/capturas/android/14-editor-persona.png)

<div>

En Android el editor se abre como hoja inferior con los mismos campos.

Fíjate en que Android muestra los roles con su nombre en inglés («Coordinator», «Worker», «Verifier», «Reviewer») y el runtime agy como «Gemini (agy)».

</div>
</div>

## Dónde viven

Cada persona es una carpeta en `~/.potion/personas/<id>/`:

```
persona.yaml    # configuración
soul.md         # cómo habla y trabaja
memory/
  MEMORY.md     # su memoria
```

Un `persona.yaml` de ejemplo:

```yaml
id: kai
name: Kai
role: worker
model: sonnet
effort: medium
permissionMode: default      # «Manual» en la app
tools:
  allow: [Read, Grep, Glob]
  deny: ["Bash(git push *)", "Bash(rm -rf *)"]
maxTurns: 60
color: teal
```

Y uno de OpenCode:

```yaml
id: rex
name: Rex
role: revisor
runtime: opencode
model: opencode-go/deepseek-v4.1-flash
agent: revisor
permissionMode: auto
color: red
```

::: tip
El coordinador también puede crear y editar personas (las de otros y la suya) si se lo pides, por ejemplo para quitar una herramienta que da problemas. Te dirá qué ha cambiado.
:::

## Ver todas las personas

«Settings → Personas» lista el equipo con rol y modelo, y un «Edit» por persona.

![Ajustes → Personas en escritorio](/capturas/escritorio/28-ajustes-personas.png)
