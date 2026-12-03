import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PermissionAnswer } from "../src/runtime/agent-runtime.ts";
import type { PlanReview, PlanVersion } from "../src/protocol/index.ts";
import { buildChangeRequest, quoteBlock } from "../src/plans/plan-feedback.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const V1 = "# Add a README\n\n1. Write the intro.\n\n2. List the commands.";
const V2 = "# Add a README\n\n1. Write the intro with the project's purpose.\n\n2. List the commands.\n\n3. Add a license section.";

async function planSession() {
  const t = await startTestHub();
  current = t;
  const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "plan it" })) as { id: string };
  return { t, sessionId: s.id, agent: t.runtime.last };
}

const plansOf = async (t: TestHub, sessionId: string) => (await t.client.request("plans.list", { sessionId })) as PlanReview[];

describe("plan-feedback", () => {
  test("cita cada línea del bloque y pone el comentario debajo, en orden de versión y bloque", () => {
    expect(quoteBlock("a\n\nb")).toBe("> a\n>\n> b");
    const msg = buildChangeRequest({
      comments: [
        { id: "2", version: 1, block: 2, quote: "2. List the commands.", text: "Only the npm ones", createdAt: 2, sent: false },
        { id: "1", version: 1, block: 1, quote: "1. Write the intro.", text: "Say what it is for", createdAt: 1, sent: false },
      ],
      message: "Keep it short",
    });
    expect(msg).toContain("call ExitPlanMode again");
    expect(msg).toContain("General feedback:\nKeep it short");
    expect(msg.indexOf("> 1. Write the intro.\n\nSay what it is for")).toBeGreaterThan(0);
    expect(msg.indexOf("Say what it is for")).toBeLessThan(msg.indexOf("Only the npm ones"));
  });
});

