import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import type { QuestionSet } from "../src/protocol/index.ts";
import { askDraft, askUpdatedInput } from "../src/runtime/claude/ask-user-question.ts";
import { clarifyDraft } from "../src/questions/clarify-input.ts";
import { startTestHub, tempHome } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

const hubs: Awaited<ReturnType<typeof startTestHub>>[] = [];
afterEach(async () => {
  for (const h of hubs.splice(0)) {
    h.client.close();
    await h.hub.close();
  }
});
const start = async (o: Parameters<typeof startTestHub>[0] = {}) => {
  const h = await startTestHub(o);
  hubs.push(h);
  return h;
};

const ASK_INPUT = {
  questions: [
    {
      question: "¿Qué formato?",
      header: "Formato",
      multiSelect: false,
      options: [
        { label: "Resumen (Recommended)", description: "Corto" },
        { label: "Detallado", description: "Con ejemplos" },
      ],
    },
    {
      question: "¿Qué secciones?",
      header: "Secciones",
      multiSelect: true,
      options: [
        { label: "Intro", description: "" },
        { label: "Cierre", description: "" },
      ],
    },
  ],
};

const CLARIFY_ARGS = {
  titulo: "Clarify de prueba",
  preguntas: [
    { id: "Q1", grupo: "A. Alcance", titulo: "¿Uno o dos?", clave: true, opciones: [{ id: "b", texto: "Dos" }, { id: "a", texto: "Uno", recomendada: true }] },
    { id: "Q2", titulo: "¿Cuáles?", multiple: true, opciones: [{ texto: "X" }, { texto: "Y" }, { texto: "Z" }] },
    { id: "Q3", titulo: "¿Dónde está?", opciones: [] },
    { id: "Q4", titulo: "¿ntfy?", decidida: "Sí, 0005." },
  ],
};

const clarifyOf = (h: Awaited<ReturnType<typeof startTestHub>>): HubTool => h.runtime.last.spec.hubTools!.find((t) => t.name === "clarify")!;

describe("AskUserQuestion → set del protocolo → updatedInput del SDK", () => {
  test("ids por posición, recomendada por la etiqueta, y respuestas con la pregunta como clave", () => {
    const draft = askDraft(ASK_INPUT, "toolu_1")!;
    expect(draft.questions[0]).toMatchObject({ id: "q1", header: "Formato", options: [{ id: "a", text: "Resumen", recommended: true }, { id: "b", text: "Detallado" }] });
    expect(draft.questions[1]!.multiple).toBe(true);
    const out = askUpdatedInput(ASK_INPUT, { q1: { options: ["a"], note: "con enlaces" }, q2: { options: ["a", "other"], note: "Anexos" } });
    expect(out.questions).toBe(ASK_INPUT.questions);
    expect(out.answers).toEqual({ "¿Qué formato?": "Resumen (Recommended)", "¿Qué secciones?": "Intro, Anexos" });
    expect(out.annotations).toEqual({ "¿Qué formato?": { notes: "con enlaces" } });
  });

  test("una pregunta sin responder se marca como saltada", () => {
    const out = askUpdatedInput(ASK_INPUT, { q1: { options: ["b"], note: "" } });
    expect(out.answers).toMatchObject({ "¿Qué secciones?": "(sin respuesta)" });
    expect(out.annotations).toEqual({ "¿Qué secciones?": { unanswered: "skipped" } });
  });
});

