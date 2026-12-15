// Tarjeta eecd677d: sesion nueva como NewChatScreen de Compose (chat.md estado 4).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { NewChat, pickerFolders, shortPath } from "./NewChat.tsx";
import { breadcrumb, type FolderListing } from "./FolderBrowser.tsx";
import { initialEnv, recentFolders } from "../sessions/NewSession.tsx";

const list = (): Promise<FolderListing> => Promise.resolve({ path: "/home/u", parent: "/home", home: "/home/u", entries: [] });
const gum = { id: "gum", name: "Gum", role: "coordinador", color: "purple" };

function render(props: Partial<Parameters<typeof NewChat>[0]> = {}): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <NewChat
        persona={gum}
        recents={["/home/u/coding/potion", "/home/u/coding/kitto"]}
        initial={{ folder: "/home/u/coding/potion" }}
        starting={false}
        error={null}
        list={list}
        models={[]}
        quota={null}
        usage={null}
        onStart={() => {}}
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("new chat screen", () => {
  test("header with back, mascot and New session; welcome with persona and role", () => {
    const html = render();
    expect(html).toContain('data-testid="screen_back"');
    expect(html).toContain('data-testid="mascot_gum"');
    expect(html).toContain("New session");
    expect(html).toContain("What are we working on?");
    expect(html).toContain("Gum · Coordinator. Same memory as always, fresh context.");
  });

  test("folders as rows: short name, full path in grey, the chosen one checked", () => {
    const html = render();
    expect(html).toContain('<span class="kit-menu__label">potion</span>');
    expect(html).toContain('<span class="kit-menu__desc">/home/u/coding/potion</span>');
    expect(html).toMatch(/aria-selected="true" data-testid="new_chat_folder"[^>]*>.*?potion/);
    expect(html).toContain("Just chat; the session is still saved");
    expect(html).toContain('data-testid="new_chat_browse_folder"');
  });

  test("the chat composer instead of a native textarea with a resize handle", () => {
    const html = render();
    expect(html).toContain('data-testid="composer"');
    expect(html).toContain('placeholder="Message Gum…"');
    expect(html).not.toContain("new-chat__text");
    expect(html).not.toContain("<select");
  });

  test("starting: mascot starting, everything disabled", () => {
    const html = render({ starting: true });
    expect(html).toContain('data-testid="new_chat_starting"');
    expect(html).toContain("Starting Gum&#x27;s session…");
    expect(html).toMatch(/data-testid="composer_text"[^>]*disabled=""|disabled=""[^>]*data-testid="composer_text"/);
  });

  test("a proposed folder that is not recent is still listed and checked", () => {
    const html = render({ recents: ["/home/u/coding/kitto"], initial: { folder: "/home/u/coding/potion" } });
    expect(html).toMatch(/aria-selected="true" data-testid="new_chat_folder"[^>]*>.*?potion/);
  });

  test("error banner with retry", () => {
    const html = render({ error: { text: "persona busy", retry: () => {} } });
    expect(html).toContain('data-testid="new_chat_error"');
    expect(html).toContain("persona busy");
    expect(html).toContain('data-testid="new_chat_retry"');
  });
});

describe("new chat model", () => {
  test("recents by activity, worktrees count as their repo, no internal chats folder", () => {
    const s = (projectDir: string, updatedAt: number, environment?: string | null) => ({ projectDir, updatedAt, environment });
    expect(
      recentFolders([
        s("/r/potion", 1),
        s("/h/.potion/worktrees/potion-ab12", 5, "/r/potion"),
        s("/r/kitto", 3),
        s("/h/.potion/chats/x", 9, null),
      ]),
    ).toEqual(["/r/potion", "/r/kitto"]);
  });

  test("initial env follows the environment selector (selector-environment.md 7)", () => {
    expect(initialEnv("all", ["/r/a"])).toEqual({ folder: "/r/a" });
    expect(initialEnv("all", [])).toBeNull();
    expect(initialEnv("none", ["/r/a"])).toBeNull();
    expect(initialEnv("/r/b", ["/r/a"])).toEqual({ folder: "/r/b" });
  });

  test("browsed folders go first and stay listed", () => {
    expect(pickerFolders(["/x"], ["/a", "/x"])).toEqual(["/x", "/a"]);
    expect(pickerFolders([], ["/a"])).toEqual(["/a"]);
  });

  test("paths under home read as ~ and breadcrumb targets", () => {
    expect(shortPath("/home/u/coding/potion", "/home/u")).toBe("~/coding/potion");
    expect(shortPath("/home/uu/x", "/home/u")).toBe("/home/uu/x");
    expect(breadcrumb("/home/u")).toEqual([
      { label: "/", target: "/" },
      { label: "home", target: "/home" },
      { label: "u", target: "/home/u" },
    ]);
  });
});
