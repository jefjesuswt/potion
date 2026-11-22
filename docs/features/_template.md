# Feature: <nombre>

> Copia este archivo como `docs/features/<feature>.md`. Lo usan los verificadores (skill `verify-feature`).

## Propósito
Una o dos frases: qué problema resuelve para el usuario.

## Archivos
- `app/…/<Pantalla>.kt` — pantalla
- `app/…/<ViewModel>.kt` — estado
- tests: `…/<Nombre>Test.kt`

## Datos de prueba
- Cuenta: `test@example.invalid` / (contraseña en el seed del proyecto, no aquí)
- Estado inicial: …

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Vacío | Abrir la pantalla sin datos | `empty_state`, texto "…" |
| 2 | Cargando | … | `loading` |
| 3 | Normal | … | … |
| 4 | Error | Sin red | `error_banner`, botón "Reintentar" |

## Fuera de alcance
Lo que esta feature no cubre (para no verificarlo de más).
