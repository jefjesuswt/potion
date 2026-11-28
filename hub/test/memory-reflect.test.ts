import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseReflectJson, reflectPrompt } from "../src/personas/memory-reflector.ts";
import { MEMORY_MAX } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("parseReflectJson", () => {
  test("extrae el último JSON válido, normaliza viñetas y limita a 3 propuestas", () => {
    const raw = [
      "Análisis previo {no json}",
      JSON.stringify({
        proposals: [
          { line: "Usa runCurrent en tests Kotlin", reason: "Evita carreras" },
          { line: "- Prefiere respuestas cortas", reason: "Estilo del usuario" },
          { line: "", reason: "vacía" },
          { line: "- Tercera", reason: "r3" },
          { line: "- Cuarta se recorta", reason: "r4" },
        ],
      }),
    ].join("\n");
    expect(parseReflectJson(raw)).toEqual([
      { line: "- Usa runCurrent en tests Kotlin", reason: "Evita carreras" },
      { line: "- Prefiere respuestas cortas", reason: "Estilo del usuario" },
      { line: "- Tercera", reason: "r3" },
    ]);
    expect(parseReflectJson("sin json")).toBeUndefined();
  });

  test("acepta replaces y descarta líneas que no estén en la memoria actual", () => {
    const currentMem = "- Línea vieja A\n- Línea vieja B\n- Conservar esta";
    const raw = JSON.stringify({
      proposals: [
        {
          line: "- Resumen A+B",
          reason: "compactar",
          replaces: ["- Línea vieja A", "- Inventada", "- Línea vieja B", "- Línea vieja A"],
        },
        {
          line: "- Hecho nuevo",
          reason: "sin reemplazos válidos",
          replaces: ["- No existe en MEMORY.md"],
        },
      ],
    });
    expect(parseReflectJson(raw, currentMem)).toEqual([
      { line: "- Resumen A+B", reason: "compactar", replaces: ["- Línea vieja A", "- Línea vieja B"] },
      { line: "- Hecho nuevo", reason: "sin reemplazos válidos" },
    ]);
  });
});

describe("reflectPrompt", () => {
  test("con la memoria al 90 % pide compactar; por debajo del 85 % no", () => {
    const small = reflectPrompt("Kai", "- Hecho corto", "User: hola\nKai: hola");
    expect(small).not.toContain("replaces");

    const nearFull = `- ${"a".repeat(Math.floor(MEMORY_MAX * 0.9) - 2)}`;
    const compact = reflectPrompt("Kai", nearFull, "User: hola\nKai: hola");
    expect(compact).toContain("replaces");
    expect(compact).toContain("compaction");
  });
});

