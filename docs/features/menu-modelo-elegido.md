# Feature: el menú de modelos se abre en el modelo elegido

## Propósito
Las personas de opencode tienen decenas de modelos. Al abrir el menú de modelos del pie del compositor, la lista empieza arriba y el modelo elegido puede quedar fuera de la vista. Debe abrirse ya desplazada hasta el elegido, que se ve marcado sin tener que bajar.

## Archivos
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ComposerMenus.kt` — `ComposerMenu` (el popup y su scroll) y `MenuOption`.
- `app/ui/src/commonMain/kotlin/dev/potion/ui/chat/ComposerFooter.kt` — `ModelPicker`, que llena el menú (esfuerzo arriba, modelos por proveedor) con `ModelMenuOptions` (`components/ModelMenu.kt`).
- `gpui/src/ui/chat/model_menu.rs` — `ModelPickerState`, menú de modelos/esfuerzo/modo y scroll inicial al modelo elegido.
- `gpui/src/ui/chat/model_labels.rs` — agrupación por proveedor y etiquetas del pie del compositor.
- tests: `app/desktopApp/src/test/kotlin/dev/potion/desktop/ComposerTest.kt`, `gpui/src/ui/chat/model_menu_test.rs`.

## Datos de prueba
- Hub de demo en `127.0.0.1:7393` con la persona **Nova** (`runtime: opencode`), que tiene unos 40 modelos de opencode.
- Teléfono: Pixel por Wi‑Fi, `ANDROID_SERIAL=adb-45210DLAQ001M5-akXH5s._adb-tls-connect._tcp`, con `adb reverse tcp:7393 tcp:7393`. La app es `dev.potion`. No lo desbloquees ni cambies ajustes: si está bloqueado, bloquea la tarjeta con ese motivo.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse |
|---|---|---|---|
| 1 | Elegido arriba | Nova con un modelo de los primeros, abrir el menú ("Model and effort") | La lista empieza arriba, como hoy |
| 2 | Elegido abajo | Elegir un modelo del final de la lista, cerrar y volver a abrir el menú | El menú se abre desplazado: el elegido, con su marca, se ve entero sin bajar |
| 3 | Claude | Una persona de Claude (pocos modelos) | Sin cambios: todo cabe y no se desplaza |

## Cómo compilar y probar
- Desde `app/`: `export JAVA_TOOL_OPTIONS='-Djdk.net.unixdomain.tmpdir=C:\Users\iGemas_D03\.gradle\tmp'` y luego `./gradlew :desktopApp:test --tests '*ComposerTest*'` y `./gradlew :androidApp:assembleDebug`. Al terminar, `./gradlew --stop`.
- APK: `app/androidApp/build/outputs/apk/debug/androidApp-debug.apk`.
- Teléfono y evidencia: `skills/verify-potion-android/SKILL.md` (antes `control-android`) (`scripts/android.sh`: `screenshot`, `record-start`/`record-stop`, `ui-dump`, `tap`). En el volcado de UI, el botón del menú tiene la descripción "Model and effort".

## Evidencia que se espera
- Un test que falla antes del cambio y pasa después (log del test).
- Un video en el teléfono: abrir el menú con un modelo del final elegido, y que se vea marcado al abrirse.
- Capturas de los estados 1 y 2.

## Fuera de alcance
- Cambiar el orden o la agrupación de los modelos.
- El menú de esfuerzo y el de modo.
