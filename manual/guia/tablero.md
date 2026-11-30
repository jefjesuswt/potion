# Tablero

El tablero es el kanban del equipo. Lo mueven tú y el coordinador, y sus reglas son **guardarraíles**: no dejan dar por bueno un trabajo sin pruebas ni sin que otra persona lo haya revisado.

Ábrelo con «Menu → Board» en escritorio o con el botón flotante de la portada en Android.

![Tablero en escritorio con una tarjeta en cada columna](/capturas/escritorio/17-tablero.png)

<p class="pie">Una tarjeta en cada columna. «ViewModel del login», en Verified, te necesita: tiene el contorno resaltado y la pastilla «Confirm it's done».</p>

## Columnas y reglas

| Columna | Qué significa |
|---|---|
| **Backlog** | Ideas y encargos sin preparar. |
| **Ready** | Preparada para empezar. |
| **In progress** | Alguien la está haciendo. |
| **Review** | Hecha; espera revisión. |
| **Verified** | Alguien que no la hizo dio PASS con evidencia. |
| **Done** | Tú confirmaste que está terminada. |
| **Blocked** | Parada por un motivo visible. |

Las reglas de movimiento:

- **→ Review** exige que pasen los [gates](#gates-deterministas) del proyecto, si los tiene.
- **→ Verified** exige un **PASS de una sesión distinta de la que hizo el trabajo**, con al menos una evidencia. Un PASS tuyo también cuenta.
- **→ Done** lo decides **tú** («Mark done»).
- Un **FAIL** devuelve la tarjeta a In progress y le avisa al worker con el motivo. Un **BLOCKED** la manda a Blocked.
- **→ Blocked** pide un motivo y se puede entrar desde cualquier columna salvo Done.
- Los saltos fuera del flujo (por ejemplo, Backlog → Done) se rechazan con una explicación: «Can't move «…» to …».

Arriba tienes los filtros «All», «With verdict» y «Blocked», el botón de recargar y **+** para crear una tarjeta («Card title…», «Create»).

<div class="pareja">

![Tablero en Android: tarjetas apiladas con su pipeline](/capturas/android/06-tablero.png)

<div>

En Android las columnas son pestañas de filtro («All 7», «Backlog 1», «Ready 1»…) y las tarjetas se apilan. Aquí se ven una tarjeta bloqueada con su motivo, una terminada, una que te pide confirmar y otra en revisión con un reintento («↻1»).

</div>
</div>

## Leer una tarjeta

Cada tarjeta muestra:

- el título y una pastilla con su columna;
- el **feature map** al que pertenece (icono de mapa y nombre, por ejemplo «login»);
- la **tira del pipeline** (abajo);
- las mascotas de las personas asignadas (con su estado en vivo si están trabajando) o «Unassigned»;
- cuántas evidencias tiene y el último veredicto («3 evidence · FAIL», «1 evidence · PASS»).

### El pipeline: Build · Gates · Review · Done

La tira recorre los cuatro pasos de punta a punta de la tarjeta. Los pasos hechos van en verde; el actual, en su color; los futuros, apagados.

![Tooltip sobre un paso del pipeline: Review · failed](/capturas/escritorio/18-tooltip-paso.png)

<p class="pie">Pasa el ratón por un paso (en Android, mantenlo pulsado) para ver su estado, aquí «Review · failed».</p>

El paso actual **se mueve según lo que pasa**:

| Animación | Cuándo |
|---|---|
| Arco que gira | Alguien trabaja en ese paso: el worker en Build, los gates ejecutándose, el revisor en Review. |
| Tres puntitos lentos | Le toca, pero espera a otro: en cola, sin revisor trabajando, o bloqueada. |
| Pulso suave | Preparada para empezar (columna Ready: Build «preparado»). |
| «Pop» al llenarse, una vez | El paso acaba de pasar. |
| Sacudida corta, una vez | El paso acaba de fallar. |

Las animaciones de una sola vez solo se ven cuando ocurre el cambio, no al abrir el tablero.

Otras marcas:

- **«↻n»**: cuántas veces se ha reintentado (fallos de gates más FAILs desde el último PASS). Ámbar con 1 o 2, rojo desde 3.
- Pulsar **Build** abre el chat del worker; pulsar **Gates**, **Review** o **Done** abre el detalle.
- En columnas estrechas, la tira se reduce a puntos y el nombre del paso en curso.

### Tarjetas que te necesitan

Una tarjeta **te necesita** cuando está en Verified esperando tu «Mark done», o cuando una de sus sesiones espera un permiso o una respuesta tuya. Su contorno **respira** despacio en color de aviso y lleva una pastilla con el motivo: «Confirm it's done», «Permission pending» o «Question for you». Desaparecen al resolverlo.

## El detalle de una tarjeta

Pulsa una tarjeta para abrir su detalle.

![Detalle de la tarjeta «Drawer de personas» en escritorio](/capturas/escritorio/19-detalle-tarjeta.png)

En escritorio verás:

- el id, el proyecto y la columna; el título, las personas asignadas y la descripción;
- **botones de columna** para moverla a cualquiera de las siete (Blocked pide motivo; si el hub rechaza el movimiento, te dice por qué);
- **«Assign…»** para asignarla a una persona;
- **«Ask for review…»** (en Review) para pedir la revisión a una persona revisora;
- **«Mark done»** (en Verified) para cerrarla;
- **«Arena…»** (en Backlog o Ready) para lanzar varios intentos a la vez (ver [Arena](#arena-best-of-n));
- **Evidence**: los archivos de prueba;
- los **gates** de la tarjeta, si el proyecto los tiene;
- **Agent review**: los veredictos, cada uno con **«Turn into rule»**;
- **Comments**, con «Add a comment…». En los comentarios también funciona `@` para mencionar archivos; las imágenes mencionadas se adjuntan como evidencia.

<div class="moviles">

![Detalle de tarjeta en Android: feedback loop y feature map](/capturas/android/07-detalle-tarjeta.png)

![Detalle de tarjeta en Android: evidencia, Move to…, Ask for review… y comentarios](/capturas/android/08-detalle-evidencia.png)

</div>

<p class="pie">En Android, el detalle añade el «Feedback loop» (Build, Verify, Review, Done) con el historial de intentos («Attempt 1: FAIL by You») y los archivos del feature map. Para moverla, «Move to…»; también puedes mantener pulsada una tarjeta y arrastrarla.</p>

## Evidencia y veredictos

Pulsa una evidencia para abrir el **visor** a pantalla completa: imágenes en grande, vídeos, logs con scroll y archivos `.tsv` como tabla.

![Visor de evidencia con una captura](/capturas/escritorio/20-evidencia-imagen.png)

A la derecha:

- **Verdict**: el último veredicto, con quién lo dio y por qué.
- **Your verdict**: «PASS», «FAIL» o «BLOCKED», «Based on the file you are looking at.». Cada uno pide un motivo.
- **What it takes to move on**: qué falta para avanzar (por ejemplo, «A PASS from a session other than the author, with at least one piece of evidence.»).
- **Files**: los archivos de la tarjeta, para saltar de uno a otro.

![Visor de evidencia mostrando decisions.tsv como tabla](/capturas/escritorio/21-evidencia-tabla.png)

<p class="pie">El `decisions.tsv` de la tarjeta, como tabla: hora, fase, decisión, motivo y resultado de cada decisión del agente.</p>

| Veredicto | Significa | Qué pasa |
|---|---|---|
| **PASS** | Funciona, con evidencia. | Si lo da alguien distinto del autor y los gates siguen en verde para el código actual, la tarjeta pasa a Verified. |
| **FAIL** | Algo falla, y se dice qué. | Vuelve a In progress y el worker recibe el motivo en su siguiente turno. |
| **BLOCKED** | No se pudo verificar (falta algo, no se reproduce…). | Pasa a Blocked con el motivo visible. |

BLOCKED y FAIL **no son errores**: son resultados válidos que paran la línea a tiempo.

### Convertir un fallo en regla

**«Turn into rule»**, en un FAIL o en un comentario, crea en Backlog una tarjeta «Rule: …» que pide el check más barato que habría cazado ese fallo, conectado a los gates y con la prueba de que falla en el caso malo. Así un error no se repite.

## Gates deterministas

Los **gates** son los comandos de verificación del proyecto: build, typecheck, tests, invariantes… Deciden si el código funciona **ejecutándolo**, no por la opinión de un modelo. El revisor ya no tiene que adivinar si compila, y no se gastan tokens revisando algo roto.

Se declaran en el repo, en `.potion/harness.json`:

```json
{
  "gates": [
    { "name": "typecheck", "run": "bun run typecheck", "on": ["turn"] },
    { "name": "tests", "run": "bun test", "cwd": "hub", "timeoutSec": 600 },
    { "name": "app build", "run": ["./gradlew", ":ui:desktopTest", "-q"], "cwd": "app" }
  ]
}
```

- `run` es una cadena (se lanza con la shell) o una lista de argumentos.
- `on` dice cuándo corre: `"review"` (por defecto) al pedir revisión, `"turn"` al terminar cada turno del worker. Pon en `turn` los rápidos.

Cómo funcionan:

1. **Al mover a Review** corren todos los gates en la carpeta del worker (su worktree). Mientras, la tarjeta sigue en In progress con «Gates n/total…».
2. Si **todos pasan** («Gates n/n ✓»), la tarjeta entra en Review y se adjunta un log `gates-passed-….log` como evidencia (se guardan los 3 últimos en verde).
3. Si **alguno falla** («✕ &lt;gate&gt;»), se queda en In progress, se adjunta la salida del gate fallido y **el worker la recibe** en su siguiente turno.
4. **Al final de cada turno** del worker, si cambió el código, corren los gates `turn` («Turn · Gates…»). Tras **3 fallos seguidos** («✕ &lt;gate&gt; · 3× in a row») paran para no quemar turnos.
5. Si el código cambia después de pasar, hay que volver a pasarlos: un PASS no mueve a Verified código que cambió desde la última pasada verde.

En el detalle puedes **volver a correr un solo gate** con ↻ (no mueve la tarjeta) y ver **«Previous runs (n)»** con qué cambió entre pasadas (por ejemplo «unit ✕→✓»).

::: tip ¿Tu repo no tiene gates?
Pídeselo al coordinador: propone un harness contigo, lo prueba con `harness_run` hasta que pasa en verde y lo guarda con `harness_save`. O pulsa «Harden repo» en el [panel Environment](./panel-del-agente#entorno-y-salud-del-repo). Sin `harness.json`, el tablero funciona igual pero sin este paso.
:::

## Revisión con otro modelo

En Review, **«Ask for review…»** lanza una sesión de la persona revisora que elijas. Es una sesión normal, visible en la app. El revisor recibe en el prompt el feature map, el diff del autor, el resultado de los gates y el contenido de la evidencia de texto, así que no necesita herramientas. Al terminar, el hub registra su veredicto **como de su sesión**: la regla de «PASS de otro» se cumple.

Lo habitual es que el revisor corra en **OpenCode** con un modelo distinto (por ejemplo DeepSeek): no gasta cuota de Claude y aporta una mirada de otro modelo.

## Arena (best-of-N)

Para una tarjeta en Backlog o Ready, **«Arena…»** lanza **2 o 3 intentos a la vez**, cada uno de una persona distinta y en su propio worktree (`potion/<id>`).

1. Elige las personas («Pick 2 or 3 personas:»; el coordinador no aparece).
2. La sección «Arena · 0/2 done» muestra cada intento con «Working…» y su rama. Al acabar su turno, cada intento pasa sus gates y muestra su diff («Gates n/n ✓ · +x −y»).
3. Cuando acaban todos, un **juez a ciegas** (por defecto, la persona revisora) los compara sin saber quién hizo cuál: «Arena · judging…» y luego «judge picks X», con nota y motivo. El ganador lleva borde verde.
4. Decide tú:
   - **«Keep this one»**: ese intento pasa a ser el de la tarjeta (In progress) y sigue el flujo normal. Los demás worktrees y ramas se borran.
   - **«Discard all»**: se borran todos.

Desde cada intento, «Open chat» abre su sesión por si necesita más indicaciones antes del juicio.

::: warning
Potion no hace merge de la rama ganadora: es irreversible y lo decides tú. La rama se ve en el intento.
:::

## El coordinador

Con una persona coordinadora (como Ada) el tablero se mueve solo:

1. Le cuentas qué quieres. Te puede proponer un plan o preguntarte.
2. Crea una tarjeta por unidad de trabajo, la asigna y lanza a cada worker en su propio worktree con un brief corto que apunta a archivos (la tarjeta, el feature map, la skill que toca).
3. Cuando un worker termina o se bloquea, el hub le manda un aviso corto (nunca el transcript entero).
4. En Review, pide la revisión a un revisor que no hizo el trabajo.
5. Si algo no se puede hacer, bloquea la tarjeta con el motivo y te avisa.

Tú sigues teniendo la última palabra: **Done** es tuyo.
