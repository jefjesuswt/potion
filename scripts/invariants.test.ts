import { describe, expect, test } from "bun:test";
import {
  checkAndroidManifest,
  checkE2eHubIsolation,
  checkEntryIcons,
  checkFeatureMap,
  checkFeatureMapDocs,
  checkFileSizes,
  checkImports,
  IMPORT_RULES,
  isSourceFile,
  MAX_LINES,
} from "./invariants.ts";

const rule = (id: string) => IMPORT_RULES.find((r) => r.id === id)!;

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
    expect(isSourceFile("gpui/src/views/board.rs")).toBe(true);
    expect(isSourceFile("desktop-gpui/src/app.rs")).toBe(true);
    expect(isSourceFile("hub/test/gates.test.ts")).toBe(false);
    expect(isSourceFile("app/ui/src/commonTest/kotlin/dev/potion/ui/UiLogicTest.kt")).toBe(false);
    expect(isSourceFile("app/desktopApp/src/test/kotlin/dev/potion/desktop/BoardDragTest.kt")).toBe(false);
    expect(isSourceFile("app/ui/build/generated/X.kt")).toBe(false);
    expect(isSourceFile("gpui/src/views/board_test.rs")).toBe(false);
    expect(isSourceFile("gpui/target/debug/build/x.rs")).toBe(false);
  });

  test("ningún archivo de producción pasa de 300 líneas (sin excepciones)", () => {
    expect(checkFileSizes([{ path: "hub/src/x.ts", lines: MAX_LINES }])).toEqual([]);
    expect(checkFileSizes([{ path: "hub/src/x.ts", lines: MAX_LINES + 1 }])[0]!.message).toContain("Split it");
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

    const gpuiView = { status: "A", path: "gpui/src/views/routines.rs" };
    expect(checkFeatureMap([gpuiView])[0]!.message).toContain("views/routines.rs");
    expect(checkFeatureMap([gpuiView, { status: "A", path: "docs/features/rutinas.md" }])).toEqual([]);
  });

  test("con la feature de la tarjeta (POTION_CARD_FEATURE), tiene que tocarse ese feature map y no otro", () => {
    const screen = { status: "A", path: "gpui/src/ui/routines.rs" };
    expect(checkFeatureMap([screen, { status: "M", path: "docs/features/gates.md" }], "rutinas")[0]!.message).toContain("docs/features/rutinas.md");
    expect(checkFeatureMap([screen, { status: "M", path: "docs/features/rutinas.md" }], "rutinas")).toEqual([]);
    expect(checkFeatureMap([{ ...screen, status: "M" }], "rutinas")).toEqual([]);
  });

  test("cada feature map declara Propósito y al menos un estado en Estados esperados", () => {
    const valid = `# Feature: demo\n\n## Propósito\nAlgo útil.\n\n## Estados esperados\n| # | Estado | Cómo llegar | Qué debe verse |\n|---|---|---|---|\n| 1 | Vacío | Abrir | \`empty\` |\n`;
    expect(checkFeatureMapDocs([{ path: "docs/features/demo.md", content: valid }])).toEqual([]);
    expect(checkFeatureMapDocs([{ path: "docs/features/_template.md", content: "" }])).toEqual([]);

    const noPurpose = valid.replace("## Propósito\nAlgo útil.\n\n", "");
    expect(checkFeatureMapDocs([{ path: "docs/features/demo.md", content: noPurpose }])[0]!.rule).toBe("feature-map-doc");

    const noStates = `# Feature: demo\n\n## Propósito\nAlgo útil.\n`;
    expect(checkFeatureMapDocs([{ path: "docs/features/demo.md", content: noStates }])[0]!.rule).toBe("feature-map-doc");

    const emptyTable = `# Feature: demo\n\n## Propósito\nAlgo útil.\n\n## Estados esperados\n| # | Estado |\n|---|---|\n\n## Fuera de alcance\nNada.\n`;
    expect(checkFeatureMapDocs([{ path: "docs/features/demo.md", content: emptyTable }])[0]!.rule).toBe("feature-map-doc");
  });

  test("Kotlin shared no importa dev.potion.ui.", () => {
    const r = rule("kotlin-shared-no-ui");
    const ok = {
      path: "app/shared/src/commonMain/kotlin/dev/potion/shared/Client.kt",
      content: "package dev.potion.shared\n// dev.potion.ui.Theme\nimport dev.potion.shared.protocol.Card\n",
    };
    const bad = {
      path: "app/shared/src/commonMain/kotlin/dev/potion/shared/Client.kt",
      content: "package dev.potion.shared\nimport dev.potion.ui.app.PotionApp\n",
    };
    expect(checkImports([ok], r)).toEqual([]);
    const [p] = checkImports([bad], r);
    expect(p!.rule).toBe("kotlin-shared-no-ui");
    expect(p!.message).toContain(bad.path);
    expect(p!.message).toContain("dev.potion.ui.app.PotionApp");
    expect(p!.message).toContain("Move shared types");
  });

  test("Kotlin UI común no importa dev.potion.desktop. ni dev.potion.android.", () => {
    const r = rule("kotlin-ui-no-platform");
    const ok = {
      path: "app/ui/src/commonMain/kotlin/dev/potion/ui/Board.kt",
      content: "package dev.potion.ui\nimport dev.potion.shared.client.HubClient\n",
    };
    const badDesktop = {
      path: "app/ui/src/commonMain/kotlin/dev/potion/ui/Board.kt",
      content: "import dev.potion.desktop.DesktopHost\n",
    };
    const badAndroid = {
      path: "app/ui/src/commonMain/kotlin/dev/potion/ui/Board.kt",
      content: "import dev.potion.android.MainActivity\n",
    };
    expect(checkImports([ok], r)).toEqual([]);
    const problems = checkImports([badDesktop, badAndroid], r);
    expect(problems).toHaveLength(2);
    expect(problems[0]!.message).toContain("dev.potion.desktop.DesktopHost");
    expect(problems[1]!.message).toContain("dev.potion.android.MainActivity");
    expect(problems[0]!.message).toContain("interface");
  });

  test("hub/src/protocol solo importa de protocol/ o zod", () => {
    const r = rule("hub-protocol-boundary");
    const ok = {
      path: "hub/src/protocol/client-messages.ts",
      content: 'import { z } from "zod";\nimport { Card } from "./board.ts";\nexport * from "./harness.ts";\n',
    };
    const badOutside = {
      path: "hub/src/protocol/board.ts",
      content: 'import { z } from "zod";\nimport { DomainError } from "../shared/domain-error.ts";\n',
    };
    const badPkg = {
      path: "hub/src/protocol/board.ts",
      content: 'import { readFileSync } from "node:fs";\n',
    };
    expect(checkImports([ok], r)).toEqual([]);
    const [p1, p2] = checkImports([badOutside, badPkg], r);
    expect(p1!.message).toContain(badOutside.path);
    expect(p1!.message).toContain("../shared/domain-error.ts");
    expect(p1!.message).toContain("protocol/");
    expect(p2!.message).toContain("node:fs");
  });

  test("hub domain (board, gates, personas, questions) no importa de hub/src/api/ salvo excepciones", () => {
    const r = rule("hub-domain-no-api");
    const ok = {
      path: "hub/src/gates/gate-service.ts",
      content: 'import type { Card } from "../protocol/index.ts";\nimport { runGates } from "./gate-runner.ts";\n',
    };
    const bad = {
      path: "hub/src/questions/question-broker.ts",
      content: 'import type {\n  HttpRoute,\n} from "../api/http-route.ts";\n',
    };
    const exempted = {
      path: "hub/src/board/evidence-links.ts",
      content: 'import type { HttpRoute } from "../api/http-route.ts";\n',
    };
    const unexemptedInSameFile = {
      path: "hub/src/board/evidence-links.ts",
      content: 'import type { HttpRoute } from "../api/http-route.ts";\nimport { startServer } from "../api/server.ts";\n',
    };
    expect(checkImports([ok, exempted], r)).toEqual([]);
    const [p] = checkImports([bad], r);
    expect(p!.message).toContain(bad.path);
    expect(p!.message).toContain("../api/http-route.ts");
    expect(p!.message).toContain("hub/src/api/");
    const [p2] = checkImports([unexemptedInSameFile], r);
    expect(p2!.message).toContain("../api/server.ts");
  });

  test("gpui/src/protocol no usa crate::ui ni crate::state", () => {
    const r = rule("gpui-protocol-boundary");
    const ok = {
      path: "gpui/src/protocol/board.rs",
      content: "// independent from crate::ui and crate::state\nuse super::models::Usage;\nuse crate::protocol::{ui};\nuse serde::Deserialize;\n",
    };
    const badDirect = {
      path: "gpui/src/protocol/board.rs",
      content: "use crate::ui::theme::Color;\n",
    };
    const badGrouped = {
      path: "gpui/src/protocol/mod.rs",
      content: "use crate::{\n    protocol::Card,\n    state::AppState,\n};\n",
    };
    expect(checkImports([ok], r)).toEqual([]);
    const [p1, p2] = checkImports([badDirect, badGrouped], r);
    expect(p1!.message).toContain(badDirect.path);
    expect(p1!.message).toContain("crate::ui::theme::Color");
    expect(p1!.message).toContain("Move UI/state logic");
    expect(p2!.message).toContain("crate::state::AppState");
  });

  test("«Agent tasks» enseña el mismo icono en Android y GPUI", () => {
    const kt = {
      path: "app/ui/src/commonMain/kotlin/dev/potion/ui/sessions/AgentTasksScreen.kt",
      content: "fun AgentTasksRow(tasks: List<SessionSummary>) {\n leading = { Icon(PotionIcons.Layers, null) }\n}",
    };
    const rs = {
      path: "gpui/src/ui/sidebar_tasks.rs",
      content: 'pub fn agent_tasks_row() {\n .child(icon("layers", 18.0, c.muted))\n}',
    };
    expect(checkEntryIcons([kt, rs])).toEqual([]);
    const rsQueue = { ...rs, content: rs.content.replace('"layers"', '"queue"') };
    const [p] = checkEntryIcons([kt, rsQueue]);
    expect(p!.rule).toBe("entry-icons");
    expect(p!.message).toContain("PotionIcons.Layers");
    expect(p!.message).toContain('"queue"');
    expect(checkEntryIcons([kt])).toEqual([]);
  });

  test("todo hub de prueba del web e2e es hermético (loose off, sin guarda de RAM)", () => {
    const hub = "env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, 'dist') },";
    const isolated = {
      path: "web/e2e/smoke.spec.ts",
      content: hub.replace("}", ', POTION_LOOSE: "off" },') + "\nminFreeMemoryMb: 0\n",
    };
    expect(checkE2eHubIsolation([isolated])).toEqual([]);
    const bare = { path: "web/e2e/smoke.spec.ts", content: hub };
    const [p] = checkE2eHubIsolation([bare]);
    expect(p!.rule).toBe("e2e-hub-isolation");
    expect(p!.message).toContain("smoke.spec.ts");
    expect(p!.message).toContain("POTION_LOOSE");
    expect(p!.message).toContain("minFreeMemoryMb");
    const onlyLoose = { path: "web/e2e/smoke.spec.ts", content: hub.replace("}", ', POTION_LOOSE: "off" },') };
    const [q] = checkE2eHubIsolation([onlyLoose]);
    expect(q!.message).not.toContain("POTION_LOOSE");
    expect(q!.message).toContain("minFreeMemoryMb");
    // El valor importa, no solo la clave: "on" y 2048 no aíslan.
    const wrongValues = {
      path: "web/e2e/smoke.spec.ts",
      content: hub.replace("}", ', POTION_LOOSE: "on" },') + "\nminFreeMemoryMb: 2048\n",
    };
    const [w] = checkE2eHubIsolation([wrongValues]);
    expect(w!.rule).toBe("e2e-hub-isolation");
    expect(w!.message).toContain("POTION_LOOSE");
    expect(w!.message).toContain("minFreeMemoryMb");
    // Sin hub no hay nada que aislar (p. ej. kit.spec.ts con vite dev).
    expect(checkE2eHubIsolation([{ path: "web/e2e/kit.spec.ts", content: "spawn('bunx', ['vite'])" }])).toEqual([]);
  });
});
