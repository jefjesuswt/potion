// Borrador por chat: se guarda, vuelve, se borra al quedar vacio y nunca
// pierde un adjunto en silencio.
import { describe, expect, test } from "bun:test";
import { draftKey, loadDraft, lostNotice, saveDraft } from "./composerDraft.ts";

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
