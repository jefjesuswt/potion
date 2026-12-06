import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDebateGoal, resolveModerator, validateOutcomeDraft } from "../src/debates/debate-goal.ts";
import { applyDecision, slugify } from "../src/debates/debate-outcome-apply.ts";
import { extractOutcomeJson } from "../src/debates/debate-outcome.ts";
import { openingPrompt } from "../src/debates/debate-prompts.ts";
import { DebateService } from "../src/debates/debate-service.ts";
import { createHubBus } from "../src/hub-events.ts";
import { DebateGoal, type Card, type Debate } from "../src/protocol/index.ts";
import { openDatabase } from "../src/store/database.ts";
import { DebateRepository } from "../src/store/debate-repository.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, tempHome } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

function makeTempProject(): string {
  return mkdtempSync(join(tmpdir(), "potion-debate-proj-"));
}

function makeHarness(opts?: {
  roles?: Record<string, string>;
  cards?: { create(input: { projectDir: string; title: string; body: string }): { id: string } };
  store?: DebateRepository;
}) {
  const bus = createHubBus();
  const started: { personaId: string; projectDir?: string; text: string }[] = [];
  const sent: { sessionId: string; text: string }[] = [];
  const changes: Debate[] = [];
  bus.on("debate.changed", (d) => changes.push(d));
  let seq = 0;
  const roles = opts?.roles ?? { ada: "coordinador", kai: "worker", rex: "revisor" };
  const svc = new DebateService({
    sessions: {
      start: (i) => {
        started.push({ personaId: i.personaId, projectDir: i.projectDir, text: i.text });
        return { id: `s-${i.personaId}`, personaId: i.personaId } as never;
      },
      notify: (sessionId, text) => void sent.push({ sessionId, text }),
    },
    members: (list) => list.map((id) => ({ id, name: id.toUpperCase(), role: roles[id] ?? "worker" })),
    bus,
    store: opts?.store,
    cards: opts?.cards,
    newId: () => `d-${++seq}`,
    now: () => 1_764_000_000_000 + seq,
  });
  svc.start();
  const reply = async (sessionId: string, text: string, outcome: "success" | "error" = "success") => {
    if (text) bus.emit("session.event", { seq: 1, sessionId, ts: 0, event: { kind: "text", text } as never });
    bus.emit("session.event", { seq: 2, sessionId, ts: 0, event: { kind: "turn_end", outcome, costUsd: 0 } as never });
    await Bun.sleep(0);
  };
  return { svc, bus, started, sent, changes, reply };
}

