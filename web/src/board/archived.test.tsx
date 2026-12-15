// Vista Archived como tarjetas (archivo-de-tarjetas.md estado 5, tarjeta ac320874):
// tile del tablero, titulo en 2 lineas, estado final y fecha de archivo.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { ArchivedList } from "./ArchiveBar.tsx";
import type { Card } from "./types.ts";

const DAY = 86_400_000;
const NOW = 100 * DAY;
const card = (over: Partial<Card>): Card => ({
  id: "aaaaaaaa-0000", projectDir: "/p", title: "T", body: "", status: "done",
  assignees: [], evidence: [], verdicts: [], comments: [], createdAt: 1, updatedAt: 2, ...over,
});

describe("ArchivedList", () => {
  test("cards with final status, archive date and discarded pill, newest archived first", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ArchivedList
          now={NOW}
          cards={[
            card({ id: "aaaaaaaa-0001", title: "Old finished card", archivedAt: NOW - 3 * DAY, archivedFrom: "done" }),
            card({ id: "bbbbbbbb-0002", title: "Dropped idea", status: "backlog", archivedAt: NOW - 2 * 3_600_000, archivedFrom: "backlog" }),
          ]}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('class="board-list board-archived"');
    expect(html).toContain("board-tile board-archived__card");
    expect(html).toContain('data-testid="archived_status_aaaaaaaa"');
    expect(html).toContain(">Done<");
    expect(html).toContain("Archived 3 d ago");
    expect(html).toContain('data-testid="archived_discarded_bbbbbbbb"');
    expect(html).toContain("Backlog · Archived 2 h ago");
    expect(html.indexOf("Dropped idea")).toBeLessThan(html.indexOf("Old finished card"));
  });

  test("empty state", () => {
    const html = renderToStaticMarkup(<MemoryRouter><ArchivedList cards={[]} /></MemoryRouter>);
    expect(html).toContain('data-testid="archived_empty"');
  });
});
