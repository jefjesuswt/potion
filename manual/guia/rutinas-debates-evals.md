# Rutinas, debates y evals

Tres formas de sacar más partido al equipo: tareas que se repiten solas, conversaciones entre personas y comparaciones a ciegas para mejorar a un agente.

## Rutinas

Una **rutina** lanza una sesión de una persona en un proyecto con un prompt, de forma programada: por ejemplo, «revisa las dependencias cada mañana» o «resumen semanal los viernes».

Ábrelas con «Menu → Routines» (en Android, con el botón «Routines», un reloj, de la barra de arriba de la portada).

<div class="pareja">

![Página Routines en escritorio con dos rutinas](/capturas/escritorio/23-rutinas.png)

![Página Routines en Android](/capturas/android/09-rutinas.png)

</div>

Cada rutina muestra su nombre, la persona, el horario («daily 09:00», «weekly 5 17:30») y cuándo toca la próxima, con:

- un **interruptor** para pausarla o reanudarla (pausada, no tiene próxima ejecución);
- **«Run»** («Run now» en Android) para lanzarla ya;
- **«History»** para ver sus ejecuciones: estado (en marcha, bien o con error), hora y título de la sesión, que puedes abrir.

### Cómo crear una rutina

1. Pulsa «New routine».
2. Rellena nombre, proyecto, persona, horario y prompt.
3. Guarda.

Horarios disponibles: **diario** a una hora, **semanal** un día a una hora, o **cada N minutos**. No hay expresiones cron libres.

::: info
- Las rutinas corren en el hub, a la hora local de tu PC: el hub tiene que estar encendido.
- Las ejecuciones que se perdieron con el hub apagado no se recuperan después.
- Si una ejecución no puede arrancar (por ejemplo, por falta de RAM), queda en el historial con error y el motivo.
- El coordinador también puede crear, probar y borrar rutinas si se lo pides.
:::

## Debates

Un **debate** junta a varias personas para discutir un tema por rondas. Sirve para contrastar enfoques antes de decidir: un worker frente a un revisor, o todo el equipo.

### Cómo empezar un debate

1. **+** de la barra lateral (o de la portada en Android) → «New debate».
2. Escribe el tema en «Debate topic…».
3. Toca a los participantes («Pick at least 2 participants:») en el orden en que quieras que hablen.
4. Ajusta el tope de turnos («Max turns: 8», con −2 / +2).
5. «Start debate».

![Nuevo debate en escritorio](/capturas/escritorio/34-nuevo-debate.png)

### Cómo funciona

- En cada ronda habla cada persona una vez; quien abre la ronda va rotando.
- Cuando le toca, una persona aporta algo o **pasa**.
- El debate se cierra cuando:
  1. el coordinador, si participa, lo da por cerrado;
  2. al acabar una ronda, han pasado todos menos quien la abrió;
  3. han pasado todos;
  4. se agotan los turnos;
  5. lo cierras tú («Close»), o una sesión no puede seguir.
- La pantalla del debate muestra las rondas, quién pasó («Passed»), a quién le toca («X is thinking…») y por qué se cerró.
- **Puedes intervenir** con el compositor: tu mensaje va al debate («You · steer»). Con el debate cerrado, escribir lo reabre.
- Cada persona habla en su propia sesión, que puedes abrir y que recuerda el debate. Funciona también con personas de OpenCode.

::: warning
Los debates abiertos viven en la memoria del hub: si el hub se reinicia, se pierden (sus sesiones quedan).
:::

## Evals

Una **eval** compara **dos variantes del `soul.md`** de una persona en una tarea real. Un juez (el revisor) las puntúa **a ciegas**, con etiquetas neutras, sin saber cuál es cuál. Así mejoras a un agente con datos y no a ojo.

![Ajustes → Evals en escritorio](/capturas/escritorio/31-ajustes-evals.png)

### Dónde ver los resultados

En la ficha de cada persona, la sección **Evals** lista sus últimas corridas: el ganador («Winner: …» o «Tie»), la nota de cada variante sobre 10 y el motivo del juez. Sin corridas: «No evals yet.».

### Cómo lanzar una eval

Desde la app todavía no («New eval from the app» está marcado «Soon»). Hay dos formas:

- **Pídeselo al coordinador.** Lee el perfil de la persona, compara su soul actual con una variante, lee el motivo del juez y, si gana la variante, la aplica. Repite como máximo 5 veces o hasta sacar 10/10.
- **A mano**, desde el código del hub:

  ```bash
  bun scripts/eval-souls.ts --base kai --judge rex --task t.md --a a.md --b b.md
  ```

### Log de decisiones

En «Settings → Evals» también se explica el **log de decisiones**: cada tarjeta guarda `.potion/runs/<tarjeta>/decisions.tsv` y el revisor lo audita. Ábrelo desde la evidencia de la tarjeta en el [tablero](./tablero#evidencia-y-veredictos).