describe("validación de objetivos y borradores", () => {
  test("valida cada tipo de objetivo y rechaza free, opciones fuera de rango y preguntas vacías", () => {
    expect(DebateGoal.safeParse({ kind: "choose", question: "¿A o B?", options: ["A", "B"] }).success).toBe(true);
    expect(DebateGoal.safeParse({ kind: "choose", question: "¿Cuál?", options: ["1", "2", "3", "4", "5"] }).success).toBe(true);
    expect(DebateGoal.safeParse({ kind: "choose", question: "¿Solo una?", options: ["A"] }).success).toBe(false);
    expect(DebateGoal.safeParse({ kind: "choose", question: "¿Demasiadas?", options: ["1", "2", "3", "4", "5", "6"] }).success).toBe(false);
    expect(DebateGoal.safeParse({ kind: "decision", question: "¿Qué arquitectura?" }).success).toBe(true);
    expect(DebateGoal.safeParse({ kind: "cards", question: "¿Qué tareas?" }).success).toBe(true);
    expect(DebateGoal.safeParse({ kind: "risks", question: "¿Qué puede fallar?" }).success).toBe(true);
    expect(DebateGoal.safeParse({ kind: "free" }).success).toBe(false);
    expect(DebateGoal.safeParse({ kind: "decision", question: "   " }).success).toBe(false);
  });

  test("decision y cards exigen projectDir con el error exacto; choose y risks no", () => {
    expect(() => parseDebateGoal({ kind: "decision", question: "¿BD?" })).toThrow("This goal needs a project folder");
    expect(() => parseDebateGoal({ kind: "cards", question: "¿Plan?" }, "")).toThrow("This goal needs a project folder");
    expect(parseDebateGoal({ kind: "decision", question: "¿BD?" }, "/tmp/proj").kind).toBe("decision");
    expect(parseDebateGoal({ kind: "cards", question: "¿Plan?" }, "/tmp/proj").kind).toBe("cards");
    expect(parseDebateGoal({ kind: "choose", question: "¿BD?", options: ["A", "B"] }).kind).toBe("choose");
    expect(parseDebateGoal({ kind: "risks", question: "¿Riesgos?" }).kind).toBe("risks");
  });

  test("moderatorId debe ser una persona del debate y la prioridad es coordinador > moderatorId > primera", () => {
    const h = makeHarness();
    expect(() =>
      h.svc.open({ topic: "T", personaIds: ["kai", "rex"], maxTurns: 4, goal: { kind: "risks", question: "Q" }, moderatorId: "ada" }, { kind: "human" }),
    ).toThrow(/Moderator must be one of the debate personas/);

    expect(resolveModerator([{ id: "kai", role: "worker" }, { id: "ada", role: "coordinador" }], "kai")).toBe("ada");
    expect(resolveModerator([{ id: "kai", role: "worker" }, { id: "rex", role: "revisor" }], "rex")).toBe("rex");
    expect(resolveModerator([{ id: "kai", role: "worker" }, { id: "rex", role: "revisor" }])).toBe("kai");
  });

  test("valida los borradores de los cuatro tipos y comprueba índice de winner y rango de cards", () => {
    const choose: DebateGoal = { kind: "choose", question: "¿Motor?", options: ["SQLite", "Postgres"] };
    expect(validateOutcomeDraft(choose, { winner: 1, reasons: ["Escala"], rejected: [{ option: "SQLite", why: "Solo un nodo" }] }).ok).toBe(true);
    expect(validateOutcomeDraft(choose, { winner: 2, reasons: ["Fuera de rango"], rejected: [] }).ok).toBe(false);

    const decision: DebateGoal = { kind: "decision", question: "¿Cache?" };
    expect(validateOutcomeDraft(decision, { title: "Cache LRU", context: "C", decision: "D", consequences: ["Menos RAM"] }).ok).toBe(true);
    expect(validateOutcomeDraft(decision, { title: "", context: "C", decision: "D", consequences: [] }).ok).toBe(false);

    const cards: DebateGoal = { kind: "cards", question: "¿Pasos?" };
    expect(validateOutcomeDraft(cards, { cards: [{ title: "T1", body: "Criterio: pasa test" }] }).ok).toBe(true);
    expect(validateOutcomeDraft(cards, { cards: [] }).ok).toBe(false);
    expect(validateOutcomeDraft(cards, { cards: Array.from({ length: 9 }, (_, i) => ({ title: `T${i}`, body: "B" })) }).ok).toBe(false);

    const risks: DebateGoal = { kind: "risks", question: "¿Riesgos?" };
    expect(validateOutcomeDraft(risks, { items: [{ risk: "R", severity: "high", mitigation: "M" }], openQuestions: [] }).ok).toBe(true);
    expect(validateOutcomeDraft(risks, { items: [{ risk: "R", severity: "critical", mitigation: "M" }], openQuestions: [] }).ok).toBe(false);
  });

  test("extractOutcomeJson acepta JSON con y sin vallas ```json", () => {
    const goal: DebateGoal = { kind: "choose", question: "¿A o B?", options: ["A", "B"] };
    const fenced = 'Aquí va el resultado:\n```json\n{"winner": 0, "reasons": ["Más simple"], "rejected": [{"option": "B", "why": "Complejo"}]}\n```';
    const bare = '{"winner": 1, "reasons": ["Más rápido"], "rejected": [{"option": "A", "why": "Lento"}]}';
    expect(extractOutcomeJson(goal, fenced)).toMatchObject({ ok: true, draft: { winner: 0 } });
    expect(extractOutcomeJson(goal, bare)).toMatchObject({ ok: true, draft: { winner: 1 } });
    expect(extractOutcomeJson(goal, "Sin JSON alguno").ok).toBe(false);
  });
});

