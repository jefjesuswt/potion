// Prueba a mano del navegador compartido (docs/features/browser.md) contra un hub en marcha:
// abre el navegador del proyecto, publica un artefacto como lo haría artifact_publish, lo abre,
// publica otra versión (la pestaña se recarga sola) y guarda un fotograma de cada paso.
//   bun scripts/browser-demo.ts ws://127.0.0.1:7317/ws ~/.potion/token /ruta/al/proyecto /carpeta/de/capturas
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HubClient } from "../src/client/hub-client.ts";

const [url, tokenFile, projectDir, outDir] = process.argv.slice(2);
if (!url || !tokenFile || !projectDir || !outDir) throw new Error("uso: browser-demo.ts <ws-url> <token-file> <projectDir> <outDir>");
mkdirSync(outDir, { recursive: true });
const client = await HubClient.connect(url);
await client.request("hello", { token: readFileSync(tokenFile, "utf8").trim() });

type Frame = { data: string; width: number; height: number };
const seen: { last: Frame | null } = { last: null };
client.onAny((m) => {
  if (m.type === "browser.frame") seen.last = m.payload as Frame;
});
const snap = async (name: string) => {
  seen.last = null;
  const until = Date.now() + 5_000;
  await Bun.sleep(1_200);
  while (!seen.last && Date.now() < until) await Bun.sleep(100);
  const f = seen.last as Frame | null;
  if (!f) return console.log(`${name}: sin fotograma`);
  writeFileSync(join(outDir, `${name}.jpg`), Buffer.from(f.data, "base64"));
  console.log(`${name}: ${f.width}x${f.height} → ${name}.jpg`);
};

const page = (version: number) =>
  `<!doctype html><title>Demo v${version}</title><style>body{font:24px system-ui;display:grid;place-items:center;height:100vh;margin:0;background:${version % 2 ? "#f4efe6" : "#e6f0f4"}}</style><h1>Artefacto de Potion · v${version}</h1><p id=t></p><script>document.getElementById("t").textContent = "fetch al hub: " + (typeof fetch);fetch("/health").then(()=>document.body.append(" ✗ pudo llamar al hub"),()=>document.body.append(" ✓ sin acceso al hub"))</script>`;
writeFileSync(join(projectDir, "demo.html"), page(1));

console.log(await client.request("browser.open", { projectDir }));
await client.request("browser.watch", { projectDir, width: 1024, height: 700 });
const v1 = (await client.request("artifact.publish", { projectDir, name: "demo", title: "Demo", entry: "demo.html" })) as { url: string };
console.log("publicado", v1.url);
await client.request("artifact.open", { projectDir, name: "demo" });
await snap("1-artefacto-v1");
writeFileSync(join(projectDir, "demo.html"), page(2));
await client.request("artifact.publish", { projectDir, name: "demo", entry: "demo.html" });
await snap("2-artefacto-v2-recargado");
console.log(await client.request("browser.open", { projectDir, start: false }));
client.close();
