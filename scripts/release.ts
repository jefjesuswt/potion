// Release de Potion. Todo se compila en esta máquina; GitHub solo guarda la tag y el paquete.
//   bun scripts/release.ts prepare   → pasa "Unreleased" del CHANGELOG a la versión de VERSION (luego, PR y merge)
//   bun scripts/release.ts build     → dist/potion-X.Y.Z-linux-x86_64.tar.gz (potion-gpui + potion-hub + install.sh)
//   bun scripts/release.ts publish   → build + tag vX.Y.Z + `gh release create` con las notas del CHANGELOG
import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHANGELOG, releaseChangelog, releaseNotes } from "./changelog.ts";
import { readVersion } from "./version.ts";

const ARCH: Record<string, string> = { x64: "x86_64", arm64: "aarch64" };

export function packageName(version: string, platform: string, arch: string): string {
  return `potion-${version}-${platform}-${ARCH[arch] ?? arch}`;
}

function run(cmd: string[], cwd = "."): string {
  console.log(`$ ${cmd.join(" ")}`);
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "inherit" });
  const out = p.stdout.toString();
  if (p.exitCode !== 0) throw new Error(`"${cmd.join(" ")}" failed (exit ${p.exitCode}).\n${out}`);
  return out.trim();
}

function prepare(version: string): void {
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync(CHANGELOG, releaseChangelog(readFileSync(CHANGELOG, "utf8"), version, date));
  console.log(`${CHANGELOG}: "Unreleased" → [${version}] - ${date}. Commit it, merge it, then: bun scripts/release.ts publish`);
}

const INSTALL_SH = `#!/bin/sh
# Instala Potion para este usuario: binarios en ~/.local/bin y entrada en el menú de aplicaciones.
set -e
dir=$(cd "$(dirname "$0")" && pwd)
bin="\${XDG_BIN_HOME:-$HOME/.local/bin}"
apps="\${XDG_DATA_HOME:-$HOME/.local/share}/applications"
icons="\${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"
mkdir -p "$bin" "$apps" "$icons"
install -m 755 "$dir/potion-gpui" "$dir/potion-hub" "$bin/"
install -m 644 "$dir/potion.png" "$icons/potion.png"
cat > "$apps/potion.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Potion
Exec=$bin/potion-gpui
Icon=potion
Categories=Development;
DESKTOP
echo "Potion instalado en $bin. El hub necesita 'claude' en tu PATH."
`;

function build(version: string): string {
  const name = packageName(version, process.platform, process.arch);
  const out = join("dist", name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  run(["cargo", "build", "--release"], "gpui");
  copyFileSync(join(process.env.CARGO_TARGET_DIR ?? "gpui/target", "release", "potion-gpui"), join(out, "potion-gpui"));
  run(["bun", "build", "--compile", "--minify", "src/main.ts", "--outfile", join("..", out, "potion-hub")], "hub");
  copyFileSync("design/icon/potion-icon-512.png", join(out, "potion.png"));
  writeFileSync(join(out, "install.sh"), INSTALL_SH);
  chmodSync(join(out, "install.sh"), 0o755);
  writeFileSync(join(out, "CHANGELOG.md"), readFileSync(CHANGELOG, "utf8"));
  const tarball = `${name}.tar.gz`;
  run(["tar", "-czf", tarball, name], "dist");
  writeFileSync(join("dist", `${tarball}.sha256`), `${run(["sha256sum", tarball], "dist")}\n`);
  console.log(`Paquete: dist/${tarball}`);
  return join("dist", tarball);
}

function publish(version: string): void {
  const tag = `v${version}`;
  const notes = releaseNotes(readFileSync(CHANGELOG, "utf8"), version);
  if (run(["git", "status", "--porcelain", "--untracked-files=no"])) throw new Error("The working tree has changes; commit them first.");
  if (run(["git", "rev-parse", "--abbrev-ref", "HEAD"]) !== "main") throw new Error("Publish from main.");
  if (run(["git", "tag", "--list", tag])) throw new Error(`Tag ${tag} already exists.`);
  const tarball = build(version);
  run(["git", "tag", "-a", tag, "-m", `Potion ${version}`]);
  run(["git", "push", "origin", tag]);
  run(["gh", "release", "create", tag, tarball, `${tarball}.sha256`, "--title", `Potion ${version}`, "--notes", notes]);
}

if (import.meta.main) {
  const [cmd] = process.argv.slice(2);
  const version = readVersion(".");
  try {
    if (cmd === "prepare") prepare(version);
    else if (cmd === "build") build(version);
    else if (cmd === "publish") publish(version);
    else throw new Error("Usage: bun scripts/release.ts prepare | build | publish");
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