describe("prompt de apertura con objetivo", () => {
  test("pone el objetivo antes del tema, enumera opciones en choose y ajusta la regla del coordinador", () => {
    const debate: Debate = {
      id: "d1",
      topic: "Elegir almacenamiento local para el hub",
      goal: { kind: "choose", question: "¿Qué base de datos usar?", options: ["SQLite", "DuckDB", "JSON"] },
      personaIds: ["ada", "kai"],
      moderatorId: "ada",
      maxTurns: 10,
      sessionIds: {},
      turns: [],
      round: 0,
      speaking: "ada",
      status: "running",
      endedBy: null,
      createdAt: 0,
      updatedAt: 0,
    };
    const members = [{ id: "ada", name: "Ada", role: "coordinador" }, { id: "kai", name: "Kai", role: "worker" }];
    const prompt = openingPrompt(debate, members[0]!, members, true);
    const goalIdx = prompt.indexOf("Objetivo:");
    const topicIdx = prompt.indexOf("## Tema");
    expect(goalIdx).toBeGreaterThan(-1);
    expect(topicIdx).toBeGreaterThan(goalIdx);
    expect(prompt).toContain("Cada aportación tiene que acercar al grupo a ese resultado");
    expect(prompt).toContain("1. SQLite\n2. DuckDB\n3. JSON");
    expect(prompt).toContain("cuando el resultado ya se pueda redactar");
    expect(prompt).toContain("[CLOSE]");
  });
});

