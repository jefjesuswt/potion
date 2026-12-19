// Permisos de una sesión delegada (tarea bb026f61, tarjeta-de-peticion.md
// estados 3 y 4): Rex, lanzado por Kai, espera un permiso. Desde la fila
// «Waiting for you» de Agent sessions un toque abre el hilo con Allow / Deny; el
// chat de Kai también lo enseña. Los permisos pendientes viven en la memoria
// del hub (no hay runtime en el hub de prueba): se contestan en el WebSocket.
import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { COMBOS, DEVICES, startComposeHub, type ComposeHub } from "./visual/compose-hub.ts";

const RUN = new URL("../../.potion/runs/bb026f61-1a3a-4e45-a7bb-d34642784787/", import.meta.url).pathname;
const CHILD = "s-task";
const PARENT = "s-commits";
const REQUEST = {
  requestId: "perm-rex",
  sessionId: CHILD,
  personaId: "rex",
  toolName: "Bash",
  displayName: "Bash",
  description: "List pending permissions",
  inputSummary: "Bash · sqlite3 -readonly ~/.potion/hub.sqlite \"select status from permissions\"",
  canRemember: true,
  createdAt: Date.now(),
};

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  const sql = `UPDATE sessions SET state = 'waiting_permission', title = 'Check the permissions table' WHERE id = '${CHILD}';`;
  const r = spawnSync("sqlite3", [join(hub.home, "hub.sqlite"), sql], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`sqlite: ${r.stderr}`);
  mkdirSync(RUN, { recursive: true });
});
test.afterAll(() => hub?.stop());

/** Un permiso pendiente de Rex; `permission.respond` lo resuelve como el hub. Devuelve las respuestas enviadas. */
async function pendingPermission(page: Page): Promise<Array<{ requestId: string; decision: string; remember?: boolean }>> {
  const sent: Array<{ requestId: string; decision: string; remember?: boolean }> = [];
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { type: string; id: string; payload?: { requestId: string; decision: string; remember?: boolean } };
      const ack = (result: unknown) => ws.send(JSON.stringify({ type: "ack", ts: Date.now(), payload: { replyTo: m.id, result } }));
      if (m.type === "permissions.list") return ack(sent.length ? [] : [REQUEST]);
      if (m.type === "permission.respond" && m.payload) {
        sent.push(m.payload);
        ack(true);
        ws.send(JSON.stringify({ type: "permission.resolved", ts: Date.now(), payload: { requestId: m.payload.requestId, decision: m.payload.decision } }));
        return;
      }
      server.send(raw);
    });
  });
  return sent;
}

async function go(page: Page, path: string, theme: string): Promise<void> {
  await page.goto(`${hub.httpUrl}${path}?token=${hub.token}&theme=${theme}`);
}

test.describe("phone", () => {
  test.use({ deviceScaleFactor: DEVICES.phone.scale, reducedMotion: "reduce" });

  test("from «Waiting for you» one tap opens the thread with Allow / Deny, and Allow answers it", async ({ page }) => {
    await page.setViewportSize(DEVICES.phone);
    const sent = await pendingPermission(page);
    await go(page, "/agent-sessions", "light");
    const row = page.getByTestId(`agent_session_row_${CHILD}`);
    await expect(row).toContainText("Waiting for you", { timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(RUN, "1-agent-sessions-waiting-light-phone.png") });

    await row.click();
    await expect(page.getByTestId("thread_view")).toBeVisible();
    const card = page.getByTestId("permission_card_perm-rex");
    await expect(card).toBeInViewport();
    await expect(card).toContainText("Rex wants to use Bash");
    await expect(card.getByTestId("perm_command")).toContainText("sqlite3 -readonly");
    await expect(card.getByRole("button", { name: "Allow" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Always" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Deny" })).toBeVisible();
    await page.screenshot({ path: join(RUN, "2-thread-permission-light-phone.png") });

    await card.getByRole("button", { name: "Allow" }).click();
    await expect(card).toBeHidden();
    expect(sent).toEqual([{ requestId: "perm-rex", decision: "allow", remember: false }]);
    await page.screenshot({ path: join(RUN, "3-thread-allowed-light-phone.png") });
  });

  test("the chat that launched the agent shows its permission, says in which thread, and Deny answers it", async ({ page }) => {
    await page.setViewportSize(DEVICES.phone);
    const sent = await pendingPermission(page);
    await go(page, `/session/${PARENT}`, "dark");
    const card = page.getByTestId("permission_card_perm-rex");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card).toContainText("Rex wants to use Bash");
    await expect(card).toContainText("In Check the permissions table");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(RUN, "4-parent-chat-permission-dark-phone.png") });

    await card.getByRole("button", { name: "Deny" }).click();
    await expect(card).toBeHidden();
    expect(sent).toEqual([{ requestId: "perm-rex", decision: "deny", remember: false }]);
  });

  test("a chat without agent threads does not show other sessions' permissions", async ({ page }) => {
    await page.setViewportSize(DEVICES.phone);
    await pendingPermission(page);
    await go(page, "/session/s-demo", "light");
    await expect(page.getByTestId("chat_view")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("agent_text").first()).toBeVisible();
    await expect(page.getByTestId("permission_card_perm-rex")).toHaveCount(0);
  });
});

for (const { theme, device } of COMBOS) {
  test.describe(`${theme} ${device}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`thread permission ${theme} ${device}`, async ({ page }) => {
      await page.setViewportSize(DEVICES[device]);
      await pendingPermission(page);
      await go(page, `/session/${CHILD}`, theme);
      await expect(page.getByTestId("permission_card_perm-rex")).toBeInViewport({ timeout: 15_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(RUN, `thread-permission-${theme}-${device}.png`) });
    });
  });
}
