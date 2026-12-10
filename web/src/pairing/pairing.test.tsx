// Emparejar (emparejar.md estados 1-2 y 6): test tags de PairScreen y
// Ajustes/Hub, y HubClient.setToken para emparejar/desemparejar sin red.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { PairScreen } from "./PairScreen.tsx";
import { SettingsHub, SettingsIndex } from "../settings/Settings.tsx";
import { HubClient } from "../client/hub.ts";

describe("pairing", () => {
  test("pair screen: tags de estado 1 y error de estado 2", () => {
    const bare = renderToStaticMarkup(<PairScreen onPair={() => {}} />);
    for (const id of ["pair_screen", "pair_input", "pair_button"]) expect(bare).toContain(id);
    expect(bare).not.toContain("pair_error");
    const err = renderToStaticMarkup(<PairScreen error="Token rejected (unauthorized)" onPair={() => {}} />);
    expect(err).toContain('data-testid="pair_error"');
    expect(err).toContain("Token rejected");
  });

  test("pair screen: busy desactiva el botón y avisa", () => {
    const html = renderToStaticMarkup(<PairScreen busy onPair={() => {}} />);
    expect(html).toContain("disabled");
    expect(html).toContain("Connecting…");
  });

  test("ajustes hub: índice con fila hub y sección con unpair (estado 6)", () => {
    const index = renderToStaticMarkup(
      <MemoryRouter>
        <SettingsIndex />
      </MemoryRouter>,
    );
    expect(index).toContain('data-testid="settings_index"');
    expect(index).toContain('data-testid="settings_nav_hub"');
    const hub = renderToStaticMarkup(<SettingsHub onUnpair={() => {}} />);
    expect(hub).toContain('data-testid="settings_section_hub"');
    expect(hub).toContain('data-testid="unpair_button"');
  });

  test("hub setToken: desemparejar deja unpaired sin socket", () => {
    const kinds: string[] = [];
    const client = new HubClient({
      url: "ws://x/ws",
      token: "tok",
      baseDelayMs: 1_000_000,
      maxDelayMs: 1_000_000,
      onStatus: (s) => kinds.push(s.kind),
      createSocket: () => {
        throw new Error("no debe marcar sin token");
      },
    });
    client.setToken(null);
    client.connect();
    expect(kinds.at(-1)).toBe("unpaired");
    client.close();
  });
});