describe("redacción del resultado, reintento y ciclo de vida", () => {
  test("redacción válida con JSON envuelto en ```json al cerrar el debate", async () => {
    const h = makeHarness();
    const goal: DebateGoal = { kind: "choose", question: "¿Tabs o espacios?", options: ["Tabs", "Espacios"] };
    const d = h.svc.open({ topic: "Formato", personaIds: ["kai", "rex"], moderatorId: "rex", maxTurns: 6, goal }, { kind: "human" });

    await h.reply("s-kai", "Tabs.");
    await h.reply("s-rex", "[PASS]");
    // Se cerró por others_passed y pidió el resultado al moderador (rex).
    expect(h.svc.list()[0]).toMatchObject({ status: "closed", endedBy: "others_passed", outcome: { status: "drafting", moderatorId: "rex" } });
    expect(h.sent.at(-1)!.sessionId).toBe("s-rex");

    await h.reply("s-rex", '```json\n{"winner": 0, "reasons": ["Accesibilidad"], "rejected": [{"option": "Espacios", "why": "Ancho fijo"}]}\n```');
    const proposed = h.svc.list()[0]!;
    expect(proposed.outcome).toMatchObject({
      status: "proposed",
      moderatorId: "rex",
      draft: { winner: 0, reasons: ["Accesibilidad"], rejected: [{ option: "Espacios", why: "Ancho fijo" }] },
    });
    expect(h.changes.map((c) => c.outcome?.status)).toContain("drafting");
    expect(h.changes.at(-1)!.outcome?.status).toBe("proposed");
    expect(d.id).toBe(proposed.id);
  });

  test("JSON inválido → un reintento en la misma sesión con el error → válido pasa a proposed", async () => {
    const h = makeHarness();
    const goal: DebateGoal = { kind: "choose", question: "¿A o B?", options: ["A", "B"] };
    h.svc.open({ topic: "Elección", personaIds: ["ada", "kai"], maxTurns: 6, goal }, { kind: "human" });
    await h.reply("s-ada", "Elegimos A. [CLOSE]");
    expect(h.svc.list()[0]!.outcome?.status).toBe("drafting");

    // Intento 1: índice fuera de rango.
    await h.reply("s-ada", '{"winner": 9, "reasons": ["Sí"], "rejected": []}');
    expect(h.svc.list()[0]!.outcome?.status).toBe("drafting");
    expect(h.sent.at(-1)!.sessionId).toBe("s-ada");
    expect(h.sent.at(-1)!.text).toContain("winner");

    // Intento 2: válido.
    await h.reply("s-ada", '{"winner": 0, "reasons": ["Más claro"], "rejected": [{"option": "B", "why": "Más lento"}]}');
    expect(h.svc.list()[0]!.outcome).toMatchObject({ status: "proposed", draft: { winner: 0 } });
  });

  test("JSON inválido dos veces seguidas → failed con raw y error; redraft vuelve a drafting y puede proponer", async () => {
    const h = makeHarness();
    const goal: DebateGoal = { kind: "risks", question: "¿Riesgos del despliegue?" };
    const d = h.svc.open({ topic: "Despliegue", personaIds: ["ada", "kai"], maxTurns: 6, goal }, { kind: "human" });
    await h.reply("s-ada", "Ya lo tenemos. [CLOSE]");

    await h.reply("s-ada", "No devuelvo JSON");
    expect(h.svc.list()[0]!.outcome?.status).toBe("drafting");
    await h.reply("s-ada", '{"items": [{"risk": "Caída", "severity": "fatal", "mitigation": "Retry"}], "openQuestions": []}');
    const failed = h.svc.list()[0]!;
    expect(failed.outcome).toMatchObject({
      status: "failed",
      raw: '{"items": [{"risk": "Caída", "severity": "fatal", "mitigation": "Retry"}], "openQuestions": []}',
    });
    expect(failed.outcome?.error).toContain("severity");

    // Redraft desde failed vuelve a drafting y luego propone.
    const redrafting = h.svc.redraftOutcome(d.id);
    expect(redrafting.outcome?.status).toBe("drafting");
    await h.reply("s-ada", '{"items": [{"risk": "Caída", "severity": "high", "mitigation": "Retry"}], "openQuestions": ["¿Rollback?"]}');
    expect(h.svc.list()[0]!.outcome?.status).toBe("proposed");
  });

  test("close con withOutcome: false cierra sin redactar", () => {
    const h = makeHarness();
    const d = h.svc.open({ topic: "T", personaIds: ["kai", "rex"], maxTurns: 6, goal: { kind: "risks", question: "Q" } }, { kind: "human" });
    const closed = h.svc.close(d.id, false);
    expect(closed).toMatchObject({ status: "closed", endedBy: "user" });
    expect(closed.outcome).toBeUndefined();
    expect(h.sent).toHaveLength(0);
  });

  test("editar, descartar, redactar de nuevo y aprobar choose y risks (saved: true)", async () => {
    const h = makeHarness();
    const goal: DebateGoal = { kind: "choose", question: "¿A o B?", options: ["A", "B"] };
    const d = h.svc.open({ topic: "T", personaIds: ["ada", "kai"], maxTurns: 6, goal }, { kind: "human" });
    await h.reply("s-ada", "Listo. [CLOSE]");
    await h.reply("s-ada", '{"winner": 0, "reasons": ["R1"], "rejected": [{"option": "B", "why": "W1"}]}');

    // Editar borrador en proposed.
    const edited = h.svc.updateOutcome(d.id, { winner: 1, reasons: ["R2"], rejected: [{ option: "A", why: "W2" }] });
    expect(edited.outcome).toMatchObject({ status: "proposed", draft: { winner: 1, reasons: ["R2"] } });

    // Editar con borrador de otro tipo falla.
    expect(() => h.svc.updateOutcome(d.id, { cards: [{ title: "X", body: "Y" }] })).toThrow();

    // Descartar.
    const discarded = h.svc.resolveOutcome(d.id, "discard");
    expect(discarded.outcome?.status).toBe("discarded");
    expect(() => h.svc.updateOutcome(d.id, { winner: 0, reasons: ["R1"], rejected: [] })).toThrow(/proposed/);

    // Redactar de nuevo desde discarded y aprobar.
    expect(h.svc.redraftOutcome(d.id).outcome?.status).toBe("drafting");
    await h.reply("s-ada", '{"winner": 0, "reasons": ["Final"], "rejected": [{"option": "B", "why": "Caro"}]}');
    const approved = h.svc.resolveOutcome(d.id, "approve");
    expect(approved.outcome).toMatchObject({ status: "approved", applied: { saved: true } });
  });
});

