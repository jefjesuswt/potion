// Borrador por chat: se guarda, vuelve, se borra al quedar vacio y nunca
// pierde un adjunto en silencio.
import { afterEach, describe, expect, test } from "bun:test";
import { draftKey, loadDraft, lostNotice, pruneDrafts, readDraft, saveDraft, updateDraft, useDrafts } from "./composerDraft.ts";

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (n: number) => [...data.keys()][n] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const file = { id: "a-1", name: "shot.png", size: 2048, kind: "image" as const };

describe("composer draft", () => {
  test("text and attachments come back for the same chat only", () => {
    const s = memory();
    expect(saveDraft("s1", { text: "half a thought", files: [file] }, s)).toBe(true);
    expect(loadDraft("s1", s)).toEqual({ draft: { text: "half a thought", files: [file] }, lost: 0 });
    expect(loadDraft("s2", s)).toEqual({ draft: { text: "", files: [] }, lost: 0 });
  });

  test("an empty draft (after sending) removes the entry", () => {
    const s = memory();
    saveDraft("s1", { text: "x", files: [] }, s);
    saveDraft("s1", { text: "", files: [] }, s);
    expect(s.data.has(draftKey("s1"))).toBe(false);
  });

  test("unreadable attachments are counted, not dropped silently", () => {
    const s = memory();
    s.setItem(draftKey("s1"), JSON.stringify({ text: "hi", files: [file, { id: "b", name: "x" }, null] }));
    const r = loadDraft("s1", s);
    expect(r.draft.files).toEqual([file]);
    expect(r.lost).toBe(2);
    expect(lostNotice(r.lost)).toBe("2 attachments couldn't be restored");
    expect(lostNotice(1)).toBe("1 attachment couldn't be restored");
  });

  test("corrupt storage reads as an empty draft", () => {
    const s = memory();
    s.setItem(draftKey("s1"), "{nope");
    expect(loadDraft("s1", s).draft).toEqual({ text: "", files: [] });
  });

  test("a full or missing store reports that the draft was not saved", () => {
    const full = memory();
    full.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(saveDraft("s1", { text: "x", files: [] }, full)).toBe(false);
    expect(saveDraft("s1", { text: "x", files: [] }, null)).toBe(false);
  });
});

describe("draft store", () => {
  const before = (globalThis as { window?: unknown }).window;
  afterEach(() => {
    (globalThis as { window?: unknown }).window = before;
    useDrafts.setState({ by: {} });
  });

  test("an upload that ends after leaving the chat lands in that chat's draft", () => {
    const s = memory();
    (globalThis as { window?: unknown }).window = { localStorage: s };
    useDrafts.setState({ by: {} });
    updateDraft("s1", () => ({ text: "look" }));
    updateDraft("s1", (c) => ({ uploading: c.uploading + 1 }));
    // El usuario sale y vuelve: un compositor nuevo lee el mismo borrador.
    expect(readDraft("s1").uploading).toBe(1);
    updateDraft("s1", (c) => ({ files: [...c.files, file], uploading: c.uploading - 1 }));
    updateDraft("s1", (c) => ({ text: c.text + "!" }));
    expect(readDraft("s1")).toMatchObject({ text: "look!", files: [file], uploading: 0 });
    expect(loadDraft("s1", s).draft.files).toEqual([file]);
  });

  test("draft_not_saved does not cover another notice and goes away once saving works", () => {
    const s = memory();
    const real = s.setItem;
    let broken = true;
    s.setItem = (k, v) => {
      if (broken) throw new Error("QuotaExceededError");
      real(k, v);
    };
    (globalThis as { window?: unknown }).window = { localStorage: s };
    useDrafts.setState({ by: {} });
    updateDraft("s1", () => ({ text: "a" }));
    expect(readDraft("s1").notice?.testid).toBe("draft_not_saved");
    updateDraft("s1", () => ({ notice: { testid: "attach_unsupported", text: "File type not supported" } }));
    updateDraft("s1", () => ({ text: "ab" }));
    expect(readDraft("s1").notice?.testid).toBe("attach_unsupported");
    updateDraft("s1", () => ({ notice: { testid: "draft_not_saved", text: "" } }));
    broken = false;
    updateDraft("s1", () => ({ text: "abc" }));
    expect(readDraft("s1").notice).toBeNull();
  });

  test("drafts untouched for 30 days are pruned", () => {
    const s = memory();
    const day = 24 * 60 * 60_000;
    s.setItem(draftKey("old"), JSON.stringify({ text: "x", files: [], savedAt: 0 }));
    s.setItem(draftKey("fresh"), JSON.stringify({ text: "y", files: [], savedAt: 29 * day }));
    s.setItem("potion_theme", "dark");
    pruneDrafts(s, 31 * day);
    expect([...s.data.keys()].sort()).toEqual([draftKey("fresh"), "potion_theme"].sort());
  });
});
