// J3 (tarjeta f22557cd): el chat contra docs/visual/compose/chat-*.png, en las
// mismas parejas que tiene Compose (pantalla, tema y dispositivo), con los
// mismos datos (chat-seed.ts). Sin VISUAL_UPDATE=1 las capturas van a
// test-results/ (el gate no ensucia el árbol de trabajo).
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
  { screen: "chat-tools", session: "s-commits", wait: "turn_end", combos: [["light", "phone"], ["dark", "phone"], ["light", "tablet"], ["dark", "tablet"]] },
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
          await expect(page.getByTestId("turn_end").first()).toContainText("Turn finished · $0.01");
          await expect(page.getByTestId("composer_text")).toHaveAttribute("placeholder", "Message to resume the session…");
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
