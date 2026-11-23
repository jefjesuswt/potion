import { describe, expect, test } from "bun:test";
import { HUMAN_CONTEXT, Router } from "../src/api/router.ts";
import { ClientMessages, ClientResponses } from "../src/protocol/index.ts";
import { rejectionOf } from "./fakes/rejection.ts";

describe("contrato de respuestas", () => {
  test("cada mensaje del cliente tiene su esquema de respuesta", () => {
    expect(Object.keys(ClientResponses).sort()).toEqual(Object.keys(ClientMessages).sort());
  });

  test("una respuesta fuera de contrato no llega a la app: se corta como internal", async () => {
    const router = new Router().register({ "personas.list": () => [{ id: "kai" }] as never });
    const silence = console.error;
    console.error = () => {};
    try {
      expect(await rejectionOf(router.dispatch("personas.list", {}, HUMAN_CONTEXT))).toMatchObject({ code: "internal" });
    } finally {
      console.error = silence;
    }
  });

  test("los campos de más se eliminan antes de responder (no se filtra estado interno)", async () => {
    const router = new Router().register({
      "personas.list": () => [{ id: "kai", name: "Kai", role: "worker", model: "sonnet", runtime: "claude", soul: "secreto", dir: "/home/x" }] as never,
    });
    expect(await router.dispatch("personas.list", {}, HUMAN_CONTEXT)).toEqual([{ id: "kai", name: "Kai", role: "worker", model: "sonnet", runtime: "claude" }]);
  });

  test("las respuestas vacías salen como null", async () => {
    const router = new Router().register({ "session.stop": () => undefined });
    expect(await router.dispatch("session.stop", { sessionId: "s" }, HUMAN_CONTEXT)).toBeNull();
  });
});
