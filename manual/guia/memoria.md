# Memoria y conocimiento

Cada sesión nueva empieza con el contexto en blanco, pero tus personas no son desconocidas: recuerdan quién eres y lo que aprendieron. Todo eso se gestiona en un solo sitio, **«Settings → Knowledge»**.

![Ajustes → Knowledge en escritorio: USER.md, memoria por persona y aprendizajes](/capturas/escritorio/26-ajustes-knowledge.png)

Tiene tres partes.

## Sobre ti: `USER.md`

**«About you (USER.md)»** es un texto sobre ti que **leen todas las personas**: quién eres, cómo prefieres trabajar, tus herramientas, tus manías. Ellas también pueden añadir cosas al aprenderlas.

- Escribe y pulsa «Save». El contador («151/1375») marca el límite.
- El límite obliga a quedarse con lo importante.

::: tip
Lo que pongas aquí ahorra repetirlo en cada sesión: «respuestas cortas», «quiero evidencia antes de dar algo por hecho», «trabajo con Kotlin y Rust».
:::

## Memoria por persona: `MEMORY.md`

**«Memory per persona»** muestra una fila por persona con una barra de uso sobre el límite de **2200 caracteres** («104/2200»).

- La barra se pone en color de aviso al pasar el **85 %**.
- Pulsa una fila para desplegar su `MEMORY.md`, editarlo y guardarlo con «Save».

Las personas escriben sus recuerdos con las mismas reglas que la memoria de Claude Code: un hecho por línea en el índice, sin duplicados. La memoria se carga al empezar cada sesión.

<div class="moviles">

![Ajustes en Android: apariencia y USER.md](/capturas/android/13-ajustes-1.png)

![Ajustes en Android: memoria por persona y aprendizajes](/capturas/android/13-ajustes-2.png)

</div>

<p class="pie">En Android, Ajustes es una sola página: el perfil («Profile»), la memoria por persona y los aprendizajes están en la misma lista.</p>

## Aprendizajes por revisar

Para que la memoria no se llene de ruido, **nada se añade sin tu permiso**. **«Learnings to review»** reúne las líneas que se proponen para la memoria de cada persona:

- cada propuesta trae la línea, el motivo y la persona;
- **«Approve»** la añade al `MEMORY.md`; **«Reject»** la descarta y no cambia nada;
- **«Look for learnings»** busca aprendizajes ahora mismo;
- sin propuestas: «No learnings to review».

### De dónde salen las propuestas (reflect)

Si activas **Reflect** en la ficha de una persona, al detenerse cada sesión suya un modelo barato la resume y propone hasta 3 líneas nuevas que no estén ya en su memoria ni pendientes. Por defecto está **apagado**: actívalo solo en las personas que quieras.

### Compactación

Cuando un `MEMORY.md` pasa del 85 % del límite, las propuestas también pueden **compactar**: una línea más corta que resume o fusiona varias existentes. Esas propuestas avisan con **«Replaces N lines»** y te enseñan qué líneas se van a quitar **antes** de aprobar.

### Si la memoria está llena

Si aprobar haría pasar el límite, verás «MEMORY.md of &lt;persona&gt; is full: trim it above first» y esa persona se despliega arriba para que la recortes ahí mismo. Después, vuelve a aprobar.
