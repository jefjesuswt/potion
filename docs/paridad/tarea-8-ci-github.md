# Tarea: CI en GitHub Actions con los mismos gates del harness

Repo Potion. Lee primero `CLAUDE.md` y `.potion/harness.json` (son los gates que el hub corre en las tarjetas).

## Objetivo
Cada pull request y cada push a `main` corre en GitHub Actions los **mismos gates** que `.potion/harness.json`, así el CI y el hub no se desincronizan:
- `invariants` (`bun scripts/invariants.ts && bun test scripts`, en la raíz);
- `hub typecheck` y `hub tests` (en `hub/`);
- `app tests` (Gradle, en `app/`);
- `gpui tests` (`cargo test`, en `gpui/`).

## Diseño
- `.github/workflows/gates.yml`, con un job por gate para que corran en paralelo y se vea cuál falla. Los nombres de los jobs son los nombres de los gates.
- Toolchains: Bun (`oven-sh/setup-bun`), JDK 21 (`actions/setup-java`, temurin), Rust stable (`dtolnay/rust-toolchain`) con caché (`Swatinem/rust-cache`), y caché de Gradle (`gradle/actions/setup-gradle`).
- **GPUI en Linux** necesita librerías del sistema para compilar (xkbcommon, wayland, x11, fontconfig, freetype, vulkan, etc.). Mira el `Cargo.toml` de `gpui/` y las dependencias de `gpui-kit`, e instala con `apt-get` lo necesario.
- **Android:** el gate `app tests` no compila Android (`:shared:desktopTest :ui:desktopTest :desktopApp:test`), así que no hace falta el SDK. Si algún módulo de Gradle lo exige al configurar, usa `android-actions/setup-android`.
- `bun install --frozen-lockfile` en `hub/` antes de los gates del hub.
- **Para que no diverjan:** un script `scripts/harness-matches-ci.ts` (con su test en `scripts/`) que compruebe que cada gate de `.potion/harness.json` tiene un job con su mismo `run` y `cwd` en `gates.yml`. Ese script se añade dentro del gate `invariants`.

## Reglas
- No toques el código de `hub/src`, `app/` ni `gpui/src`.
- No hagas commits ni cambies de rama.
- No lances la app ni el emulador.
- Valida el YAML localmente; si está instalado, usa `actionlint`. No hace falta poder ejecutar Actions.

## Hecho cuando
1. Existe `gates.yml` y `bun scripts/invariants.ts && bun test scripts` pasa, incluido el test nuevo.
2. Resumen corto al final: archivos, decisiones (sobre todo los paquetes de apt para GPUI) y riesgos conocidos.
