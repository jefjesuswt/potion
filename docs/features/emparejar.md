# Feature: Emparejar (web)

> Lo usan los verificadores (skill `verify-feature`). Web única (0054): solo web, sin pantallas nuevas en `app/ui` ni `gpui/` (puente Android 1.5 fuera de alcance). Lo usa el móvil abriendo la web servida por el hub.

## Propósito

Que abrir la web sin token emparejado no sea un callejón («No hub paired»): se pega el token, se valida contra el hub y queda guardado; `?token=` se guarda y se limpia de la URL.

### Primera vez en la app Android (APK)

La app Android todavía empieza en un emparejamiento nativo mínimo (Compose, `app/ui/.../pairing/PairingScreen.kt`) antes de abrir la web en la `WebView`:

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| A1 | Permiso de red local | Primer arranque en Android 17 | Diálogo del sistema «Allow Potion to find, connect to…» con «Allow»; al tocarlo sale la pantalla de emparejar |
| A2 | Emparejar nativo | URL del hub (`ws://…`) y PIN de 6 dígitos de `pairing.info` (o token) | `pairing_url`, `pairing_secret`, botón `pairing_connect` (y «Scan QR»); al conectar carga la home web (`Open board`), no la home Compose con «Settings». En el emulador, `adb reverse tcp:<puerto> tcp:<puerto>` y `ws://127.0.0.1:<puerto>/ws` |

Nota: en esta app la home web no muestra el texto «Settings»; el acceso a Ajustes es el icono de cuenta de la cabecera.

## Archivos

- Web: `web/src/pairing/PairScreen.tsx` (pantalla), `web/src/pairing/PairDevice.tsx` (diálogo «Pair another device» como PairDeviceDialog.kt: URL + PIN con «Copy» + cuenta atrás, sin QR; Escape cierra), `web/src/pairing/pairing.css`, `web/src/pairing/query-token.ts` (extraer/limpiar `?token=`), `web/src/settings/Settings.tsx` (índice + Hub con Unpair y «Pair another device»).
- Arranque: `web/src/main.tsx` (guarda `?token=` con `bridge().set_token` y lo quita con `history.replaceState`).
- Cliente: `web/src/client/hub.ts` (`setToken`, sin tocar el protocolo).
- Puente: `web/src/bridge/types.ts` + `web/src/bridge/stub.ts` (`clear_token`, opcional para no romper puentes viejos).
- PIN: `web/src/pairing/token-store.ts` (`isPinLike`, `exchangePin`: POST `/pair` al mismo origen, hub `hub/src/pairing/pairing-pin.ts`; el token resultante pasa por validar-antes-de-guardar).
- Tests: `web/src/pairing/*.test.ts(x)`, `web/e2e/pair.spec.ts`.

## Datos de prueba

- Hub de prueba de Playwright (POTION_HOME temporal, como `e2e/smoke.spec.ts`): token real del `token` generado.
- Token malo: `token-malo-e2e` (cualquiera no emitido por el hub).
- PIN bueno: el que devuelve `pairing.info` por WS con el token (un solo uso, caduca en 5 min); PIN malo: `000000` (sin PINs activos es inválido seguro).

## Estados esperados

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin token | Abrir la web sin token guardado ni `?token=` | `pair_screen` con `pair_input` (campo del token) y `pair_button` («Pair»); no se ve la app (`session_list` oculta) |
| 2 | Token malo | Pegar `token-malo-e2e` y pulsar «Pair» | `pair_error` con «Token rejected» (o «Invalid token»); sigue `pair_screen`; el malo NO se guarda: al recargar sale `pair_screen` sin error (no pisa el bueno) |
| 3 | Emparejar | Pegar el token bueno y pulsar «Pair» | Botón desactivado + «Connecting…» (`busy`) hasta conectar; luego `app_shell` + `session_list`; `connection_status` oculto; `pair_screen` oculto (sin flash de app vacía) |
| 4 | Recarga | Recargar tras el estado 3 | Sigue conectado: `session_list` visible, sin `pair_screen` (token guardado en el cliente) |
| 5 | `?token=` | Abrir `/​?token=<bueno>` | Conecta (estado 3) y la URL ya no contiene `token=` (ni el valor); con `?token=<malo>` no se guarda y sale `pair_screen` con error, URL limpia igual |
| 6 | Unpair | Ajustes → Hub → «Unpair» | `settings_index` con `settings_nav_hub`; `settings_section_hub` con la fila Address (`hub_status` «Connected»/«Offline») y `unpair_button` («Unpair»); al pulsar vuelve `pair_screen` y el token desaparece del cliente |
| 7 | PIN malo | Pegar 6 dígitos no emitidos y pulsar «Pair» | `pair_error` con el mensaje del hub («Invalid or expired PIN.»); sigue `pair_screen`; no se guarda nada |
| 8 | PIN bueno | Pegar el PIN de `pairing.info` y pulsar «Pair» | Se cambia por el token (POST `/pair`) y conecta (estado 3): `session_list` visible, `pair_screen` oculta |
| 9 | Pair another device | Ajustes → Hub → fila «Pair another device», botón `pair_device_button` («Show PIN») | `pair_device_dialog` con `pair_device_url` (WebSocket), `pair_device_pin` (6 dígitos), `pair_device_countdown` («Expires in m:ss») y `pair_device_new_pin` («New PIN», genera otro); «Done» (`pair_device_close`) cierra; sin QR |

## Textos

| en | es |
|---|---|
| Pair with hub | Emparejar con el hub |
| Enter the 6-digit PIN or paste the hub token | Introduce el PIN de 6 dígitos o pega el token del hub |
| 6-digit PIN or token | PIN de 6 dígitos o token |
| Pair | Emparejar |
| Show PIN | Ver PIN |
| Copy · {label} copied | Copiar · {label} copiado |
| Pair another device | Emparejar otro dispositivo |
| On the new device, open this hub page and enter the WebSocket URL and 6-digit PIN. | En el dispositivo nuevo, abre esta página del hub e introduce la URL WebSocket y el PIN de 6 dígitos. |
| WebSocket | WebSocket |
| PIN (5 min) | PIN (5 min) |
| Expires in m:ss | Caduca en m:ss |
| Expired — generate a new PIN. | Caducado — genera un PIN nuevo. |
| New PIN | PIN nuevo |
| Done | Listo |
| Generating pairing code… | Generando código de emparejado… |
| Token rejected | Token rechazado (no autorizado) |
| Invalid token, try again | Token inválido, inténtalo de nuevo |
| Invalid or expired PIN. | PIN inválido o caducado. |
| Too many attempts. Generate a new PIN. | Demasiados intentos. Genera un PIN nuevo. |
| Paste a token first | Pega primero un token |
| Connecting… | Conectando… |
| Unpair | Desemparejar |
| Settings | Ajustes |

## Fuera de alcance

- QR y puente de Android (1.5); la web no enseña QR (sin cámara): solo URL + PIN.
- Las galerías de dev `/kit` y `/requests`: no usan el hub y se ven también sin emparejar (sus e2e levantan `vite dev` sin token).
- El contenido de cada sección de Ajustes (lo cubren sus mapas: `conocimiento.md`, `memoria-reflect.md`, `notificaciones.md`, `actualizar.md`).
