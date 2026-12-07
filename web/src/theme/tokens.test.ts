// Los tokens son los de PotionColors.kt: si cambian allá, cambian acá.
import { describe, expect, test } from "bun:test";
import { Dark, Light, resolveTheme } from "./tokens.ts";

describe("theme tokens", () => {
  test("light/dark exactos de PotionColors.kt", () => {
    expect(Light.bg).toBe("#F3F4F6");
    expect(Light.primary).toBe("#0E0F12");
    expect(Dark.bg).toBe("#0B0C0E");
    expect(Dark.primary).toBe("#F1F2F4");
    expect(Light.warnFill).toBe(Dark.warnFill);
  });

  test("system sigue al SO y lo guardado manda", () => {
    expect(resolveTheme(null, true).tokens.isDark).toBe(true);
    expect(resolveTheme(null, false).tokens.isDark).toBe(false);
    expect(resolveTheme("light", true).tokens.isDark).toBe(false);
  });
});
