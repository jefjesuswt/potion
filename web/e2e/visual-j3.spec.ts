// J3 (tarjeta f22557cd): el chat contra docs/visual/compose/chat-*.png, en las
// mismas parejas que tiene Compose (pantalla, tema y dispositivo), con los
// mismos datos (chat-seed.ts). Sin POTION_VISUAL_UPDATE=1 las capturas van a
// .potion/runs/ (el gate no ensucia el árbol de trabajo).
import { expect, test } from "@playwright/test";
import { DEVICES, shoot, startComposeHub, type ComposeHub, type Device, type Theme } from "./visual/compose-hub.ts";
import { seedChat } from "./visual/chat-seed.ts";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedChat(hub.home);
});
test.afterAll(() => hub?.stop());

const PAIRS: Array<{ screen: string; session: string; wait: string; combos: Array<[Theme, Device]> }> = [
  { screen: "chat-tools", session: "s-commits", wait: "code_block", combos: [["light", "phone"], ["dark", "phone"], ["light", "tablet"], ["dark", "tablet"]] },
  { screen: "chat-streaming", session: "s-commits-live", wait: "thinking_row", combos: [["light", "phone"], ["dark", "tablet"]] },
  { screen: "chat-clarify", session: "s-verify", wait: "questions_card_qs-1", combos: [["light", "phone"], ["dark", "phone"], ["light", "tablet"], ["dark", "tablet"]] },
  { screen: "chat-agent-notice", session: "s-demo", wait: "agent_notice_row", combos: [["light", "phone"], ["dark", "phone"], ["light", "tablet"]] },
];

for (const p of PAIRS) {
  for (const [theme, device] of p.combos) {
    test.describe(`${p.screen} ${device} ${theme}`, () => {
      test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
      test(`${p.screen}-${theme}-${device}`, async ({ page }) => {
        await shoot(page, hub, `/session/${p.session}`, p.screen, theme, device, p.wait);
        // Nada de JSON crudo, controles nativos ni enlaces de texto.
        await expect(page.getByTestId("chat_feed")).not.toContainText('{"');
        await expect(page.locator("select")).toHaveCount(0);
        await expect(page.locator('input[type="checkbox"]:visible')).toHaveCount(0);
        await expect(page.getByTestId("chat_header")).toBeVisible();
        if (p.screen === "chat-tools") {
          await expect(page.getByTestId("tool_call").first()).toContainText("git log --oneline");
          await expect(page.getByTestId("code_block")).toContainText("cd9e21c");
          // El fin de turno normal no sale (task 57b0c70b): sin «Turn finished · $x».
          await expect(page.getByTestId("turn_end")).toHaveCount(0);
          await expect(page.getByTestId("composer_text")).toHaveAttribute("placeholder", /^Message \w+…$/);
          await expect(page.getByTestId("chat_state")).toHaveCount(0);
        }
        if (p.screen === "chat-clarify") {
          await expect(page.getByTestId("questions_card_qs-1")).toContainText("Vera has questions for you");
          await expect(page.getByTestId("tool_call")).toContainText("plataforma");
        }
        if (p.screen === "chat-agent-notice") {
          await expect(page.getByTestId("agent_notice_row").first()).toContainText("Ada replied →");
        }
      });
    });
  }
}