describe("revisión de planes (ExitPlanMode)", () => {
  test("v1 → comentario → pedir cambios (deny con la cita) → v2 → aprobar (allow)", async () => {
    const { t, sessionId, agent } = await planSession();
    const changed: PlanReview[] = [];
    t.client.onAny((m) => void (m.type === "plan.changed" && changed.push(m.payload as PlanReview)));

    const first = agent.ask("ExitPlanMode", { plan: V1, planFilePath: "/tmp/x.md" });
    await Bun.sleep(10);
    // No pasa por el broker de permisos: la app no ve "Permission needed: ExitPlanMode".
    expect(await t.client.request("permissions.list", {})).toEqual([]);
    const sessions = (await t.client.request("sessions.list", {})) as { id: string; state: string }[];
    expect(sessions.find((s) => s.id === sessionId)?.state).toBe("waiting_permission");

    let [plan] = await plansOf(t, sessionId);
    expect(plan).toMatchObject({ title: "Add a README", status: "pending", awaiting: true, personaId: "kai" });
    expect(plan!.versions).toEqual([expect.objectContaining({ version: 1, author: "agent", path: `.potion/plans/${sessionId}-v1.md` })]);
    expect(readFileSync(join(t.projectDir, plan!.versions[0]!.path!), "utf8")).toBe(`${V1}\n`);
    expect(((await t.client.request("plan.version", { planId: plan!.id, version: 1 })) as PlanVersion).text).toBe(V1);

    plan = (await t.client.request("plan.comment", { planId: plan!.id, version: 1, block: 1, quote: "1. Write the intro.", text: "Say what it is for" })) as PlanReview;
    expect(plan.comments).toEqual([expect.objectContaining({ block: 1, sent: false })]);

    plan = (await t.client.request("plan.requestChanges", { planId: plan.id })) as PlanReview;
    expect(plan).toMatchObject({ status: "changes_requested", awaiting: false });
    expect(plan.comments[0]!.sent).toBe(true);
    const denied = await first;
    expect(denied.behavior).toBe("deny");
    expect((denied as { message: string }).message).toContain("> 1. Write the intro.\n\nSay what it is for");

    const second = agent.ask("ExitPlanMode", { plan: V2 }, "req-2");
    await Bun.sleep(10);
    [plan] = await plansOf(t, sessionId);
    expect(plan!.versions.map((v) => v.version)).toEqual([1, 2]);
    expect(plan).toMatchObject({ status: "pending", awaiting: true });
    expect(existsSync(join(t.projectDir, `.potion/plans/${sessionId}-v2.md`))).toBe(true);

    plan = (await t.client.request("plan.approve", { planId: plan!.id })) as PlanReview;
    expect(plan.status).toBe("approved");
    expect(await second).toEqual({ behavior: "allow", updatedInput: { plan: V2 } });
    expect(changed.at(-1)?.status).toBe("approved");

    // Ya no espera: aprobar otra vez es un error claro.
    const err = (await rejectionOf(t.client.request("plan.approve", { planId: plan.id }))) as { code: string };
    expect(err.code).toBe("not_pending");
  });

  test("al aprobar, la sesión sale del modo plan y todos los clientes lo ven (#45)", async () => {
    const { t, sessionId, agent } = await planSession();
    await t.client.request("session.configure", { sessionId, permissionMode: "plan" });
    const statuses: { sessionId: string; settings?: { permissionMode: string } }[] = [];
    t.client.onAny((m) => void (m.type === "session.status" && statuses.push(m.payload as (typeof statuses)[number])));
    const answer = agent.ask("ExitPlanMode", { plan: V1 });
    await Bun.sleep(10);
    const [plan] = await plansOf(t, sessionId);
    await t.client.request("plan.approve", { planId: plan!.id });
    await answer;
    await Bun.sleep(10);
    const sessions = (await t.client.request("sessions.list", {})) as { id: string; permissionMode: string }[];
    expect(sessions.find((s) => s.id === sessionId)?.permissionMode).toBe("default");
    expect(statuses.some((s) => s.sessionId === sessionId && s.settings?.permissionMode === "default")).toBe(true);
  });

  test("editar crea una versión tuya y aprobar le pasa tu texto al agente (updatedInput.plan)", async () => {
    const { t, sessionId, agent } = await planSession();
    const answer = agent.ask("ExitPlanMode", { plan: V1, planFilePath: "/p.md" });
    await Bun.sleep(10);
    const [plan] = await plansOf(t, sessionId);
    const edited = (await t.client.request("plan.edit", { planId: plan!.id, text: V2 })) as PlanReview;
    expect(edited.versions.at(-1)).toMatchObject({ version: 2, author: "user" });
    await t.client.request("plan.approve", { planId: plan!.id });
    expect(await answer).toEqual({ behavior: "allow", updatedInput: { plan: V2, planFilePath: "/p.md" } });
  });

  test("pedir cambios tras editar manda tu versión como base; borrar un comentario lo quita", async () => {
    const { t, sessionId, agent } = await planSession();
    const answer = agent.ask("ExitPlanMode", { plan: V1 });
    await Bun.sleep(10);
    const [plan] = await plansOf(t, sessionId);
    const withComment = (await t.client.request("plan.comment", { planId: plan!.id, version: 1, block: 0, quote: "# Add a README", text: "Rename" })) as PlanReview;
    const cleared = (await t.client.request("plan.comment.delete", { planId: plan!.id, commentId: withComment.comments[0]!.id })) as PlanReview;
    expect(cleared.comments).toEqual([]);
    await t.client.request("plan.edit", { planId: plan!.id, text: V2 });
    await t.client.request("plan.requestChanges", { planId: plan!.id, message: "Tighten it" });
    const msg = ((await answer) as { message: string }).message;
    expect(msg).toContain("Start from their version:\n\n" + V2);
    expect(msg).not.toContain("Rename");
  });

  test("si la sesión se detiene o el SDK aborta, el plan caduca y el agente recibe un deny", async () => {
    const { t, sessionId, agent } = await planSession();
    const ctrl = new AbortController();
    const answer: Promise<PermissionAnswer> = agent.cb.askPermission({ requestId: "r", toolName: "ExitPlanMode", input: { plan: V1 }, canRemember: false }, ctrl.signal);
    await Bun.sleep(10);
    ctrl.abort();
    expect((await answer).behavior).toBe("deny");
    const [plan] = await plansOf(t, sessionId);
    expect(plan).toMatchObject({ status: "expired", awaiting: false });

    const again = agent.ask("ExitPlanMode", { plan: V2 }, "r2");
    await Bun.sleep(10);
    await t.client.request("session.stop", { sessionId });
    expect((await again).behavior).toBe("deny");
    expect((await plansOf(t, sessionId))[0]!.status).toBe("expired");
  });

  test("comentar una versión que no existe es not_found; los demás permisos siguen igual", async () => {
    const { t, sessionId, agent } = await planSession();
    void agent.ask("ExitPlanMode", { plan: V1 });
    void agent.ask("Bash", { command: "ls" });
    await Bun.sleep(10);
    const [plan] = await plansOf(t, sessionId);
    const err = (await rejectionOf(t.client.request("plan.comment", { planId: plan!.id, version: 9, block: 0, quote: "", text: "x" }))) as { code: string };
    expect(err.code).toBe("not_found");
    const perms = (await t.client.request("permissions.list", {})) as { toolName: string }[];
    expect(perms.map((p) => p.toolName)).toEqual(["Bash"]);
  });
});
