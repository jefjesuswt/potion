import { expect, test } from "bun:test";
import { SessionQueries } from "../src/sessions/session-queries.ts";
import { openDatabase } from "../src/store/database.ts";
import { EventRepository } from "../src/store/event-repository.ts";
import { SessionRepository, type SessionRecord } from "../src/store/session-repository.ts";

const record = (id: string): SessionRecord => ({
  id, personaId: "nova", projectDir: "/p", title: "Nova · x", state: "idle", runtimeSessionId: null,
  parentSessionId: null, model: "m", effort: null, permissionMode: "default", createdAt: 1, updatedAt: 1,
});

test("la lista trae el último mensaje de cada sesión, tuyo o del agente, sin herramientas ni cierres", () => {
  const db = openDatabase(":memory:");
  const sessions = new SessionRepository(db);
  const events = new EventRepository(db);
  for (const id of ["a", "b", "c"]) sessions.insert(record(id));
  events.append("a", 1, { kind: "user_message", text: "hola", mode: "queue" });
  events.append("a", 2, { kind: "text", messageId: "m1", text: "¡Hola! ¿En qué te ayudo?" });
  events.append("a", 3, { kind: "turn_end", outcome: "success" } as never);
  events.append("b", 4, { kind: "text", messageId: "m2", text: "x".repeat(500) });
  events.append("b", 5, { kind: "user_message", text: "otra cosa", mode: "queue" });
  const byId = Object.fromEntries(new SessionQueries(sessions, events).list().map((s) => [s.id, s.preview]));
  expect(byId).toEqual({ a: "¡Hola! ¿En qué te ayudo?", b: "otra cosa", c: undefined });
  events.append("c", 6, { kind: "text", messageId: "m3", text: "y".repeat(500) });
  expect(new SessionQueries(sessions, events).list().find((s) => s.id === "c")!.preview).toHaveLength(200);
});