describe("clarifyDraft (formato de la skill clarify-artifact)", () => {
  test("recomendada primera, letras por defecto, abiertas y decididas", () => {
    const d = clarifyDraft(CLARIFY_ARGS as never);
    expect(d.questions[0]).toMatchObject({ id: "Q1", group: "A. Alcance", key: true, options: [{ id: "a", recommended: true }, { id: "b" }] });
    expect(d.questions[1]!.options.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(d.questions[2]!.options).toEqual([]);
    expect(d.questions[3]).toMatchObject({ decided: "Sí, 0005.", options: [] });
  });

  test("rechaza ids repetidos, una sola opción y el id reservado de «Otra»", () => {
    const bad = (preguntas: unknown[]) => () => clarifyDraft({ preguntas } as never);
    expect(bad([{ id: "Q1", titulo: "a", opciones: [] }, { id: "Q1", titulo: "b", opciones: [] }])).toThrow("Repeated question");
    expect(bad([{ id: "Q1", titulo: "a", opciones: [{ texto: "x" }] }])).toThrow("2 to 4");
    expect(bad([{ id: "Q1", titulo: "a", opciones: [{ id: "otra", texto: "x" }, { texto: "y" }] }])).toThrow("reserved");
  });
});

describe("herramienta clarify y questions.*", () => {
  test("bloquea hasta la respuesta y devuelve { id: { opcion, texto | opciones, textos, nota } }; la sesión espera mientras tanto", async () => {
    const h = await start();
    const s = (await h.client.request("session.start", { personaId: "kai", projectDir: h.projectDir, text: "hola" })) as { id: string };
    const result = clarifyOf(h).run(CLARIFY_ARGS, { toolUseId: "toolu_9" });
    const set = await h.client.waitFor("questions.changed", (p) => p.status === "pending");
    expect(set).toMatchObject({ sessionId: s.id, personaId: "kai", source: "clarify", toolUseId: "toolu_9", title: "Clarify de prueba" });
    await h.client.waitFor("session.status", (p) => p.state === "waiting_permission");
    expect(await h.client.request("questions.list", { status: "pending" })).toHaveLength(1);

    const answered = (await h.client.request("questions.answer", {
      setId: set.id,
      answers: { Q1: { options: ["a"], note: "" }, Q2: { options: ["b", "other"], note: "W también" }, Q3: { options: [], note: "En ~/.potion" } },
    })) as QuestionSet;
    expect(answered.status).toBe("answered");
    expect(JSON.parse((await result).text)).toEqual({
      Q1: { opcion: "a", texto: "Uno", nota: "" },
      Q2: { opciones: ["b", "otra"], textos: ["Y", "Otra"], nota: "W también" },
      Q3: { nota: "En ~/.potion" },
    });
    await h.client.waitFor("session.status", (p) => p.state === "running");
    expect(await rejectionOf(h.client.request("questions.answer", { setId: set.id, answers: {} }))).toMatchObject({ code: "not_pending" });
  });

  test("una pregunta saltada en la web (sin entrada en questions.answer) llega sin respuesta: opcion null / opciones [] y nota vacía (tarea a1321e77)", async () => {
    const h = await start();
    await h.client.request("session.start", { personaId: "kai", projectDir: h.projectDir, text: "hola" });
    const result = clarifyOf(h).run(CLARIFY_ARGS, { toolUseId: "toolu_skip" });
    const set = await h.client.waitFor("questions.changed", (p) => p.status === "pending");
    const answered = (await h.client.request("questions.answer", { setId: set.id, answers: { Q3: { options: [], note: "En ~/.potion" } } })) as QuestionSet;
    expect(answered.answers).toEqual({ Q3: { options: [], note: "En ~/.potion" } });
    expect(JSON.parse((await result).text)).toEqual({
      Q1: { opcion: null, texto: null, nota: "" },
      Q2: { opciones: [], textos: [], nota: "" },
      Q3: { nota: "En ~/.potion" },
    });
  });

  test("valida las respuestas: opción inexistente, dos en una única y «Otra» sin nota", async () => {
    const h = await start();
    await h.client.request("session.start", { personaId: "kai", projectDir: h.projectDir, text: "hola" });
    void clarifyOf(h).run(CLARIFY_ARGS);
    const set = await h.client.waitFor("questions.changed");
    const answer = (answers: unknown) => rejectionOf(h.client.request("questions.answer", { setId: set.id, answers }));
    expect(await answer({ Q1: { options: ["z"], note: "" } })).toMatchObject({ code: "invalid" });
    expect(await answer({ Q1: { options: ["a", "b"], note: "" } })).toMatchObject({ code: "invalid" });
    expect(await answer({ Q1: { options: ["other"], note: " " } })).toMatchObject({ code: "invalid" });
    expect(await answer({ Q4: { options: [], note: "ya" } })).toMatchObject({ code: "invalid" });
  });

  test("todo rol recibe clarify; AskUserQuestion pasa por el broker y caduca al detener la sesión", async () => {
    const h = await start();
    const s = (await h.client.request("session.start", { personaId: "kai", projectDir: h.projectDir, text: "hola" })) as { id: string };
    expect(clarifyOf(h)).toBeDefined();
    const pending = h.runtime.last.cb.askQuestions!(askDraft(ASK_INPUT, "toolu_a")!, new AbortController().signal);
    await h.client.waitFor("questions.changed", (p) => p.source === "ask");
    await h.client.request("session.stop", { sessionId: s.id });
    expect(await pending).toBeNull();
    await h.client.waitFor("questions.changed", (p) => p.status === "expired");
  });

  test("un clarify cancelado sigue pendiente y, al responderlo, la respuesta llega como mensaje", async () => {
    const h = await start();
    await h.client.request("session.start", { personaId: "kai", projectDir: h.projectDir, text: "hola" });
    const ac = new AbortController();
    const result = clarifyOf(h).run(CLARIFY_ARGS, { signal: ac.signal });
    const set = await h.client.waitFor("questions.changed");
    ac.abort();
    expect(JSON.parse((await result).text)).toMatchObject({ cancelado: true });
    await h.client.request("questions.answer", { setId: set.id, answers: { Q1: { options: ["a"], note: "" } } });
    const msg = h.runtime.last.sent.at(-1)!;
    expect(msg.mode).toBe("queue");
    expect(msg.text).toContain("- Q1: Uno");
    expect(msg.text).toContain("- Q3: (sin respuesta)");
  });

  test("tras reiniciar el hub: el clarify sigue pendiente y el ask caduca", async () => {
    const dirs = tempHome();
    const dbPath = join(mkdtempSync(join(tmpdir(), "potion-db-")), "hub.db");
    const first = await startTestHub({ reuse: { dbPath, dirs } });
    await first.client.request("session.start", { personaId: "kai", projectDir: dirs.projectDir, text: "hola" });
    void clarifyOf(first).run(CLARIFY_ARGS);
    void first.runtime.last.cb.askQuestions!(askDraft(ASK_INPUT)!, new AbortController().signal);
    await first.client.waitFor("questions.changed", (p) => p.source === "ask");
    first.client.close();
    await first.hub.close();

    const second = await start({ reuse: { dbPath, dirs } });
    const sets = (await second.client.request("questions.list", {})) as QuestionSet[];
    expect(Object.fromEntries(sets.map((s) => [s.source, s.status]))).toEqual({ clarify: "pending", ask: "expired" });
  });
});