describe("MemoryReflector y protocolo memory.*", () => {
  test("auto-reflect al detener sesión solo si reflect=true; deduce duplicados y resuelve approve/reject", async () => {
    const calls: string[] = [];
    const t = await startTestHub({
      reflectAsk: async (_rt, _name, model, prompt) => {
        calls.push(model);
        expect(prompt).toContain("Usa TextField de shared");
        return JSON.stringify({
          proposals: [
            { line: "- Usa TextField de shared", reason: "duplicada de MEMORY.md" },
            { line: "- Ejecuta ./gradlew --stop tras compilar", reason: "libera RAM" },
          ],
        });
      },
    });
    current = t;

    // Por defecto reflect=false: detener no llama al modelo ni crea propuestas.
    const sOff = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "hola" })) as { id: string };
    t.runtime.last.reply("hola");
    await Bun.sleep(10);
    await t.client.request("session.stop", { sessionId: sOff.id });
    await Bun.sleep(20);
    expect(calls).toEqual([]);
    expect(await t.client.request("memory.proposals.list", {})).toEqual([]);

    // Activamos reflect=true en una persona con memoria previa.
    mkdirSync(join(t.personasDir, "mia"), { recursive: true });
    writeFileSync(join(t.personasDir, "mia", "persona.yaml"), "id: mia\nname: Mia\nrole: worker\nmodel: haiku\nreflect: true\n");
    mkdirSync(join(t.personasDir, "mia", "memory"), { recursive: true });
    writeFileSync(join(t.personasDir, "mia", "memory", "MEMORY.md"), "- Usa TextField de shared\n");

    const changed: { id: string; status: string }[] = [];
    t.client.onAny((m) => { if (m.type === "memory.proposal.changed") changed.push(m.payload as { id: string; status: string }); });

    const sOn = (await t.client.request("session.start", { personaId: "mia", projectDir: t.projectDir, text: "compila android" })) as { id: string };
    t.runtime.last.reply("Listo, corrí ./gradlew --stop al final.");
    await Bun.sleep(10);
    await t.client.request("session.stop", { sessionId: sOn.id });
    await Bun.sleep(30);

    expect(calls.length).toBe(1);
    const pending = (await t.client.request("memory.proposals.list", { personaId: "mia", status: "pending" })) as { id: string; line: string; status: string }[];
    expect(pending).toHaveLength(1);
    expect(pending[0]!.line).toBe("- Ejecuta ./gradlew --stop tras compilar");
    expect(changed.map((c) => c.status)).toEqual(["pending"]);

    // Aprobar añade la línea a MEMORY.md y emite memory.proposal.changed.
    const approved = (await t.client.request("memory.proposal.resolve", { proposalId: pending[0]!.id, decision: "approve" })) as { status: string; resolvedAt: number };
    expect(approved.status).toBe("approved");
    expect(approved.resolvedAt).toBeNumber();
    expect((await t.client.request("persona.get", { personaId: "mia" }) as { memory: string }).memory).toContain("- Ejecuta ./gradlew --stop tras compilar");
    expect(changed.map((c) => c.status)).toEqual(["pending", "approved"]);

    // Resolver otra vez da not_pending.
    expect(await rejectionOf(t.client.request("memory.proposal.resolve", { proposalId: pending[0]!.id, decision: "reject" }))).toMatchObject({ code: "not_pending" });
  });

  test("reflect manual, reject sin tocar MEMORY.md y rechazo si MEMORY.md está lleno", async () => {
    const t = await startTestHub({
      reflectAsk: async () => JSON.stringify({ proposals: [{ line: "- Prefiere Bun sobre Node", reason: "stack del hub" }] }),
    });
    current = t;

    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "usa bun" })) as { id: string };
    t.runtime.last.reply("Hecho con bun.");
    await Bun.sleep(10);

    const created = (await t.client.request("memory.reflect", { sessionId: s.id })) as { id: string }[];
    expect(created).toHaveLength(1);

    // Reject deja MEMORY.md intacto.
    const before = (await t.client.request("persona.get", { personaId: "kai" }) as { memory: string }).memory;
    const rej = (await t.client.request("memory.proposal.resolve", { proposalId: created[0]!.id, decision: "reject" })) as { status: string };
    expect(rej.status).toBe("rejected");
    expect((await t.client.request("persona.get", { personaId: "kai" }) as { memory: string }).memory).toBe(before);

    // Si MEMORY.md no cabe al aprobar, falla con memory_full y conserva pending.
    const s2 = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "otra" })) as { id: string };
    t.runtime.last.reply("otra");
    await Bun.sleep(10);
    const created2 = (await t.client.request("memory.reflect", { sessionId: s2.id })) as { id: string }[];
    const fullMem = "x".repeat(MEMORY_MAX - 5);
    const profile = await t.client.request("persona.get", { personaId: "kai" }) as Record<string, unknown>;
    await t.client.request("persona.save", { profile: { ...profile, memory: fullMem }, create: false });
    expect(await rejectionOf(t.client.request("memory.proposal.resolve", { proposalId: created2[0]!.id, decision: "approve" }))).toMatchObject({ code: "memory_full" });
    expect(((await t.client.request("memory.proposals.list", { status: "pending" })) as { id: string }[]).map((p) => p.id)).toEqual([created2[0]!.id]);
  });

  test("aprobar una propuesta de compactación quita replaces, añade line y valida MEMORY_MAX sobre el resultado", async () => {
    const old1 = `- Detalle largo uno: ${"a".repeat(160)}`;
    const old2 = `- Detalle largo dos: ${"b".repeat(160)}`;
    const keep = `- Mantener: ${"c".repeat(MEMORY_MAX - old1.length - old2.length - 40)}`;
    const initialMem = [old1, old2, keep].join("\n");
    let capturedPrompt = "";

    const t = await startTestHub({
      reflectAsk: async (_rt, _name, _model, prompt) => {
        capturedPrompt = prompt;
        return JSON.stringify({
          proposals: [
            {
              line: "- Detalles uno y dos resumidos",
              reason: "compactar memoria cerca del límite",
              replaces: [old1, old2, "- Línea inexistente que debe descartarse"],
            },
          ],
        });
      },
    });
    current = t;

    const profile = await t.client.request("persona.get", { personaId: "kai" }) as Record<string, unknown>;
    await t.client.request("persona.save", { profile: { ...profile, memory: initialMem }, create: false });

    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "compacta" })) as { id: string };
    t.runtime.last.reply("ok");
    await Bun.sleep(10);

    const created = (await t.client.request("memory.reflect", { sessionId: s.id })) as { id: string; replaces?: string[] }[];
    expect(capturedPrompt).toContain("replaces");
    expect(created).toHaveLength(1);
    expect(created[0]!.replaces).toEqual([old1, old2]);

    const approved = (await t.client.request("memory.proposal.resolve", { proposalId: created[0]!.id, decision: "approve" })) as { status: string };
    expect(approved.status).toBe("approved");

    const updated = (await t.client.request("persona.get", { personaId: "kai" }) as { memory: string }).memory;
    expect(updated).not.toContain(old1);
    expect(updated).not.toContain(old2);
    expect(updated).toContain(keep);
    expect(updated).toContain("- Detalles uno y dos resumidos");
  });
});
