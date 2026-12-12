import { afterEach, describe, expect, test } from "bun:test";
import { createDefaultLooseSources, looseSourcesDisabled } from "../src/loose/default-sources.ts";

const ALL = { has: () => true };
const NONE = { has: () => false };
const DEPS = {
  runtimes: ALL,
  sessions: { list: () => [] },
  folders: {},
  chatsDir: "/tmp/potion-chats-test",
  opencodeExecutable: "opencode",
} as const;

describe("aislamiento loose del hub de prueba (tarjeta 513ae43a)", () => {
  const prev = process.env.POTION_LOOSE;
  afterEach(() => {
    if (prev === undefined) delete process.env.POTION_LOOSE;
    else process.env.POTION_LOOSE = prev;
  });

  test("looseSourcesDisabled solo con POTION_LOOSE=off", () => {
    expect(looseSourcesDisabled({})).toBe(false);
    expect(looseSourcesDisabled({ POTION_LOOSE: "off" })).toBe(true);
  });

  test("con POTION_LOOSE=off no hay fuentes aunque existan runtimes (no se lee el HOME real)", () => {
    process.env.POTION_LOOSE = "off";
    expect(createDefaultLooseSources({ ...DEPS })).toEqual({});
  });

  test("sin la flag se crean las fuentes de los runtimes instalados", () => {
    delete process.env.POTION_LOOSE;
    expect(Object.keys(createDefaultLooseSources({ ...DEPS })).sort()).toEqual(["agy", "claude", "opencode"]);
    expect(createDefaultLooseSources({ ...DEPS, runtimes: NONE })).toEqual({});
  });
});
