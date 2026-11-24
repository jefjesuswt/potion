import { describe, expect, test } from "bun:test";
import { checkAndroidManifest, checkFeatureMap, checkFileSizes, isSourceFile, MAX_LINES, OVERSIZED } from "./invariants.ts";

const MANIFEST = `<manifest>
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" />
  <application android:networkSecurityConfig="@xml/network_security_config" />
</manifest>`;
const NET = `<network-security-config><base-config cleartextTrafficPermitted="true" /></network-security-config>`;

describe("invariantes del repo (capa 3)", () => {
  test("solo cuenta el código de producción", () => {
    expect(isSourceFile("hub/src/board/card-rules.ts")).toBe(true);
    expect(isSourceFile("app/ui/src/commonMain/kotlin/dev/potion/ui/app/PotionApp.kt")).toBe(true);
    expect(isSourceFile("hub/test/gates.test.ts")).toBe(false);
    expect(isSourceFile("app/ui/src/commonTest/kotlin/dev/potion/ui/UiLogicTest.kt")).toBe(false);
    expect(isSourceFile("app/desktopApp/src/test/kotlin/dev/potion/desktop/BoardDragTest.kt")).toBe(false);
    expect(isSourceFile("app/ui/build/generated/X.kt")).toBe(false);
  });

  test("un archivo nuevo no pasa de 300 líneas; los que ya pasaban no pueden crecer", () => {
    expect(checkFileSizes([{ path: "hub/src/x.ts", lines: MAX_LINES }])).toEqual([]);
    expect(checkFileSizes([{ path: "hub/src/x.ts", lines: MAX_LINES + 1 }])[0]!.message).toContain("Split it");
    const [old, max] = Object.entries(OVERSIZED)[0]!;
    expect(checkFileSizes([{ path: old, lines: max }])).toEqual([]);
    expect(checkFileSizes([{ path: old, lines: max + 1 }])[0]!.message).toContain("can't grow");
  });

  test("el manifest de Android conserva lo que necesita para llegar al hub", () => {
    expect(checkAndroidManifest(MANIFEST, NET)).toEqual([]);
    const noLan = checkAndroidManifest(MANIFEST.replace(/.*ACCESS_LOCAL_NETWORK.*\n/, ""), NET);
    expect(noLan.map((p) => p.message).join()).toContain("Android 17");
    expect(checkAndroidManifest(MANIFEST.replace(/ android:networkSecurityConfig="[^"]+"/, ""), NET)).toHaveLength(1);
    expect(checkAndroidManifest(MANIFEST, null)).toHaveLength(1);
    expect(checkAndroidManifest(MANIFEST, NET.replace("true", "false"))).toHaveLength(1);
  });

  test("UI nueva exige su feature map; editar la existente no", () => {
    const screen = { status: "A", path: "app/ui/src/commonMain/kotlin/dev/potion/ui/gates/GateRunCard.kt" };
    expect(checkFeatureMap([screen])[0]!.message).toContain("gates/GateRunCard.kt");
    expect(checkFeatureMap([{ ...screen, status: "?" }])).toHaveLength(1);
    expect(checkFeatureMap([screen, { status: "M", path: "docs/features/gates.md" }])).toEqual([]);
    expect(checkFeatureMap([screen, { status: "M", path: "docs/features/_template.md" }])).toHaveLength(1);
    expect(checkFeatureMap([{ ...screen, status: "M" }])).toEqual([]);
    expect(checkFeatureMap([{ status: "A", path: "app/ui/src/commonTest/kotlin/X.kt" }])).toEqual([]);
  });
});
