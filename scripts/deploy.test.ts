import { describe, expect, test } from "bun:test";
import { hubPort, parseArgs } from "./deploy.ts";

describe("deploy", () => {
  test("opciones: por defecto main, gates, reinicio y nodos; los flags apagan o añaden", () => {
    expect(parseArgs([], "/home/u")).toEqual({ ref: "main", bin: "/home/u/.local/bin", gates: true, desktop: false, restart: true, nodes: true, rollback: false });
    expect(parseArgs(["--skip-gates", "--desktop", "--no-restart", "--no-nodes", "--ref", "feat/x", "--bin", "/opt/p"], "/home/u"))
      .toEqual({ ref: "feat/x", bin: "/opt/p", gates: false, desktop: true, restart: false, nodes: false, rollback: false });
    expect(parseArgs(["--rollback"], "/h").rollback).toBe(true);
  });

  test("el puerto del hub sale de config.yaml, o 7317", () => {
    expect(hubPort("host: 0.0.0.0\nport: 7419\n")).toBe(7419);
    expect(hubPort("host: 0.0.0.0\n")).toBe(7317);
    expect(hubPort("")).toBe(7317);
  });
});
