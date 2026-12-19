import { describe, expect, test } from "bun:test";
import { onLinkError, SignedLinkCache } from "./signedLinkCache.ts";

describe("signed link cache", () => {
  test("reuses a link while it has more than a minute left", () => {
    let now = 0;
    const cache = new SignedLinkCache(() => now);
    cache.set("k", { url: "/attachments?sig=a", expiresAt: 15 * 60_000 });
    expect(cache.get("k")?.url).toBe("/attachments?sig=a");
    now = 14 * 60_000 + 1;
    expect(cache.get("k")).toBeUndefined();
  });

  test("a dropped link is not reused", () => {
    const cache = new SignedLinkCache(() => 0);
    cache.set("k", { url: "/evidence?sig=a", expiresAt: 15 * 60_000 });
    cache.drop("k");
    expect(cache.get("k")).toBeUndefined();
  });

  test("a cached link that fails (hub restarted) asks for a new one; a fresh one shows the error", () => {
    expect(onLinkError(true)).toBe("refresh");
    expect(onLinkError(false)).toBe("fail");
  });
});
