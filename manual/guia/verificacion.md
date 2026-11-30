# Verificación con agentes

Esta página es para quien **desarrolla Potion** (o usa sus agentes para desarrollar una app) y quiere que un agente demuestre que un cambio funciona en la app real, no que lo diga.

La idea viene de pstack, de Lauren Tan: **primero confianza, después paralelismo**. Antes de lanzar muchos agentes en paralelo, uno solo tiene que poder levantar la app, usarla como un usuario y traer evidencia. Por eso las tarjetas piden capturas, vídeos y un test que falla antes y pasa después, y el tablero no acepta un «ya está» sin pruebas.

## Las piezas

| Pieza | Para qué |
|---|---|
| **Feature maps** (`docs/features/<feature>.md`) | El contrato de cada pantalla: propósito, datos de prueba, **estados esperados** con su test tag y su texto. Sus tablas son las recetas de verificación. |
| **`verify-potion-desktop`** | Skill para manejar la app de escritorio como un usuario. |
| **`verify-potion-android`** | Skill para manejar la app Android en un emulador. |
| **`verify-feature`** | Skill que verifica una tarjeta contra su feature map y da PASS, FAIL o BLOCKED. |
| **`potion-ctl`** | CLI que habla con el puerto de control de la app de escritorio. |
| **pstack** (`skills/pstack/`) | Cuatro skills de Lauren Tan (MIT) que viajan con Potion. |

Los roles las conocen: el worker prueba su cambio con ellas y guarda la evidencia en `.potion/runs/<tarjeta>/`; el verificador las usa para dar su veredicto.

## Escritorio: `verify-potion-desktop` y `potion-ctl`

Para hacer clic en una app de escritorio, las herramientas habituales mueven el cursor real y roban el foco: el agente acaba usando **tu** pantalla. Potion lo evita con un **puerto de control**:

- Solo existe en builds con la feature `control` (`cargo build --features control`). **Nunca va en el paquete de release.**
- Con `--control <socket>`, la app abre un socket Unix privado (permisos 600) y atiende peticiones JSON: listar elementos por test tag, hacer clic, pasar el ratón, escribir, pulsar teclas, desplazar, esperar y leer texto.
- Los eventos se inyectan **dentro de la ventana**: no se mueve el cursor del sistema ni se roba el foco.
- **`potion-ctl`** es el CLI que habla con ese socket (o con `$POTION_CONTROL`), con salida JSON y errores que dicen qué hacer.

La skill lo junta todo en un ayudante:

```bash
D=skills/verify-potion-desktop/scripts/potion-desktop   # desde la raíz del repo
$D launch            # compila con control, hub aislado y app en una pantalla oculta
$D doctor            # ¿merece la pena manejarla? (salida 0 = sí)
$D ctl tree --visible
$D ctl click nav_menu_row
$D ctl wait settings_nav_Knowledge --timeout 8000
$D shot knowledge    # captura como evidencia
$D cleanup           # para la app y el hub de esta prueba; la evidencia se queda
```

- La app se abre en una **pantalla oculta**, no en la tuya.
- Arranca un **hub aislado** (puerto 7419) con su propia carpeta y las personas de ejemplo. No toca tu `~/.potion`.
- Se pulsa **por test tag**, nunca por coordenadas.

## Android: `verify-potion-android`

```bash
A=skills/verify-potion-android/scripts/potion-android
$A launch            # compila e instala la APK, hub aislado y emparejado por PIN
$A doctor
$A tap settings_nav_Knowledge
$A shot knowledge-after
$A record start; …; $A record stop flujo   # vídeo
$A cleanup
```

- Usa el emulador compartido (`emulator-5556`) con un bloqueo propio por prueba. Si está ocupado, espera; no arranca otro.
- Arranca un hub aislado (puerto 7418), hace `adb reverse` y empareja la app limpia con el PIN.
- Los test tags de Compose llegan a uiautomator como `resource-id`, así que se pulsa por tag.

## pstack

| Skill | Para qué |
|---|---|
| `create-verification-skill` | Generar skills como `verify-potion-*`: Launch, Doctor, Drive, Evidence y Cleanup, probadas de punta a punta. |
| `maintain-verification-skill` | Auditar esas skills contra la app real cuando la app cambia. Puede correr como [rutina](./rutinas-debates-evals#rutinas) diaria. |
| `correct` | Subir de capa un error que se repite: arquitectura, tipos, lint, test y, en último lugar, documentación. |
| `show-me-your-work` | El formato del `decisions.tsv` de cada tarjeta. |

Para que Claude Code las use fuera de Potion, enlázalas en tu carpeta de skills, por ejemplo:

```bash
ln -s "$PWD/skills/verify-potion-desktop" ~/.claude/skills/verify-potion-desktop
```

## Reglas de una buena prueba

- Recorre **el camino real del usuario**, no atajos internos.
- Captura **la acción y el estado** que deja, no solo la pantalla final.
- Comprueba **los efectos**: el archivo que escribió el hub, la tarjeta que se movió.
- Recorre **todos los estados** del feature map, no solo el fácil. Si uno no se puede alcanzar, es FAIL o BLOCKED con el motivo; nunca se rebaja la receta.
- Si el feature map no coincide con la app, es una deriva: `maintain-verification-skill` lo corrige.
- Anota cada decisión en `.potion/runs/<tarjeta>/decisions.tsv`.
- Con el equipo muy cargado, los tiempos no cuentan como evidencia: dilo en el veredicto.
