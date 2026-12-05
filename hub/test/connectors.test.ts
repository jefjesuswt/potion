import { afterEach, describe, expect, test } from "bun:test";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("conectores de la sesión (panel Agent → Connectors)", () => {
  test("vacío hasta que el runtime los anuncia; luego se piden y se avisan con session.connectors", async () => {
    current = await startTestHub();
    const s = (await current.client.request("session.start", { personaId: "kai" })) as { id: string };
    expect(await current.client.request("session.connectors", { sessionId: s.id })).toEqual([]);

    const event = current.client.waitFor("session.connectors");
    const list = [{ name: "potion", status: "connected", source: "sdk" }, { name: "github", status: "needs-auth", source: "user" }];
    current.runtime.last.cb.onConnectors?.(list);
    expect(await event).toEqual({ sessionId: s.id, connectors: list });
    expect(await current.client.request("session.connectors", { sessionId: s.id })).toEqual(list);
  });

  test("una sesión desconocida no tiene conectores", async () => {
    current = await startTestHub();
    expect(await current.client.request("session.connectors", { sessionId: "nada" })).toEqual([]);
  });
});
