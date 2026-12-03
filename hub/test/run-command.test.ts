import { describe, expect, test } from "bun:test";
import { runCommandAsync, spawnAndWait, spawnLines } from "../src/shared/run-command.ts";

const sh = (script: string) => ["sh", "-c", script];

describe("spawnAndWait", () => {
  test("da código, stdout y stderr; recibe stdin y el env se suma al del hub", async () => {
    const r = await spawnAndWait(sh('read x; echo "$x $POTION_T $HOME" ; echo oops >&2; exit 3'), { stdin: "hola\n", env: { POTION_T: "t" } });
    expect(r.code).toBe(3);
    expect(r.out.trim()).toBe(`hola t ${process.env.HOME}`);
    expect(r.err.trim()).toBe("oops");
  });

  test("pasado el tiempo, mata el proceso y el código es null", async () => {
    const r = await spawnAndWait(sh("sleep 5"), { timeoutMs: 50 });
    expect(r.code).toBeNull();
  });

  test("un ejecutable que no existe lanza; runCommandAsync lo convierte en ok: false", async () => {
    await expect(spawnAndWait(["potion-no-existe-xyz"])).rejects.toThrow();
    const r = await runCommandAsync(["potion-no-existe-xyz"]);
    expect(r.ok).toBe(false);
  });
});

describe("spawnLines", () => {
  test("da stdout línea a línea y el stdin llega al proceso", async () => {
    const p = spawnLines(sh("cat; echo fin"), { stdin: "a\nb\n" });
    const lines: string[] = [];
    for await (const l of p.lines) lines.push(l);
    expect(lines).toEqual(["a", "b", "fin"]);
    expect(await p.exited).toBe(0);
  });
});