describe("aplicar resultados", () => {
  test("decision: escribe docs/decisions/NNNN-<slug>.md con el siguiente número libre, sin sobrescribir y con formato del repo", () => {
    const projectDir = makeTempProject();
    try {
      const decisionsDir = join(projectDir, "docs", "decisions");
      mkdirSync(decisionsDir, { recursive: true });
      const existingFile = join(decisionsDir, "0001-inicial.md");
      writeFileSync(existingFile, "# 0001 · Inicial\n", "utf8");

      const first = applyDecision(
        {
          title: "Usar SQLite con WAL!",
          context: "Necesitamos persistencia local sin demonios.",
          decision: "Guardamos todo en bun:sqlite con WAL activo.",
          consequences: ["Lecturas rápidas", "- Un solo archivo en disco"],
        },
        projectDir,
      );
      expect(first).toEqual({ path: "docs/decisions/0002-usar-sqlite-con-wal.md" });
      const content = readFileSync(join(projectDir, first.path), "utf8");
      expect(content).toContain("# 0002 · Usar SQLite con WAL!");
      expect(content).toContain("## Contexto\nNecesitamos persistencia local sin demonios.");
      expect(content).toContain("## Decisión\nGuardamos todo en bun:sqlite con WAL activo.");
      expect(content).toContain("## Consecuencias\n- Lecturas rápidas\n- Un solo archivo en disco");
      expect(readFileSync(existingFile, "utf8")).toBe("# 0001 · Inicial\n");

      // Segunda decisión con el mismo título nunca sobrescribe: pasa a 0003.
      const second = applyDecision(
        { title: "Usar SQLite con WAL!", context: "C2", decision: "D2", consequences: ["K2"] },
        projectDir,
      );
      expect(second).toEqual({ path: "docs/decisions/0003-usar-sqlite-con-wal.md" });
      expect(readFileSync(join(projectDir, first.path), "utf8")).toBe(content);
      expect(existsSync(join(projectDir, ".git"))).toBe(false);
    } finally {
      rmSync(projectDir, { recursive: true, force: true });
    }
  });

  test("slugify limpia acentos y símbolos", () => {
    expect(slugify("Decisión: caché & sesión (v2)")).toBe("decision-cache-sesion-v2");
    expect(slugify("!!!")).toBe("decision");
  });

  test("si aplicar decision falla porque la carpeta no existe, el resultado sigue en proposed", async () => {
    const missingDir = join(tmpdir(), `potion-missing-${crypto.randomUUID()}`);
    const h = makeHarness();
    const d = h.svc.open(
      { topic: "ADR", personaIds: ["ada", "kai"], maxTurns: 4, projectDir: missingDir, goal: { kind: "decision", question: "¿ADR?" } },
      { kind: "human" },
    );
    await h.reply("s-ada", "Listo. [CLOSE]");
    await h.reply("s-ada", '{"title": "ADR", "context": "C", "decision": "D", "consequences": ["K"]}');
    expect(h.svc.list()[0]!.outcome?.status).toBe("proposed");

    expect(() => h.svc.resolveOutcome(d.id, "approve")).toThrow(/does not exist/);
    expect(h.svc.list()[0]!.outcome?.status).toBe("proposed");
    expect(h.svc.list()[0]!.outcome?.applied).toBeUndefined();
  });

  test("cards: crea las tarjetas en el Backlog mediante el servicio de tarjetas (hub completo)", async () => {
    const projectDir = makeTempProject();
    const opencode = new FakeRuntime();
    const { hub, client, runtime } = await startTestHub({ extraRuntimes: { opencode } });
    try {
      const opened = (await client.request("debate.start", {
        topic: "Plan de trabajo",
        personaIds: ["kai", "rex"],
        moderatorId: "kai",
        maxTurns: 2,
        projectDir,
        goal: { kind: "cards", question: "¿Qué tarjetas crear?" },
      })) as Debate;

      runtime.last.reply("Propongo dos tarjetas con criterios claros.");
      await client.waitFor("debate.changed", (d) => d.turns.length === 1);
      opencode.last.reply("[PASS]");
      await client.waitFor("debate.changed", (d) => d.outcome?.status === "drafting");

      runtime.last.reply(
        JSON.stringify({
          cards: [
            { title: "Tarjeta 1", body: "Implementar X.\nCriterio: pasa test unitario." },
            { title: "Tarjeta 2", body: "Implementar Y.\nCriterio: pasa test de integración." },
          ],
        }),
      );
      await client.waitFor("debate.changed", (d) => d.outcome?.status === "proposed");

      const approved = (await client.request("debate.outcome.resolve", {
        debateId: opened.id,
        decision: "approve",
      })) as Debate;
      expect(approved.outcome?.status).toBe("approved");
      const applied = approved.outcome?.applied as { cardIds: string[] };
      expect(applied.cardIds).toHaveLength(2);

      const board = (await client.request("board.get", { projectDir })) as Card[];
      const byId = new Map(board.map((c) => [c.id, [c.title, c.status]]));
      expect(byId.get(applied.cardIds[0]!)).toEqual(["Tarjeta 1", "backlog"]);
      expect(byId.get(applied.cardIds[1]!)).toEqual(["Tarjeta 2", "backlog"]);
    } finally {
      client.close();
      await hub.close();
      rmSync(projectDir, { recursive: true, force: true });
    }
  });
});

