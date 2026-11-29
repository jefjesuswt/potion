import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUNDLED_ROLES } from "../src/roles/bundled-roles.ts";
import { RoleRepository } from "../src/roles/role-repository.ts";

const ROLES_DIR = join(import.meta.dir, "../../roles");

describe("roles incluidos en el hub", () => {
  test("la lista coincide con los archivos de roles/", () => {
    const files = readdirSync(ROLES_DIR).filter((f) => f.endsWith(".yaml")).map((f) => f.replace(/\.yaml$/, ""));
    expect(Object.keys(BUNDLED_ROLES).sort()).toEqual(files.sort());
  });

  test("sin carpetas en disco, los roles salen de los incluidos", () => {
    const roles = new RoleRepository([], () => {}, BUNDLED_ROLES);
    for (const id of Object.keys(BUNDLED_ROLES)) expect(roles.get(id).id).toBe(id);
    expect(roles.get("worker").hubTools.length).toBeGreaterThan(0);
  });

  test("un override en disco gana al incluido", () => {
    const dir = mkdtempSync(join(tmpdir(), "roles-"));
    writeFileSync(join(dir, "worker.yaml"), "id: worker\nname: Mi worker\nhubTools: []\ndenyTools: []\ncontract: x\n");
    expect(new RoleRepository([dir], () => {}, BUNDLED_ROLES).get("worker").name).toBe("Mi worker");
  });
});