// Interacción (sin pareja): la herramienta se despliega con su salida, el modo
// es un menú propio y el ajuste de avisos de agentes, en Settings → Chat, persiste.
test.describe("interaction", () => {
  test.use({ deviceScaleFactor: 1, reducedMotion: "reduce" });
  test("tool output, mode menu and agent messages toggle", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${hub.httpUrl}/session/s-commits?token=${hub.token}&theme=light`);
    const tool = page.getByTestId("tool_call").first();
    await expect(tool.getByTestId("tool_call_output")).toBeHidden({ timeout: 15_000 });
    await tool.locator("summary").click();
    await expect(tool.getByTestId("tool_call_output")).toContainText("cd9e21c");
    await page.getByTestId("mode_label").click();
    await expect(page.getByTestId("mode_option_plan")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto(`${hub.httpUrl}/session/s-demo?token=${hub.token}&theme=light`);
    await expect(page.getByTestId("agent_notice_row").first()).toContainText("Ada replied →", { timeout: 15_000 });
    const setting = async () => {
      await page.goto(`${hub.httpUrl}/settings/chat`);
      await page.getByTestId("show_agent_messages").click();
      await page.goto(`${hub.httpUrl}/session/s-demo`);
    };
    await setting();
    await expect(page.getByTestId("agent_message")).toContainText("Implementa la tarjeta card-3", { timeout: 15_000 });
    await page.reload();
    await expect(page.getByTestId("agent_message")).toBeVisible({ timeout: 15_000 });
    await setting();
    await expect(page.getByTestId("agent_notice_row").first()).toContainText("Ada replied →", { timeout: 15_000 });
    await expect(page.getByTestId("agent_message")).toHaveCount(0);
  });
});

// FAIL de gum (J3): mini cards, input anidado sin JSON, sin franja de hilos
// sobre el compositor (van en el panel, visual-panel.spec.ts), y «Annotate» en una tarea del hub. Las
// capturas van a la carpeta de la tarjeta (sin pareja Compose).
const RUN = new URL("../../.potion/runs/f22557cd-f451-439d-b2c5-f645874e01b5/", import.meta.url).pathname;
test.describe("tools, threads and annotate", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    test(`mini cards, nested input, no thread strip (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width: 412, height: 915 });
      // Opt-in apagado (por si un test anterior lo encendió en este navegador).
      await page.addInitScript(() => window.localStorage.removeItem("potion_show_agent_messages"));
      await page.goto(`${hub.httpUrl}/session/s-tools?token=${hub.token}&theme=${theme}`);
      const cards = page.getByTestId("tool_card");
      await expect(cards).toHaveCount(2, { timeout: 15_000 });
      await expect(cards.nth(0)).toContainText("Moved a card to Review");
      await expect(cards.nth(0)).toContainText("Gates green");
      await expect(cards.nth(1)).toContainText("Delegated to an agent");
      await expect(cards.nth(1)).toContainText("Find the flaky test");
      // Grupo de 3 con el error de MultiEdit.
      const group = page.getByTestId("tool_group");
      await expect(group).toContainText("Ran 3 tools · Bash, Read, MultiEdit");
      await expect(group).toHaveAttribute("data-status", "error");
      // La fila del hilo de Ada sale una vez, en el feed; nada sobre el compositor (chat.md estado 22).
      await expect(page.getByText("Ada replied →")).toHaveCount(1);
      await expect(page.getByTestId("thread_strip")).toHaveCount(0);
      await page.screenshot({ path: `${RUN}tools-${theme}-phone.png` });
      // TodoWrite y MultiEdit desplegados: líneas legibles, nunca JSON.
      await page.getByTestId("tool_call").filter({ hasText: "TodoWrite" }).locator("summary").click();
      await group.locator("summary").first().click();
      await page.getByTestId("tool_call").filter({ hasText: "MultiEdit" }).locator("summary").click();
      await expect(page.getByTestId("tool_call_input").filter({ hasText: "content: Fix the header" })).toBeVisible();
      await expect(page.getByTestId("tool_call_input").filter({ hasText: "old_string: x" })).toBeVisible();
      await expect(page.getByTestId("chat_feed")).not.toContainText('{"');
      await expect(page.getByTestId("chat_feed")).not.toContainText('[{');
      await page.getByTestId("tool_call").filter({ hasText: "TodoWrite" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${RUN}tools-open-${theme}-phone.png` });
    });
  }

  test("annotate in a hub task opens the pending-hub notice", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${hub.httpUrl}/session/s-review?token=${hub.token}&theme=light`);
    await page.getByTestId("chat_more").click({ timeout: 15_000 });
    // «⋯» solo trae «Annotate»: el interruptor está en Settings → Chat.
    await expect(page.getByTestId("show_agent_messages")).toHaveCount(0);
    await page.getByTestId("thread_note_btn").click();
    await expect(page.getByTestId("thread_note_na")).toContainText("Annotating needs the hub change");
    // En tu propio chat no hay «⋯».
    await page.goto(`${hub.httpUrl}/session/s-demo?token=${hub.token}&theme=light`);
    await expect(page.getByTestId("open_agent_btn")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("chat_more")).toHaveCount(0);
  });
});
