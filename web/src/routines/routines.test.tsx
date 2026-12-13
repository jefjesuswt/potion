// Rutinas (rutinas.md): textos, editor, vista previa del cron, tarjeta y store.
import { afterEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { setHubRequest } from "../client/hub-request.ts";
import { isTimeZone, nextCronRuns } from "./cronPreview.ts";
import { RoutineCard } from "./RoutineCard.tsx";
import { RoutineEditor } from "./RoutineEditor.tsx";
import { RoutineRuns } from "./RoutineRuns.tsx";
import { buildDraft, fieldsOf, newRoutineDraft, previewSchedule, withCommand, withoutCommand } from "./routineForm.ts";
import {
  cardState,
  cronOf,
  describeSchedule,
  lastRunLine,
  nextLine,
  nextRunLabel,
  runMeta,
  runTitle,
  type Clock,
} from "./routineText.ts";
import { useRoutines } from "./store.ts";
import type { Routine, RoutineRun } from "./types.ts";

// Reloj UTC fijo: los textos no dependen de la zona de la maquina que corre el test.
const utc: Clock = (ms) => {
  const d = new Date(ms);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
    epochDay: Math.floor(ms / 86_400_000),
  };
};
const NOW = Date.UTC(2026, 11, 10, 12, 0); // Thu Dec 10 2026 12:00 UTC
const MIN = 60_000;
const H = 60 * MIN;

function routine(over: Partial<Routine> = {}): Routine {
  return {
    id: "rt-1",
    name: "Dependency audit",
    personaId: "kai",
    projectDir: "/home/user/coding/demo-app",
    prompt: "Check outdated dependencies.",
    schedule: { kind: "cron", expr: "0 9 * * 1-5" },
    enabled: true,
    lastRunAt: NOW - 3 * H,
    nextRunAt: NOW + 2 * H,
    lastStatus: "success",
    timezone: null,
    access: { edits: false, web: false, commands: [] },
    missedRuns: "run_once",
    notify: "on_failure",
    recent: ["success"],
    failureStreak: 0,
    lastSummary: "2 minor bumps, nothing risky",
    lastDurationMs: 42_000,
    createdAt: NOW - 100 * H,
    updatedAt: NOW - 3 * H,
    ...over,
  };
}

describe("schedule in words", () => {
  test("each kind reads like the feature map", () => {
    expect(describeSchedule({ kind: "cron", expr: "0 9 * * 1-5" })).toBe("Weekdays at 09:00");
    expect(describeSchedule({ kind: "weekly", dayOfWeek: 5, hour: 17, minute: 30 })).toBe("Every Friday at 17:30");
    expect(describeSchedule({ kind: "interval", everyMinutes: 120 })).toBe("Every 2 hours");
    expect(describeSchedule({ kind: "daily", hour: 9, minute: 0 })).toBe("Every day at 09:00");
    expect(describeSchedule({ kind: "once", at: Date.UTC(2026, 11, 4, 10, 0) }, utc)).toBe("Once on Dec 4 at 10:00");
    expect(describeSchedule({ kind: "cron", expr: "*/15 * * * *" })).toBe("Every 15 minutes");
    expect(describeSchedule({ kind: "cron", expr: "0 9 1 * *" })).toBe("Custom schedule");
  });
  test("cron equivalent only for calendar schedules", () => {
    expect(cronOf({ kind: "weekly", dayOfWeek: 5, hour: 17, minute: 30 })).toBe("30 17 * * 5");
    expect(cronOf({ kind: "interval", everyMinutes: 60 })).toBeNull();
  });
});

