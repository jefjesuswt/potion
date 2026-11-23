// Siembra un tablero de ejemplo (el escenario de protocol/examples/board.json) en un hub en marcha.
//   bun scripts/seed-board.ts <ws-url> <token> <projectDir> <imagen.png>
// Lo usa app/scripts/e2e-board.sh. Escribe la evidencia en <projectDir>/.potion/runs/.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { HubClient } from "../src/client/hub-client.ts";
import type { Card, CardStatus } from "../src/protocol/index.ts";

const [url, token, projectDir, image] = process.argv.slice(2);
if (!url || !token || !projectDir || !image) throw new Error("uso: seed-board.ts <ws-url> <token> <projectDir> <imagen.png>");

const runs = join(projectDir, ".potion", "runs");
mkdirSync(runs, { recursive: true });
copyFileSync(resolve(image), join(runs, "login-after.png"));
writeFileSync(join(runs, "login-flow.mp4"), Buffer.alloc(64 * 1024, 7)); // basta para probar Range; no es un video real
writeFileSync(
  join(runs, "decisions.tsv"),
  "hora\tfase\tdecisión\tmotivo\tresultado\n12:02\tPlan\tDividir la fase 2\tDos worktrees evitan conflictos\tHecho\n12:15\tVerificación\tFAIL en el drawer\tÁmbar sin forma no se distingue en oscuro\tFAIL\n",
);
writeFileSync(join(runs, "LoginViewModelTest.txt"), "LoginViewModelTest > loginOk PASSED\nLoginViewModelTest > loginWrongPassword PASSED\n\n2 tests, 0 failures\n");

const hub = await HubClient.connect(url);
await hub.request("hello", { token });
const req = async (type: Parameters<HubClient["request"]>[0], payload: Record<string, unknown>) => (await hub.request(type, payload)) as Card;
const card = (title: string, body = "", feature?: string) => req("card.create", { projectDir, title, body, feature });
const walk = async (c: Card, to: CardStatus[]) => {
  for (const s of to) c = await req("card.move", { cardId: c.id, to: s });
  return c;
};
const attach = async (c: Card, file: string, kind: string) => (await req("evidence.attach", { cardId: c.id, path: join(runs, file), kind })).evidence.at(-1)!.id;

await card("Notificaciones push con acciones", "Decidir ntfy o FCM (SPEC §14).");

const settings = await walk(await card("Pantalla de ajustes", "", "settings"), ["ready"]);
await req("card.assign", { cardId: settings.id, assignees: ["kai"] });

const login = await walk(await card("Pantalla de login", "", "login"), ["ready", "in_progress"]);
await req("card.assign", { cardId: login.id, assignees: ["kai"] });
await req("card.comment", { cardId: login.id, text: "Usa el TextField compartido, no crees otro" });

let drawer = await walk(await card("Drawer de personas", "La fila de una persona esperando permiso tiene que verse en tema oscuro.", "drawer"), ["ready", "in_progress"]);
await req("card.assign", { cardId: drawer.id, assignees: ["kai", "vera"] });
const shot = await attach(drawer, "login-after.png", "screenshot");
await attach(drawer, "login-flow.mp4", "video");
await attach(drawer, "decisions.tsv", "log");
await req("verdict.submit", { cardId: drawer.id, verdict: "FAIL", reason: "El estado 'esperando permiso' no se distingue en modo oscuro", evidenceIds: [shot] });
drawer = await walk(drawer, ["review"]);

const vm = await walk(await card("ViewModel del login", "", "login"), ["ready", "in_progress", "review"]);
await req("verdict.submit", { cardId: vm.id, verdict: "PASS", reason: "Tests en verde antes y después del cambio", evidenceIds: [await attach(vm, "LoginViewModelTest.txt", "test")] });

const qr = await walk(await card("Emparejamiento por QR", "", "pairing"), ["ready", "in_progress", "review"]);
await req("verdict.submit", { cardId: qr.id, verdict: "PASS", reason: "Verificado en el emulador", evidenceIds: [await attach(qr, "login-after.png", "screenshot")] });
await walk(qr, ["done"]);

const chat = await walk(await card("Verificar chat en el emulador", "", "chat"), ["ready"]);
await req("card.assign", { cardId: chat.id, assignees: ["vera"] });
await req("card.move", { cardId: chat.id, to: "blocked", reason: "kvm-turn: el emulador está ocupado por otra sesión" });

console.log(`tablero sembrado en ${projectDir}`);
hub.close();
