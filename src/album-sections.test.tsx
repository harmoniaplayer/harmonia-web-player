import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AlbumSectionHeader, albumRows } from "./album-sections";
import { en, type TextKey } from "./i18n";
import type { AlbumSection, Track } from "./model";

vi.mock("./context", () => ({
  useApp: () => ({ t: (key: TextKey) => en[key] }),
}));
vi.mock("./player", () => ({ player: {} }));

const work: AlbumSection = {
  id: "w",
  title: "Suite",
  type: "work",
  source: "nfo",
  trackCount: 3,
  duration: 180,
};
const act: AlbumSection = {
  ...work,
  id: "a",
  type: "act",
  title: "Act 1",
  trackCount: 2,
  duration: 120,
};
const items = [
  { id: "1", sections: [work, act] },
  { id: "2", sections: [work, act] },
  { id: "3", sections: [work] },
  { id: "4" },
] as Track[];
function ids(tracks: Track[], folded: string[] = [], grouped = true) {
  return albumRows(tracks, grouped, new Set(folded)).map((r) =>
    "section" in r ? r.section.id : r.track.id,
  );
}
it("repeats the ancestor path at page boundaries and folds only descendants", () => {
  expect(ids(items)).toEqual(["w", "a", "1", "2", "3", "4"]);
  expect(ids(items.slice(1))).toEqual(["w", "a", "2", "3", "4"]);
  expect(ids(items, ["a"])).toEqual(["w", "a", "3", "4"]);
  expect(ids(items, ["w"])).toEqual(["w", "4"]);
  expect(ids(items, ["w"], false)).toEqual(["1", "2", "3", "4"]);
  expect(albumRows(items, true, new Set(["w"])).at(-1)).toMatchObject({
    index: 3,
    startsStandalone: true,
  });
});
it("exposes an accessible section heading, complete duration and actions", () => {
  const html = renderToStaticMarkup(
    <AlbumSectionHeader
      section={act}
      depth={1}
      folded={true}
      toggle={vi.fn()}
      play={vi.fn()}
      append={vi.fn()}
    />,
  );
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("2:00");
  expect(html).toContain(en.playSection);
  expect(html).toContain(en.addQueue);
});