describe("next and last run", () => {
  test("next run labels", () => {
    expect(nextRunLabel(NOW + 2 * H, NOW, utc)).toBe("Next in 2 h");
    expect(nextRunLabel(Date.UTC(2026, 11, 11, 9, 0), NOW, utc)).toBe("Next tomorrow at 09:00");
    expect(nextRunLabel(Date.UTC(2026, 11, 14, 17, 30), NOW, utc)).toBe("Next Mon at 17:30");
    expect(nextRunLabel(Date.UTC(2026, 11, 10, 9, 0), NOW, utc)).toBe("Overdue since 09:00");
    expect(nextRunLabel(null, NOW, utc)).toBe("No next run");
  });
  test("paused says no next run; own time zone says your time", () => {
    expect(nextLine(routine({ enabled: false }), NOW, utc)).toBe("No next run");
    expect(nextLine(routine({ timezone: "America/Caracas" }), NOW, utc)).toBe("Next in 2 h · your time");
  });
  test("last run line with duration and summary", () => {
    expect(lastRunLine(routine(), NOW)).toBe('Last run 3 h ago · 42 s · "2 minor bumps, nothing risky"');
    expect(lastRunLine(routine({ lastRunAt: null }), NOW)).toBe("Never run yet");
  });
});

describe("card state", () => {
  test("running > paused > failing > done > overdue > none", () => {
    expect(cardState(routine({ lastStatus: "running", enabled: false }), NOW)).toBe("Running");
    expect(cardState(routine({ enabled: false, failureStreak: 3 }), NOW)).toBe("Paused");
    expect(cardState(routine({ failureStreak: 2 }), NOW)).toBe("Failing");
    expect(cardState(routine({ schedule: { kind: "once", at: NOW - H }, nextRunAt: null }), NOW)).toBe("Done");
    expect(cardState(routine({ nextRunAt: NOW - 16 * MIN }), NOW)).toBe("Overdue");
    expect(cardState(routine({ nextRunAt: NOW - 10 * MIN }), NOW)).toBeNull();
    expect(cardState(routine(), NOW)).toBeNull();
  });
});

