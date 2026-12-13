// J5 (tarjeta 5dd5275a): Ajustes contra docs/visual/compose/settings-*.png,
// teléfono 412×915 y tableta 800×1280, claro y oscuro, mismos datos que
// Compose (compose-settings.ts). La web abre un índice corto (ajustes.md S1):
// sus subpáginas, Learnings, Personas, el editor, emparejar y «Pair another
// device» no tienen captura Compose y van como evidencia de la tarjeta, junto
// con los recorridos que cambian datos (tema, memoria, permisos, learnings).
import { expect, test, type Page } from "@playwright/test";
import { COMBOS, DEVICES, shoot, startComposeHub, type ComposeHub, type Theme } from "./visual/compose-hub.ts";
import { USER_TEXT, seedSettings } from "./visual/compose-settings.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const RUN = new URL("../../.potion/runs/5dd5275a-8de9-4af4-9d79-d99dc9745e8b/", import.meta.url).pathname;
const NATIVE = "select, input[type=checkbox], input[type=radio]";

let hub: ComposeHub;
test.beforeAll(async () => {
  hub = await startComposeHub();
  seedSettings(hub.home);
});
test.afterAll(() => hub?.stop());

for (const { device, theme } of COMBOS) {
  test.describe(`${device} ${theme}`, () => {
    test.use({ deviceScaleFactor: DEVICES[device].scale, reducedMotion: "reduce" });
    test(`settings-${theme}-${device}`, async ({ page }) => {
      await shoot(page, hub, "/settings", "settings", theme, device, "settings_nav_learnings");
      for (const id of ["general", "chat", "notifications", "knowledge", "personas", "learnings", "hub"]) {
        await expect(page.getByTestId(`settings_nav_${id}`)).toBeVisible();
      }
      await expect(page.getByTestId("learnings_badge")).toHaveText("3 to review");
      await expect(page.locator(NATIVE)).toHaveCount(0);
    });
  });
}

