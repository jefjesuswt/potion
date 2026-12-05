import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import type { FakeSession } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

/** Hub con Ada (coordinadora) y Kai, que tiene prohibido `rm -rf`. */
async function team() {
  current = await startTestHub();
  mkdirSync(join(current.personasDir, "ada"), { recursive: true });
  writeFileSync(join(current.personasDir, "ada", "persona.yaml"), "id: ada\nname: Ada\nrole: coordinador\nmodel: haiku\n");
  mkdirSync(join(current.personasDir, "kai"), { recursive: true });
  writeFileSync(join(current.personasDir, "kai", "persona.yaml"), "id: kai\nname: Kai\nrole: worker\nmodel: haiku\ntools:\n  allow: [Read]\n  deny: ['Bash(rm -rf *)']\n");
  await current.client.request("session.start", { personaId: "ada" });
  return current;
}

async function call(s: FakeSession, name: string, args: Record<string, unknown>) {
  const t = s.spec.hubTools?.find((h: HubTool) => h.name === name);
  if (!t) throw new Error(`sin ${name}`);
  return JSON.parse((await t.run(args)).text) as Record<string, unknown>;
}

const kaiTools = async (t: TestHub) => ((await t.client.request("persona.get", { personaId: "kai" })) as { tools: { allow: string[]; deny: string[] } }).tools;

describe("permisos de una persona por chat (persona_permissions)", () => {
  test("persona_save ya no cambia herramientas ni el modo de permisos", async () => {
    const t = await team();
    const kai = (await t.client.request("persona.get", { personaId: "kai" })) as Record<string, unknown>;
    const r = await call(t.runtime.last, "persona_save", { profile: { ...kai, tools: { allow: ["Read", "Bash"], deny: [] } }, create: false });
    expect(r).toMatchObject({ saved: false });
    expect((await kaiTools(t)).deny).toEqual(["Bash(rm -rf *)"]);
    expect(await call(t.runtime.last, "persona_save", { profile: { ...kai, soul: "Curioso." }, create: false })).toMatchObject({ id: "kai" });
  });

  test("la tarjeta de confirmación decide: aceptada, cambia; rechazada, nada", async () => {
    const t = await team();
    const ada = t.runtime.last;
    const pending = call(ada, "persona_permissions", { personaId: "kai", changes: [{ rule: "rm_rf", state: "ask" }, { rule: "git_push", state: "allow" }], reason: "Lo pidió el usuario" });
    const card = (await t.client.waitFor("permission.requested")) as { requestId: string; description: string; defaultToNo: boolean; canRemember: boolean };
    expect(card.description).toBe("Change Kai's permissions:\n• Delete folders (rm -rf): deny → ask\n• Push to the remote: ask → allow\nWhy: Lo pidió el usuario");
    expect(card.defaultToNo).toBe(true);
    expect(card.canRemember).toBe(false);
    await t.client.request("permission.respond", { requestId: card.requestId, decision: "allow" });
    expect(await pending).toMatchObject({ applied: true });
    expect(await kaiTools(t)).toEqual({ allow: ["Read", "Bash(git push *)"], deny: [] });

    const again = call(ada, "persona_permissions", { personaId: "kai", changes: [{ rule: "Bash(npm test)", state: "deny" }] });
    const second = (await t.client.waitFor("permission.requested", (r) => r.requestId !== card.requestId)) as { requestId: string };
    await t.client.request("permission.respond", { requestId: second.requestId, decision: "deny" });
    expect(await again).toMatchObject({ applied: false });
    expect((await kaiTools(t)).deny).toEqual([]);
  });

  test("nadie cambia sus propios permisos, y sin cambios no hay tarjeta", async () => {
    const t = await team();
    expect(await call(t.runtime.last, "persona_permissions", { personaId: "ada", changes: [{ rule: "bash", state: "allow" }] })).toMatchObject({ applied: false });
    expect(await call(t.runtime.last, "persona_permissions", { personaId: "kai", changes: [{ rule: "rm_rf", state: "deny" }] })).toMatchObject({ error: "Nothing would change." });
    // Escrita en crudo, la regla sale con su etiqueta en la tarjeta.
    void call(t.runtime.last, "persona_permissions", { personaId: "kai", changes: [{ rule: "Bash(rm -rf *)", state: "ask" }] });
    expect(((await t.client.waitFor("permission.requested")) as { description: string }).description).toContain("Delete folders (rm -rf): deny → ask");
  });
});