describe("persistencia, reinicio y compatibilidad con debates antiguos", () => {
  test("reiniciar el hub en drafting pasa el outcome a failed con el error exacto; proposed sobrevive", async () => {
    const dirs = tempHome();
    const dbPath = join(dirs.home, "hub.sqlite");
    const opencode1 = new FakeRuntime();
    const first = await startTestHub({ reuse: { dbPath, dirs }, extraRuntimes: { opencode: opencode1 } });
    const dDrafting = (await first.client.request("debate.start", {
      topic: "En redacción",
      personaIds: ["kai", "rex"],
      moderatorId: "kai",
      maxTurns: 2,
      goal: { kind: "risks", question: "¿Riesgos?" },
    })) as Debate;
    first.runtime.last.reply("Veo un riesgo.");
    await first.client.waitFor("debate.changed", (d) => d.id === dDrafting.id && d.turns.length === 1);
    opencode1.last.reply("[PASS]");
    await first.client.waitFor("debate.changed", (d) => d.id === dDrafting.id && d.outcome?.status === "drafting");

    const dProposed = (await first.client.request("debate.start", {
      topic: "Ya propuesto",
      personaIds: ["kai", "rex"],
      moderatorId: "kai",
      maxTurns: 2,
      goal: { kind: "choose", question: "¿X o Y?", options: ["X", "Y"] },
    })) as Debate;
    first.runtime.last.reply("Elijo X.");
    await first.client.waitFor("debate.changed", (d) => d.id === dProposed.id && d.turns.length === 1);
    opencode1.last.reply("[PASS]");
    await first.client.waitFor("debate.changed", (d) => d.id === dProposed.id && d.outcome?.status === "drafting");
    first.runtime.last.reply('{"winner": 0, "reasons": ["Mejor"], "rejected": [{"option": "Y", "why": "Peor"}]}');
    await first.client.waitFor("debate.changed", (d) => d.id === dProposed.id && d.outcome?.status === "proposed");

    first.client.close();
    await first.hub.close();

    const second = await startTestHub({ reuse: { dbPath, dirs }, extraRuntimes: { opencode: new FakeRuntime() } });
    try {
      const list = (await second.client.request("debates.list", {})) as Debate[];
      const afterDrafting = list.find((d) => d.id === dDrafting.id)!;
      expect(afterDrafting.outcome).toMatchObject({
        status: "failed",
        error: "The hub restarted while drafting",
      });
      const afterProposed = list.find((d) => d.id === dProposed.id)!;
      expect(afterProposed.outcome?.status).toBe("proposed");
      const approved = (await second.client.request("debate.outcome.resolve", {
        debateId: dProposed.id,
        decision: "approve",
      })) as Debate;
      expect(approved.outcome).toMatchObject({ status: "approved", applied: { saved: true } });
    } finally {
      second.client.close();
      await second.hub.close();
    }
  });

  test("un debate antiguo guardado sin goal se lee como free y debate.start nunca acepta free", async () => {
    const db = openDatabase(":memory:");
    const legacy = {
      id: "legacy-1",
      topic: "Debate antiguo",
      personaIds: ["ada", "kai"],
      maxTurns: 10,
      sessionIds: {},
      turns: [],
      round: 0,
      speaking: null,
      status: "closed",
      endedBy: "others_passed",
      createdAt: 1,
      updatedAt: 2,
    };
    db.query("INSERT INTO debates (id, status, data, seen, project_dir, updated_at) VALUES ($id, $status, $data, $seen, NULL, $updatedAt)").run({
      id: legacy.id,
      status: legacy.status,
      data: JSON.stringify(legacy),
      seen: "{}",
      updatedAt: 2,
    });
    const repo = new DebateRepository(db);
    const loaded = repo.get("legacy-1");
    expect(loaded?.debate.goal).toEqual({ kind: "free" });
    db.close();

    // Protocolo: debate.start rechaza kind: "free".
    const { hub, client } = await startTestHub({ extraRuntimes: { opencode: new FakeRuntime() } });
    try {
      const err = await rejectionOf(
        client.request("debate.start", { topic: "Libre", personaIds: ["kai", "rex"], maxTurns: 4, goal: { kind: "free" } as never }),
      );
      expect(err).toMatchObject({ code: "invalid_payload" });
    } finally {
      client.close();
      await hub.close();
    }
  });
});
