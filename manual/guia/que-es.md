# Qué es Potion

Potion es un **hub local** que corre en tu PC y una **app** (escritorio Linux y Android) que hace de mando a distancia. Con él trabajas con un pequeño equipo de agentes de Claude Code, cada uno con nombre, carácter, memoria y oficio, desde un solo sitio.

El nombre es un homenaje a poteto (Lauren Tan). Su idea de *Loops You Can Trust* guía todo el diseño: **la verificación es el cuello de botella**, cada etapa demuestra su trabajo con evidencia y cualquiera puede parar la línea.

![Pantalla principal de Potion en escritorio: barra lateral con las personas y un chat abierto](/capturas/escritorio/01-inicio.png)

<p class="pie">La app de escritorio: a la izquierda, las personas del equipo y sus sesiones; en el centro, el chat; abajo, el compositor con el entorno, el modelo y el modo de permisos.</p>

## Lo que puedes hacer

- **Hablar con agentes en vivo**: escribirles mientras trabajan, encolar mensajes, interrumpirlos y aprobar o denegar lo que piden con un botón.
- **Repartir trabajo en un tablero**: tarjetas que pasan por Build, Gates, Review y Done, con reglas que no dejan dar por bueno algo sin pruebas.
- **Dejar que un coordinador dirija**: una persona coordinadora crea tarjetas, lanza workers en su propia copia del repo y pide revisiones.
- **Guardar lo aprendido**: memoria por persona y un perfil tuyo que leen todos.
- **Programar rutinas**, montar **debates** entre personas y comparar **variantes** de un agente a ciegas.

::: info Qué no es
Potion es de **uso personal**: usa tu propia suscripción y tu propio login de Claude Code, no lo reemplaza (lo conduce a través del Agent SDK oficial), no expone nada a internet y no lanza agentes en la nube.
:::

## Conceptos

| Concepto | Qué es |
|---|---|
| **Hub** | El proceso `potion-hub` que corre en tu PC. Lanza y vigila las sesiones de los agentes, guarda el tablero y habla con las apps por WebSocket. |
| **Cliente** | La app que usas: **escritorio** (Linux) o **Android**. Puedes tener los dos a la vez contra el mismo hub. |
| **Persona** | Un agente con identidad propia: nombre, mascota, rol, modelo, permisos, `soul.md` (cómo habla y trabaja) y memoria. Vive en `~/.potion/personas/<id>/`. |
| **Rol** | Lo que una persona puede y debe hacer: coordinador, worker, verificador o revisor. Ver [Personas y roles](./personas-y-roles). |
| **Sesión** | Una conversación de una persona, normalmente en una carpeta de proyecto. Cada sesión nueva empieza sin el contexto de las anteriores, pero con la misma memoria. |
| **Runtime** | Quién ejecuta a la persona: **Claude** (por defecto), **OpenCode** o **agy** (Antigravity CLI, Gemini). |
| **Tablero** | El kanban del equipo. Cada **tarjeta** es una unidad de trabajo de un proyecto. |
| **Evidencia** | Archivos que prueban un resultado: capturas, vídeos, logs de tests, `decisions.tsv`. |
| **Veredicto** | `PASS`, `FAIL` o `BLOCKED`, con un motivo y punteros a la evidencia. |

## Cómo encaja todo

```
 ┌───────────────────────┐                     ┌──────────────────────────────────────┐
 │  App de escritorio    │   WebSocket (ws://) │  Hub de Potion (tu PC)               │
 │  (GPUI, Linux)        │◄───────────────────►│                                      │
 └───────────────────────┘  localhost          │  · personas, soul.md y memoria       │
                                               │  · sesiones de agentes               │
 ┌───────────────────────┐  LAN o Tailscale    │  · tablero, gates y evidencia        │
 │  App Android          │◄───────────────────►│  · rutinas, debates, evals           │
 └───────────────────────┘                     │  · navegador compartido (Chromium)   │
          ▲                                    └───────────┬──────────────────────────┘
          │ push (opcional)                                │ lanza
   ┌──────┴──────┐                              ┌──────────┴───────────────────────────┐
   │    ntfy     │◄──────────────────────────── │ claude · opencode · agy (en tu PATH) │
   └─────────────┘                              └──────────────────────────────────────┘
```

- El hub es el que trabaja: arranca los procesos oficiales de cada runtime y guarda todo en `~/.potion/`.
- Las apps solo muestran y mandan órdenes. Si cierras la app, el hub sigue (el móvil y las rutinas dependen de él).
- El móvil llega al hub por tu red local o por Tailscale. Ver [Emparejar el móvil](./emparejar).

## Un vistazo a la app

### Escritorio

La barra lateral agrupa a las personas: arriba el **Coordinator** y debajo el **Team**. Cada fila muestra el rol, el modelo y la última sesión; al desplegarla ves sus sesiones y «New session». El botón **+** abre «New persona» y «New debate».

![Menú «+» de la barra lateral con New persona y New debate](/capturas/escritorio/02-menu-mas.png)

Abajo está la fila **Menu**. Al pulsarla se despliega hacia arriba con **Board**, **Permissions**, **Routines**, **Artifacts** y **Settings**, cada una con su contador (por ejemplo «1 to confirm» o «1 waiting»).

![Menú de navegación desplegado desde la fila Menu](/capturas/escritorio/03-menu-pie.png)

::: tip
Los dos menús se cierran igual: al elegir una opción, al hacer clic fuera, con `Esc` o volviendo a pulsar su botón.
:::

### Android

La portada del móvil muestra las mascotas de tus personas arriba, el acceso a **Permissions** con lo que espera tu respuesta y la lista de sesiones recientes. El botón flotante abre el tablero, y **+** ofrece «New persona» y «New debate». El icono de persona de arriba a la izquierda lleva a Ajustes.

<div class="moviles">

![Portada de Android con la búsqueda abierta](/capturas/android/11-buscar.png)

![Portada de Android con el menú + abierto](/capturas/android/12-nuevo.png)

</div>

<p class="pie">Izquierda: buscar entre sesiones. Derecha: el menú «+».</p>

::: info Idioma
La interfaz está en inglés por defecto. En escritorio puedes cambiarla a español en «Settings → General → Language». En este manual citamos los textos tal como aparecen en inglés.
:::

## Siguiente paso

[Instala Potion y arráncalo por primera vez](./instalacion).
