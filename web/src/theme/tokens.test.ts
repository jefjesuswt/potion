// Los tokens son los de PotionColors.kt: si cambian allá, cambian acá.
import { describe, expect, test } from "bun:test";
import { Dark, Light, applyTheme, resolveTheme } from "./tokens.ts";

describe("theme tokens", () => {
  test("light/dark exactos de PotionColors.kt", () => {
    expect(Light.bg).toBe("#F3F4F6");
    expect(Light.primary).toBe("#0E0F12");
    expect(Dark.bg).toBe("#0B0C0E");
    expect(Dark.primary).toBe("#F1F2F4");
    expect(Light.warnFill).toBe(Dark.warnFill);
  });

  test("guide aliases: primary hover, scrim and own bubble", () => {
    expect(Light.primaryHover).not.toBe(Light.primary);
    expect(Dark.primaryHover).not.toBe(Dark.primary);
    expect(Light.bubbleMe).toBe("#17181B");
    expect(Dark.bubbleMe).toBe("#313337");
    expect(Light.scrim).toContain("0.38");
    expect(Dark.scrim).toContain("0.55");
  });

  test("applyTheme publishes --potion-* and guide aliases", () => {
    const store = new Map<string, string>();
    const el = {
      dataset: {} as Record<string, string>,
      style: { setProperty: (k: string, v: string) => store.set(k, v), getPropertyValue: (k: string) => store.get(k) ?? "" },
    } as unknown as HTMLElement;
    applyTheme(el, Light);
    expect(el.style.getPropertyValue("--potion-bg")).toBe(Light.bg);
    expect(el.style.getPropertyValue("--bg")).toBe(Light.bg);
    expect(el.style.getPropertyValue("--potion-bubble-me")).toBe(Light.bubbleMe);
    expect(el.style.getPropertyValue("--potion-r-lg")).toBe("20px");
    expect(el.style.getPropertyValue("--potion-dur")).toBe("180ms");
  });

  test("system follows the OS and the saved value wins", () => {
    expect(resolveTheme(null, true).tokens.isDark).toBe(true);
    expect(resolveTheme(null, false).tokens.isDark).toBe(false);
    expect(resolveTheme("light", true).tokens.isDark).toBe(false);
  });
});
