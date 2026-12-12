// Kit J1: mascota con sombrero/estrella/aviso, aspecto por rol (como Compose),
// select propio sin <select> nativo y portada sin controles nativos.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Mascot } from "./mascot/Mascot.tsx";
import { listMascot, personaLook } from "./mascot/look.ts";
import { Select } from "./Menu.tsx";
import { SessionList } from "../sessions/SessionList.tsx";

describe("mascot", () => {
  test("look by role matches PersonaLooks (shape, hat, star, legacy colour)", () => {
    expect(personaLook({ id: "ada", role: "coordinador", color: "purple" })).toEqual({ shape: "flask", color: "violet", primary: true, hat: "captain" });
    expect(personaLook({ id: "kai", role: "worker", color: "teal" })).toMatchObject({ shape: "circle", hat: "hardhat", primary: false });
    expect(personaLook({ id: "vera", role: "verificador", color: "amber" })).toMatchObject({ shape: "triangle", color: "honey", hat: "detective" });
    expect(personaLook({ id: "rex", role: "revisor", color: "red" })).toMatchObject({ shape: "hexagon", color: "berry", hat: "gradcap" });
    expect(personaLook({ id: "x", role: "custom" }).hat).toBe("none");
  });
  test("list state: idle looks at its chat, waiting keeps its alert", () => {
    expect(listMascot("idle")).toBe("reading");
    expect(listMascot("stopped")).toBe("reading");
    expect(listMascot("waiting_permission")).toBe("waiting_permission");
  });
  test("renders hat, primary star and the waiting alert with halo", () => {
    const html = renderToStaticMarkup(
      <>
        <Mascot shape="flask" color="violet" hat="captain" primary state="sleeping" size={72} />
        <Mascot shape="triangle" color="honey" hat="detective" state="waiting_permission" size={44} />
      </>,
    );
    expect(html).toContain('data-hat="captain"');
    expect(html).toContain('data-badge="primary"');
    expect(html).toContain('data-badge="alert"');
    expect(html).toContain("kit-mascot__halo");
    expect(html).toContain("Needs permission");
  });
});

describe("select", () => {
  test("is a button with a listbox menu, never a native select", () => {
    const html = renderToStaticMarkup(
      <Select label="Environment" value="all" options={[{ value: "all", label: "All environments" }, { value: "/p", label: "p" }]} onChange={() => {}} />,
    );
    expect(html).not.toContain("<select");
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain("All environments");
  });
});

describe("home", () => {
  test("Compose home: personas, chips, mascots, board button; no native controls or text links", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SessionList
          sessions={[
            { id: "s1", personaId: "vera", projectDir: "/p", environment: "/p", title: "Check", state: "waiting_permission", parentSessionId: null, createdAt: 1, updatedAt: 2 },
          ]}
          loaded
          error={null}
          personas={[
            { id: "vera", name: "Vera", role: "verificador" },
            { id: "ada", name: "Ada", role: "coordinador" },
          ]}
        />
      </MemoryRouter>,
    );
    expect(html).not.toContain("<select");
    expect(html).toContain('data-testid="persona_row-0"');
    // Coordinador primero, como PersonaGroup.build.
    expect(html.indexOf('data-testid="mascot_ada"')).toBeLessThan(html.indexOf('data-testid="mascot_vera"'));
    expect(html).toContain("1 waiting");
    expect(html).toContain("Vera · Waiting for permission");
    expect(html).toContain('data-testid="board_fab"');
    expect(html).not.toContain("Chats</h1>");
  });
});