const go = async (page: Page, path: string, theme: Theme, width = 412, height = 915): Promise<void> => {
  await page.setViewportSize({ width, height });
  const sep = path.includes("?") ? "&" : "?";
  await page.goto(`${hub.httpUrl}${path}${sep}token=${hub.token}&theme=${theme}`);
};
const snap = async (page: Page, name: string, fullPage = false): Promise<void> => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${RUN}${name}.png`, fullPage });
};

test.describe("settings subpages (evidence, no Compose pair)", () => {
  test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });

  test("general: theme applies at once and persists; reduce motion", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await page.addInitScript((t) => window.localStorage.setItem("potion_theme", t), theme);
      await go(page, "/settings/general", theme);
      await expect(page.getByTestId(`theme_choice_${theme}`)).toHaveAttribute("aria-checked", "true");
      await expect(page.locator(NATIVE)).toHaveCount(0);
      await snap(page, `settings-general-${theme}-phone`);
    }
    await page.getByTestId("theme_choice_light").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await page.evaluate(() => localStorage.getItem("potion_theme"))).toBe("light");
    await page.getByTestId("reduce_motion_toggle").click();
    await expect(page.getByTestId("reduce_motion_toggle")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "");
    await page.setViewportSize({ width: 800, height: 1280 });
    await snap(page, "settings-general-light-tablet");
  });

  test("knowledge: USER.md, memory bars and editing MEMORY.md", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await go(page, "/settings/knowledge", theme);
      await expect(page.getByTestId("knowledge_user_input")).toHaveValue(USER_TEXT);
      await expect(page.getByTestId("knowledge_user_count")).toHaveText(`${USER_TEXT.length}/1375`);
      await expect(page.getByTestId("save_user_btn")).toBeDisabled();
      await expect(page.getByTestId("knowledge_usage_kai")).toHaveText("15/2200");
      await expect(page.getByTestId("learnings_badge")).toHaveCount(0);
      await snap(page, `settings-knowledge-${theme}-phone`, true);
    }
    await page.getByTestId("knowledge_persona_rex").click();
    const input = page.getByTestId("knowledge_memory_input_rex");
    await expect(input).toHaveValue("- Mira el diff.");
    await input.fill("- Mira el diff.\n- Comenta en la tarjeta.");
    await snap(page, "settings-knowledge-edit-dark-phone");
    await page.getByTestId("knowledge_save_rex").click();
    await expect(page.getByTestId("knowledge_usage_rex")).toHaveText("40/2200");
    await expect.poll(() => readFileSync(join(hub.home, "personas/rex/memory/MEMORY.md"), "utf8")).toContain("Comenta en la tarjeta");
    await go(page, "/settings/knowledge", "dark", 800, 1280);
    await expect(page.getByTestId("knowledge_user_input")).toHaveValue(USER_TEXT);
    await snap(page, "settings-knowledge-dark-tablet", true);
  });

  test("hub, pair another device and unpair", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await go(page, "/settings/hub", theme);
      await expect(page.getByTestId("hub_status")).toHaveText("Connected");
      await snap(page, `settings-hub-${theme}-phone`);
      await page.getByTestId("pair_device_button").click();
      await expect(page.getByTestId("pair_device_pin")).toHaveText(/^\d{3} \d{3}$/);
      await expect(page.getByTestId("pair_device_countdown")).toContainText("Expires in");
      await snap(page, `pair-device-${theme}-phone`);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("pair_device_dialog")).toBeHidden();
    }
    await page.setViewportSize({ width: 800, height: 1280 });
    await page.getByTestId("pair_device_button").click();
    await snap(page, "pair-device-dark-tablet");
    await page.getByTestId("pair_device_close").click();
    await expect(page.getByTestId("pair_device_dialog")).toBeHidden();
    // Unpair (emparejar.md 6): vuelve la pantalla de emparejar y el token sale del cliente.
    await page.getByTestId("unpair_button").click();
    await expect(page.getByTestId("pair_screen")).toBeVisible();
    await expect(page.getByTestId("settings_section_hub")).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("potion_token"))).toBeNull();
    await page.reload();
    await expect(page.getByTestId("pair_screen")).toBeVisible();
  });

  test("chat: show agent messages is saved on the client", async ({ page }) => {
    await go(page, "/settings", "dark");
    await page.getByTestId("settings_nav_chat").click();
    const sw = page.getByTestId("show_agent_messages");
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await snap(page, "settings-chat-dark-phone");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    expect(await page.evaluate(() => localStorage.getItem("potion_show_agent_messages"))).toBe("1");
    await page.reload();
    await expect(page.getByTestId("show_agent_messages")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("screen_back").click();
    await expect(page.getByTestId("settings_index")).toBeVisible();
  });

  test("learnings: grouped, compaction notice, approve and reject", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await go(page, "/settings/learnings", theme);
      await expect(page.getByTestId("memory_proposal_group_kai").getByTestId(/^memory_proposal_mp-/)).toHaveCount(2);
      await expect(page.getByTestId("memory_proposal_group_ada").getByTestId(/^memory_proposal_mp-/)).toHaveCount(1);
      await expect(page.getByTestId("memory_proposal_replaces_mp-kai-2")).toContainText("Replaces 2 lines");
      await snap(page, `learnings-${theme}-phone`, true);
    }
    await page.getByTestId("memory_approve_mp-ada-1").click();
    await expect(page.getByTestId("memory_proposal_mp-ada-1")).toHaveCount(0);
    await expect.poll(() => readFileSync(join(hub.home, "personas/ada/memory/MEMORY.md"), "utf8")).toContain("Split cards by feature map");
    await page.getByTestId("memory_reject_mp-kai-1").click();
    await page.getByTestId("memory_reject_mp-kai-2").click();
    await expect(page.getByTestId("memory_proposals_empty")).toHaveText("No learnings to review");
    await expect(page.getByTestId("memory_reflect_run")).toBeVisible();
    await snap(page, "learnings-empty-dark-phone");
    await page.getByTestId("screen_back").click();
    await expect(page.getByTestId("settings_index")).toBeVisible();
    await expect(page.getByTestId("learnings_badge")).toHaveCount(0);
  });

  test("personas: card, editor with tool rules, save", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await go(page, "/settings/personas", theme);
      await expect(page.getByTestId("persona_card_ada")).toBeVisible();
      await snap(page, `personas-${theme}-phone`, true);
    }
    await page.getByTestId("persona_chip_kai").click();
    await expect(page.getByTestId("persona_card_kai")).toContainText("Worker");
    await page.getByTestId("persona_edit").click();
    await expect(page.getByTestId("persona_name")).toHaveValue("Kai");
    await expect(page.getByTestId("persona_reflect_toggle")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(NATIVE)).toHaveCount(0);
    await snap(page, "persona-editor-dark-phone");
    await expect(page.getByTestId("tool_rule_read")).toHaveAttribute("data-state", "allow");
    await expect(page.getByTestId("tool_rule_git_push")).toHaveAttribute("data-state", "deny");
    await expect(page.getByTestId("tool_rule_rm_rf")).toHaveAttribute("data-state", "deny");
    await expect(page.getByTestId("tool_rule_edit")).toHaveAttribute("data-state", "ask");
    await expect(page.getByTestId("tool_custom_0")).toContainText("✓ mcp__potion__board_get");
    await page.getByTestId("tool_rules").scrollIntoViewIfNeeded();
    await snap(page, "persona-editor-tools-dark-phone");
    await page.getByTestId("tool_rule_rm_rf_ask").click();
    await page.getByTestId("tool_custom_input").fill("Bash(npm test)");
    await page.getByTestId("tool_custom_allow").click();
    await expect(page.getByTestId("tool_custom_1")).toContainText("✓ Bash(npm test)");
    await expect(page.getByTestId("tool_custom_input")).toHaveValue("");
    await page.getByTestId("tool_custom_remove_0").click();
    await expect(page.getByTestId("tool_custom_0")).toContainText("✓ Bash(npm test)");
    await page.getByTestId("persona_save").click();
    await expect(page.getByTestId("persona_card_kai")).toBeVisible();
    const yaml = readFileSync(join(hub.home, "personas/kai/persona.yaml"), "utf8");
    expect(yaml).not.toContain("rm -rf");
    expect(yaml).toContain("Bash(npm test)");
    expect(yaml).not.toContain("mcp__potion__board_get");
    expect(yaml).toContain("git push");
    await go(page, "/settings/personas/new", "light");
    await expect(page.getByTestId("persona_save")).toBeDisabled();
    await page.getByTestId("persona_name").fill("Lía");
    await page.getByTestId("persona_tab_color").click();
    await page.getByTestId("persona_color_berry").click();
    await expect(page.getByTestId("persona_save")).toBeEnabled();
    await snap(page, "persona-new-light-phone");
    await go(page, "/settings/personas/vera", "dark", 800, 1280);
    await expect(page.getByTestId("persona_name")).toHaveValue("Vera");
    await snap(page, "persona-editor-dark-tablet");
  });

  test("pair screen: empty, wrong PIN and connecting", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.goto(`${hub.httpUrl}/?theme=${theme}`);
      await expect(page.getByTestId("pair_screen")).toBeVisible();
      await expect(page.locator(NATIVE)).toHaveCount(0);
      await snap(page, `pair-${theme}-phone`);
    }
    await page.getByTestId("pair_input").fill("000000");
    await page.getByTestId("pair_button").click();
    await expect(page.getByTestId("pair_error")).toContainText("Invalid or expired PIN");
    await snap(page, "pair-error-dark-phone");
    await page.setViewportSize({ width: 800, height: 1280 });
    await snap(page, "pair-error-dark-tablet");
  });
});
