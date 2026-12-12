// Emparejar (emparejar.md estados 1-2 y 6): test tags de PairScreen y
// Ajustes/Hub, y HubClient.setToken para emparejar/desemparejar sin red.
// El PIN (estados 7-9) va en token-store.test.ts (isPinLike/exchangePin) y
// abajo (PairDeviceView + botón en Ajustes/Hub).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { PairScreen } from "./PairScreen.tsx";
import { formatCountdown, groupPin, PairDeviceView } from "./PairDevice.tsx";
import { SettingsHub, SettingsIndex } from "../settings/Settings.tsx";
import { HubClient } from "../client/hub.ts";

describe("pairing", () => {
  test("pair screen: state 1 tags and state 2 error", () => {
    const bare = renderToStaticMarkup(<PairScreen onPair={() => {}} />);
    for (const id of ["pair_screen", "pair_input", "pair_button"]) expect(bare).toContain(id);
    expect(bare).not.toContain("pair_error");
    const err = renderToStaticMarkup(<PairScreen error="Token rejected" onPair={() => {}} />);
    expect(err).toContain('data-testid="pair_error"');
    expect(err).toContain("Token rejected");
  });

  test("pair screen: busy disables the button and warns", () => {
    const html = renderToStaticMarkup(<PairScreen busy onPair={() => {}} />);
    expect(html).toContain("disabled");
    expect(html).toContain("Connecting…");
  });

  test("pair screen: accepts PIN or token (Compose text)", () => {
    const html = renderToStaticMarkup(<PairScreen onPair={() => {}} />);
    expect(html).toContain("6-digit PIN or token");
    expect(html).toContain("Enter the 6-digit PIN or paste the hub token");
  });

  test("pair device: view with URL, grouped PIN and countdown", () => {
    const now = 1_000_000;
    const html = renderToStaticMarkup(
      <PairDeviceView
        info={{ wsUrl: "ws://hub:7317/ws", pin: "482915", expiresAt: now + 4 * 60_000 + 32_000 }}
        now={now}
        busy={false}
        error={null}
        onNewPin={() => {}}
        onClose={() => {}}
      />,
    );
    for (const id of ["pair_device_dialog", "pair_device_url", "pair_device_pin", "pair_device_countdown", "pair_device_new_pin", "pair_device_close"])
      expect(html).toContain(id);
    expect(html).toContain("Pair another device");
    expect(html).toContain("ws://hub:7317/ws");
    expect(html).toContain("482 915");
    expect(html).toContain("Expires in 4:32");
    expect(html).toContain("New PIN");
    expect(html).toContain("Done");
  });

  test("pair device: loading and expired", () => {
    const loading = renderToStaticMarkup(
      <PairDeviceView info={null} now={0} busy error={null} onNewPin={() => {}} onClose={() => {}} />,
    );
    expect(loading).toContain("Generating pairing code…");
    const expired = renderToStaticMarkup(
      <PairDeviceView
        info={{ wsUrl: "ws://hub:7317/ws", pin: "000001", expiresAt: 999 }}
        now={1000}
        busy={false}
        error={null}
        onNewPin={() => {}}
        onClose={() => {}}
      />,
    );
    expect(expired).toContain("Expired");
  });

  test("formatCountdown y groupPin: puros", () => {
    expect(formatCountdown(300_000, 0)).toBe("5:00");
    expect(formatCountdown(1000, 999)).toBe("0:01");
    expect(formatCountdown(500, 1000)).toBe("0:00");
    expect(groupPin("482915")).toBe("482 915");
  });

  test("hub settings: index with hub row and unpair section (state 6)", () => {
    const index = renderToStaticMarkup(
      <MemoryRouter>
        <SettingsIndex />
      </MemoryRouter>,
    );
    expect(index).toContain('data-testid="settings_index"');
    expect(index).toContain('data-testid="settings_nav_hub"');
    const hub = renderToStaticMarkup(
      <MemoryRouter>
        <SettingsHub onUnpair={() => {}} />
      </MemoryRouter>,
    );
    expect(hub).toContain('data-testid="settings_section_hub"');
    expect(hub).toContain('data-testid="unpair_button"');
    expect(hub).toContain('data-testid="pair_device_button"');
    expect(hub).toContain("Pair another device");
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
