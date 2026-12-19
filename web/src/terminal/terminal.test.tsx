// Terminal (terminal-y-tareas.md): teclas, unión con la shell del hub y comandos.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { HubEvent } from "../client/hub.ts";
import { BackgroundCommands } from "./BackgroundCommands.tsx";
import { keySequence, withCtrl } from "./keys.ts";
import { SHELL_KEY, ShellSession, type ShellState } from "./ShellSession.ts";
import { liveCommand, shownCommands, type BackgroundCommand } from "./commands.ts";

describe("keys", () => {
  test("Ctrl turns a character into its control byte and leaves the rest alone", () => {
    expect([withCtrl("c"), withCtrl("C"), withCtrl("["), withCtrl(" "), withCtrl("/")]).toEqual(["\x03", "\x03", "\x1b", "\x00", "\x1f"]);
    expect([withCtrl("1"), withCtrl("pasted")]).toEqual(["1", "pasted"]);
  });
  test("arrows follow the cursor mode of the program, and Ctrl its modifier", () => {
    expect(keySequence("Up", false, false)).toBe("\x1b[A");
    expect(keySequence("Left", true, false)).toBe("\x1bOD");
    expect(keySequence("Right", true, true)).toBe("\x1b[1;5C");
    expect(keySequence("Ctrl", false, false)).toBeNull();
  });
});

function setup(saved?: string) {
  const store = new Map<string, string>(saved ? [[SHELL_KEY, saved]] : []);
  const asked: Array<{ type: string; payload: Record<string, unknown> }> = [];
  const written: string[] = [];
  const states: ShellState[] = [];
  let emit: (e: HubEvent) => void = () => undefined;
  let flush: () => void = () => undefined;
  const answers: Array<{ ok: (v: unknown) => void; fail: (e: Error) => void }> = [];
  const screen = { cols: 40, rows: 20, reset: () => void written.push("<reset>"), write: (d: string, done?: () => void) => { written.push(d); if (done) flush = done; } };
  const session = new ShellSession(
    screen,
    ((type: string, payload: Record<string, unknown>) => {
      asked.push({ type, payload });
      return type === "terminal.open" ? new Promise((ok, fail) => answers.push({ ok, fail })) : Promise.resolve();
    }) as never,
    (fn) => ((emit = fn), () => (emit = () => undefined)),
    (s) => states.push(s),
    { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
  );
  return { store, asked, written, states, screen, session, answers, emit: (e: HubEvent) => emit(e), flush: () => flush() };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const out = (terminalId: string, data: string): HubEvent => ({ type: "terminal.output", payload: { terminalId, data } });

describe("shell session", () => {
  test("resumes the saved shell: paints its backlog once and ignores other shells", async () => {
    const s = setup("old");
    void s.session.attach();
    await tick();
    expect(s.asked[0]).toEqual({ type: "terminal.open", payload: { cols: 40, rows: 20, terminalId: "old" } });
    s.emit(out("old", "already in the backlog"));
    s.answers[0]!.ok({ terminalId: "old", shell: "bash", backlog: "$ ls" });
    await tick();
    s.emit(out("old", "a.txt"));
    s.emit(out("other", "nope"));
    expect(s.written).toEqual(["<reset>", "$ ls", "a.txt"]);
    expect(s.session.state.phase).toBe("open");
  });

  test("the emulator's answers to an old backlog never reach the shell", async () => {
    const s = setup();
    void s.session.attach();
    await tick();
    s.answers[0]!.ok({ terminalId: "t", shell: "bash", backlog: "\x1b[6n" });
    await tick();
    s.session.send("\x1b[1;1R");
    s.flush();
    s.session.send("ls\r");
    expect(s.asked.slice(1)).toEqual([{ type: "terminal.input", payload: { terminalId: "t", data: "ls\r" } }]);
    expect(s.store.get(SHELL_KEY)).toBe("t");
  });

  test("a size change while opening is sent after, and repeated sizes are not", async () => {
    const s = setup();
    void s.session.attach();
    await tick();
    s.screen.cols = 50;
    s.session.resize();
    s.answers[0]!.ok({ terminalId: "t", shell: "bash", backlog: "" });
    await tick();
    s.session.resize();
    expect(s.asked.slice(1)).toEqual([{ type: "terminal.resize", payload: { terminalId: "t", cols: 50, rows: 20 } }]);
  });

  test("exit forgets the shell; while detached typing is dropped", async () => {
    const s = setup();
    void s.session.attach();
    await tick();
    s.answers[0]!.ok({ terminalId: "t", shell: "bash", backlog: "" });
    await tick();
    s.flush();
    s.emit({ type: "terminal.exit", payload: { terminalId: "t", exitCode: 0 } });
    expect(s.session.state.phase).toBe("ended");
    expect(s.store.has(SHELL_KEY)).toBe(false);
    s.session.send("x");
    expect(s.asked).toHaveLength(1);
  });

  test("closing before the answer keeps the shell for next time; an error is shown", async () => {
    const s = setup();
    void s.session.attach();
    await tick();
    s.session.dispose();
    s.answers[0]!.ok({ terminalId: "t", shell: "bash", backlog: "" });
    await tick();
    expect(s.store.get(SHELL_KEY)).toBe("t");
    expect(s.written).toEqual([]);
    const full = setup();
    void full.session.attach();
    await tick();
    full.answers[0]!.fail(new Error("There are already 8 terminals open."));
    await tick();
    expect(full.session.state).toEqual({ phase: "error", message: "There are already 8 terminals open." });
  });
});

describe("background commands", () => {
  const command = (commandId: string, status: BackgroundCommand["status"], startedAt: number): BackgroundCommand => ({ sessionId: "s", commandId, description: `cmd ${commandId}`, status, startedAt, endedAt: status === "running" ? null : startedAt });
  const commands = [command("a", "completed", 1), command("b", "running", 2), command("c", "failed", 3), command("d", "stopped", 4), command("e", "completed", 5)];
  test("every running one and the last three that ended", () => {
    expect(shownCommands(commands).map((c) => c.commandId)).toEqual(["b", "e", "d", "c"]);
  });
  test("the open command stays up to date, and dies with a hub that no longer knows it", () => {
    const [done, running] = commands as [BackgroundCommand, BackgroundCommand];
    expect(liveCommand([{ ...running, status: "failed" }], running).status).toBe("failed");
    expect(liveCommand([], running).status).toBe("stopped");
    expect(liveCommand([], done).status).toBe("completed");
  });
  test("rows say their state in words; no commands, no section", () => {
    const html = renderToStaticMarkup(<BackgroundCommands commands={commands} now={5} onOpen={() => {}} />);
    for (const t of ["Background commands", "1 running", "cmd b", "Running · now", "Failed · now", "Stopped · now", "Done · now"]) expect(html).toContain(t);
    expect(renderToStaticMarkup(<BackgroundCommands commands={[]} now={5} onOpen={() => {}} />)).toBe("");
  });
});
