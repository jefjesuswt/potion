import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { hasIndependentPass } from "../src/board/card-rules.ts";
import { Card, ClientResponses, HubMessages, PersonaSummary, SessionSummary } from "../src/protocol/index.ts";

// Contrato: los fixtures que usa la UI deben validar contra los esquemas del hub.
const dir = join(import.meta.dir, "../../protocol/examples");
const load = (name: string) => JSON.parse(readFileSync(join(dir, name), "utf8"));

describe("protocol/examples", () => {
  test.each([
    ["personas.json", z.array(PersonaSummary)],
    ["sessions.json", z.array(SessionSummary)],
    ["permissions.json", z.array(HubMessages["permission.requested"])],
    ["session-events.json", z.array(HubMessages["session.event"])],
    ["turn-context.json", z.array(HubMessages["session.event"])],
    ["system-messages.json", z.array(HubMessages["session.event"])],
    ["agent-threads.json", z.object({ sessions: z.array(SessionSummary), personas: z.array(PersonaSummary), events: z.array(HubMessages["session.event"]) })],
    ["user-message-attachments.json", z.array(HubMessages["session.event"])],
    ["quota.json", HubMessages.quota],
    ["board.json", z.array(Card)],
    ["folders.json", ClientResponses["fs.list"]],
    ["github-repos.json", ClientResponses["github.repos"]],
    ["session-changes.json", ClientResponses["session.changes"]],
    ["persona-memory.json", ClientResponses["persona.memory"]],
    ["background-commands.json", ClientResponses["commands.list"]],
    ["terminal-open.json", ClientResponses["terminal.open"]],
    ["evals.json", ClientResponses["evals.list"]],
    ["routines.json", ClientResponses["routines.list"]],
    ["memory-proposals.json", ClientResponses["memory.proposals.list"]],
    ["plan-reviews.json", ClientResponses["plans.list"]],
    ["plan-version.json", ClientResponses["plan.version"]],
    ["question-sets.json", ClientResponses["questions.list"]],
    ["browser-state.json", ClientResponses["browser.open"]],
    ["browser-frame.json", HubMessages["browser.frame"]],
    ["artifacts.json", ClientResponses["artifacts.list"]],
    ["loose-runtimes.json", ClientResponses["loose.runtimes"]],
    ["loose-sessions.json", ClientResponses["loose.list"]],
    ["loose-history.json", ClientResponses["loose.history"]],
    ["debates.json", ClientResponses["debates.list"]],
    ["nodes.json", ClientResponses["nodes.list"]],
    ["session-connectors.json", HubMessages["session.connectors"]],
    ["session-crew.json", HubMessages["session.crew"]],
    ["deploy-status.json", ClientResponses["deploy.status"]],
  ] as const)("%s cumple el esquema", (file, schema) => {
    const result = (schema as z.ZodType).safeParse(load(file));
    expect(result.success ? "ok" : JSON.stringify(result.error.issues)).toBe("ok");
  });

  test("board.json: las tarjetas verificadas o hechas cumplen el guardrail del PASS independiente", () => {
    const cards = z.array(Card).parse(load("board.json"));
    for (const c of cards.filter((c) => c.status === "verified" || c.status === "done")) {
      expect({ id: c.id, ...hasIndependentPass(c) }).toEqual({ id: c.id, ok: true });
    }
  });
});
