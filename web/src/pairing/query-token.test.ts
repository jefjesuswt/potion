// Emparejar (emparejar.md): ?token= se extrae y se limpia sin tocar el resto.
import { describe, expect, test } from "bun:test";
import { extractQueryToken, withoutTokenParam } from "./query-token.ts";

describe("query-token", () => {
  test("extrae el token y recorta espacios", () => {
    expect(extractQueryToken("?token=abc")).toBe("abc");
    expect(extractQueryToken("?x=1&token=abc")).toBe("abc");
    expect(extractQueryToken("?token=%20")).toBe(null);
    expect(extractQueryToken("?x=1")).toBe(null);
    expect(extractQueryToken("")).toBe(null);
  });

  test("limpia solo el token y conserva el resto", () => {
    expect(withoutTokenParam("?token=abc")).toBe("");
    expect(withoutTokenParam("?x=1&token=abc")).toBe("?x=1");
    expect(withoutTokenParam("?token=abc&x=1")).toBe("?x=1");
    expect(withoutTokenParam("?x=1")).toBe("?x=1");
    expect(withoutTokenParam("")).toBe("");
  });
});