describe("editor fields", () => {
  test("a new routine is weekdays at 9, enabled and read-only", () => {
    const f = fieldsOf(newRoutineDraft("ada"));
    expect(f.kind).toBe("cron");
    expect(f.cron).toBe("0 9 * * 1-5");
    expect(f.enabled).toBe(true);
    expect(f.access).toEqual({ edits: false, web: false, commands: [] });
  });
  test("validation says the first problem in words", () => {
    const f = fieldsOf(newRoutineDraft("ada"));
    expect(buildDraft(f)).toEqual({ ok: false, error: "The routine needs a name." });
    expect(buildDraft({ ...f, name: "x" })).toEqual({ ok: false, error: "Say what the routine should do." });
    expect(buildDraft({ ...f, name: "x", prompt: "p", kind: "daily", hour: "25" })).toEqual({ ok: false, error: "Check the schedule: hour 0–23" });
    expect(buildDraft({ ...f, name: "x", prompt: "p", kind: "once", once: "tomorrow" })).toEqual({
      ok: false,
      error: "Check the schedule: use YYYY-MM-DD HH:MM",
    });
  });
  test("builds the draft for routine.save", () => {
    const f = { ...fieldsOf(newRoutineDraft("kai")), name: " Audit ", prompt: "p", kind: "weekly" as const, dayOfWeek: 5, hour: "17", minute: "30", timezone: "Europe/Madrid" };
    const r = buildDraft(withCommand(withCommand(f, "git status"), "git status"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.name).toBe("Audit");
    expect(r.draft.schedule).toEqual({ kind: "weekly", dayOfWeek: 5, hour: 17, minute: 30 });
    expect(r.draft.timezone).toBe("Europe/Madrid");
    expect(r.draft.projectDir).toBeNull();
    expect(r.draft.access.commands).toEqual(["git status"]);
    expect(withoutCommand(withCommand(f, "ls"), 0).access.commands).toEqual([]);
    expect("id" in r.draft).toBe(false);
  });
  test("live preview falls back to defaults", () => {
    const f = fieldsOf(newRoutineDraft("kai"));
    expect(previewSchedule({ ...f, kind: "interval", every: "" }, NOW)).toEqual({ kind: "interval", everyMinutes: 60 });
    expect(previewSchedule({ ...f, cron: " " }, NOW)).toEqual({ kind: "cron", expr: "0 9 * * 1-5" });
  });
});

describe("cron preview", () => {
  test("next three weekday runs in a time zone", () => {
    const runs = nextCronRuns("0 9 * * 1-5", NOW, 3, "UTC")!;
    expect(runs.map((t) => new Date(t).toISOString())).toEqual([
      "2026-12-11T09:00:00.000Z",
      "2026-12-14T09:00:00.000Z",
      "2026-12-15T09:00:00.000Z",
    ]);
  });
  test("steps, lists and other zones", () => {
    expect(nextCronRuns("*/20 * * * *", NOW, 3, "UTC")!.map((t) => new Date(t).toISOString().slice(11, 16))).toEqual(["12:20", "12:40", "13:00"]);
    // 09:00 en Caracas (UTC-4) son las 13:00 UTC.
    expect(new Date(nextCronRuns("0 9 * * *", NOW, 1, "America/Caracas")![0]!).toISOString()).toBe("2026-12-10T13:00:00.000Z");
  });
  test("nonsense is null", () => {
    expect(nextCronRuns("every day", NOW)).toBeNull();
    expect(nextCronRuns("61 * * * *", NOW)).toBeNull();
    expect(nextCronRuns("0 9 * * *", NOW, 3, "Mars/Olympus")).toBeNull();
  });
});

describe("runs", () => {
  const run = (over: Partial<RoutineRun> = {}): RoutineRun => ({
    id: "run-1",
    routineId: "rt-1",
    sessionId: "s-1",
    trigger: "manual",
    status: "success",
    startedAt: NOW - 5 * MIN,
    endedAt: NOW - 5 * MIN + 17_000,
    summary: "ok",
    error: null,
    ...over,
  });
  test("meta and title", () => {
    expect(runMeta(run(), NOW)).toBe("5 min ago · manual · 17 s");
    expect(runMeta(run({ trigger: "schedule", endedAt: null }), NOW)).toBe("5 min ago · scheduled");
    expect(runTitle(run(), [{ id: "s-1", title: "Kai · Dependency audit" }])).toBe("Dependency audit");
    expect(runTitle(run({ sessionId: null }), [])).toBe("Run");
  });
  test("history lists missed runs too, with their tags", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RoutineRuns
          routineId="rt-1"
          routineName="Audit"
          runs={[run(), run({ id: "run-2", status: "missed", sessionId: null, summary: null }), run({ id: "run-3", status: "error", error: "npm: not allowed" })]}
          loading={false}
          now={NOW}
          sessions={[]}
          onClose={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-testid="routine_runs_rt-1"');
    expect(html).toContain("Run history · Audit");
    expect(html).toContain("Missed while the hub was off");
    expect(html).toContain("npm: not allowed");
    expect(html).toContain("Succeeded");
  });
});

describe("card markup", () => {
  const html = (r: Routine) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <RoutineCard
          routine={r}
          persona={{ id: "kai", name: "Kai", role: "worker", color: "teal" }}
          now={NOW}
          historyOpen={false}
          onToggle={() => undefined}
          onRunNow={() => undefined}
          onEdit={() => undefined}
          onHistory={() => undefined}
        />
      </MemoryRouter>,
    );
  test("every block of the feature map has its tag", () => {
    const out = html(routine({ access: { edits: true, web: true, commands: ["git status"] }, timezone: "America/Caracas" }));
    for (const tag of ["routine_item_", "routine_toggle_", "routine_schedule_", "routine_trigger_", "routine_prompt_", "routine_access_", "routine_footer_", "routine_recent_", "routine_run_", "routine_edit_", "routine_runs_toggle_"]) {
      expect(out).toContain(`data-testid="${tag}rt-1"`);
    }
    expect(out).toContain("Kai · Worker · demo-app");
    expect(out).toContain("0 9 * * 1-5 · America/Caracas");
    expect(out).toContain("On schedule, or by hand");
    expect(out).toContain("Edits files");
    expect(out).toContain("git status");
    expect(out).not.toContain(">On<");
  });
  test("paused card: pill, dimmed and no next run", () => {
    const out = html(routine({ enabled: false, projectDir: null }));
    expect(out).toContain(">Paused<");
    expect(out).toContain("rt-card--paused");
    expect(out).toContain("No next run");
    expect(out).toContain("Kai · Worker · No environment");
  });
  test("failing card shows the error summary in red", () => {
    const out = html(routine({ failureStreak: 2, lastStatus: "error", lastSummary: "npm audit failed" }));
    expect(out).toContain(">Failing<");
    expect(out).toContain("rt-card__last-text--err");
  });
});

describe("editor markup", () => {
  test("sections in order, no enabled switch, cron preview", () => {
    const out = renderToStaticMarkup(
      <RoutineEditor
        draft={newRoutineDraft("kai")}
        personas={[{ id: "kai", name: "Kai", role: "worker" }]}
        recentFolders={[]}
        hubError="Invalid cron expression: bad"
        onSave={() => undefined}
        onDelete={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    const order = ["routine_basics", "routine_schedule_editor", "routine_does", "routine_access_editor", "routine_delivery_editor"].map((t) =>
      out.indexOf(`data-testid="${t}"`),
    );
    expect(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1]!))).toBe(true);
    expect(out).toContain('data-testid="routine_cron_next"');
    expect(out).toContain("Invalid cron expression: bad");
    expect(out).not.toContain("routine_enabled");
    expect(out).not.toContain('data-testid="routine_delete"');
    expect(out).not.toContain("<select");
  });
});

describe("time zone in the editor", () => {
  test("a misspelled zone warns about the zone, not the cron", () => {
    expect(isTimeZone("")).toBe(true);
    expect(isTimeZone("Europe/Madrid")).toBe(true);
    expect(isTimeZone("America/Caracs")).toBe(false);
    const out = renderToStaticMarkup(
      <RoutineEditor
        draft={{ ...newRoutineDraft("kai"), timezone: "America/Caracs" }}
        personas={[]}
        recentFolders={[]}
        hubError={null}
        onSave={() => undefined}
        onDelete={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(out).toContain('data-testid="routine_timezone_warning"');
    expect(out).not.toContain("look like a cron");
    expect(out).toContain('data-testid="routine_cron_next"');
  });
  test("an existing routine shows Delete, not the confirmation yet", () => {
    const out = renderToStaticMarkup(
      <RoutineEditor
        draft={{ ...newRoutineDraft("kai"), id: "rt-1", name: "x", prompt: "p" }}
        personas={[]}
        recentFolders={[]}
        hubError={null}
        onSave={() => undefined}
        onDelete={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(out).toContain('data-testid="routine_delete"');
    expect(out).not.toContain("routine_delete_confirm");
  });
});

describe("store", () => {
  afterEach(() => {
    setHubRequest(null);
    useRoutines.setState({ routines: [], loaded: false, loadError: null, runs: {} });
  });
  test("events upsert and delete; save and run go to the hub", async () => {
    const calls: Array<[string, unknown]> = [];
    setHubRequest(async <T,>(type: string, payload: unknown) => {
      calls.push([type, payload]);
      if (type === "routines.list") return [routine()] as T;
      if (type === "routine.run") return { id: "run-9", routineId: "rt-1" } as T;
      return routine({ name: "Saved" }) as T;
    });
    await useRoutines.getState().load();
    expect(useRoutines.getState().routines.map((r) => r.id)).toEqual(["rt-1"]);
    useRoutines.getState().applyEvent("routine.changed", routine({ id: "rt-2", createdAt: NOW }));
    expect(useRoutines.getState().routines.map((r) => r.id)).toEqual(["rt-1", "rt-2"]);
    useRoutines.getState().applyEvent("routine.deleted", { routineId: "rt-2" });
    expect(useRoutines.getState().routines.map((r) => r.id)).toEqual(["rt-1"]);
    await useRoutines.getState().runNow("rt-1");
    expect(useRoutines.getState().runs["rt-1"]?.[0]?.id).toBe("run-9");
    await useRoutines.getState().save({ ...newRoutineDraft("kai"), id: "rt-1", name: "Saved", prompt: "p" });
    expect(useRoutines.getState().routines[0]?.name).toBe("Saved");
    expect(calls.map((c) => c[0])).toEqual(["routines.list", "routine.run", "routine.save"]);
  });
  test("a load failure is kept to show it", async () => {
    setHubRequest(async () => {
      throw new Error("Not connected to hub");
    });
    await useRoutines.getState().load();
    expect(useRoutines.getState().loadError).toBe("Not connected to hub");
  });
});
