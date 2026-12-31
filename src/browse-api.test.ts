import { afterEach, expect, it, vi } from "vitest";

vi.mock("./player", () => ({
  player: {
    beginSelectionLookup: () => new AbortController().signal,
    startRemote: vi.fn(),
    remote: vi.fn(),
    replace: vi.fn(),
    add: vi.fn(),
    repeat: vi.fn(),
    shuffle: vi.fn(),
    state: { remote: false, shuffle: false, repeat: "off" },
  },
}));

import {
  appendSection,
  browseOrigin,
  browsePath,
  defaultBrowseSort,
  playBrowse,
  sectionQuery,
} from "./browse-api";
import { player } from "./player";

afterEach(() => {
  Object.assign(player.state, { remote: false, shuffle: false, repeat: "off" });
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("keeps folder navigation separate from path filters in browse requests", () => {
  const rule = { field: "path", op: "contains", value: "Jazz/01.flac" };
  const url = new URL(
    browsePath({
      section: "folders",
      detail: "source|Albums",
      recursive: true,
      rule,
    }),
    "http://localhost",
  );
  expect(JSON.parse(url.searchParams.get("query") ?? "{}")).toEqual({
    section: "folders",
    detail: "source|Albums",
    recursive: true,
    rule,
  });
});
it("defaults Favorites to newest first for both browsing and playback", async () => {
  const query = { section: "favorites", ...defaultBrowseSort("favorites") };
  const path = new URL(browsePath(query), "http://localhost");
  expect(JSON.parse(path.searchParams.get("query") ?? "{}")).toEqual({
    section: "favorites",
    sort: "favoritedAt",
    desc: true,
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ ids: ["a"] })))
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [{ id: "a" }] })),
    );
  vi.stubGlobal("fetch", fetch);
  await playBrowse(query);
  const queue = new URL(fetch.mock.calls[0][0], "http://localhost");
  expect(JSON.parse(queue.searchParams.get("query") ?? "{}")).toEqual(query);
  expect(defaultBrowseSort("tracks")).toEqual({ sort: "addedAt", desc: true });
});
it("labels search and smart playlist playback without copying the query", () => {
  const query = { section: "playlists", detail: "private" };
  expect(browseOrigin(query, true)).toBe("smartPlaylist");
  expect(browseOrigin(query)).toBe("playlist");
  expect(browseOrigin({ ...query, search: "private" }, true)).toBe("search");
});
it("plays only the server selection, including a start beyond the visible page", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ids: ["149", "150", "151"], limit: 500 })),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [{ id: "149" }, { id: "150" }, { id: "151", missing: true }],
        }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  await playBrowse({ section: "tracks", page: 4, start: "150" });
  const url = new URL(fetch.mock.calls[0][0], "http://localhost");
  expect(url.pathname).toBe("/api/queue/query");
  expect(JSON.parse(url.searchParams.get("query") ?? "{}")).toMatchObject({
    start: "150",
    page: 4,
  });
  expect(fetch.mock.calls[1][0]).toBe("/api/tracks/resolve");
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    ids: ["149", "150", "151"],
  });
  expect(player.replace).toHaveBeenCalledWith(
    [{ id: "149" }, { id: "150" }],
    1,
    "track",
    "library",
  );
});
it("does not replace playback when selection resolution fails", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ error: "Selection changed" }), {
          status: 404,
        }),
    ),
  );
  await expect(
    playBrowse({ section: "tracks", start: "gone" }),
  ).rejects.toThrow("Selection changed");
  expect(player.replace).not.toHaveBeenCalled();
});

it.each([false, true])(
  "turns off shuffle and repeat one before playing the list in order (remote=%s)",
  async (remote) => {
    Object.assign(player.state, { remote, shuffle: true, repeat: "single" });
    const items = [{ id: "a" }, { id: "b" }];
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ids: ["a", "b"] })),
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ items }))),
    );
    let finishRepeat!: () => void;
    vi.mocked(player.repeat).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRepeat = resolve;
        }),
    );
    const playback = playBrowse({ section: "tracks" });
    await vi.waitFor(() => expect(player.repeat).toHaveBeenCalledWith("off"));
    expect(player.replace).not.toHaveBeenCalled();
    expect(player.startRemote).not.toHaveBeenCalled();
    finishRepeat();
    await playback;
    expect(player.shuffle).toHaveBeenCalledWith(false);
    if (remote) {
      expect(player.startRemote).toHaveBeenCalledWith(
        ["a", "b"],
        0,
        "track",
        "library",
      );
    } else {
      expect(player.replace).toHaveBeenCalledWith(items, 0, "track", "library");
    }
  },
);

it("keeps repeat all for play all and preserves both modes for manual selection", async () => {
  player.state.shuffle = true;
  player.state.repeat = "single";
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("/queue/query")
              ? { ids: ["a"] }
              : { items: [{ id: "a" }] },
          ),
        ),
    ),
  );
  await playBrowse({ section: "tracks", start: "a" });
  expect(player.repeat).not.toHaveBeenCalled();
  expect(player.shuffle).not.toHaveBeenCalled();
  player.state.repeat = "all";
  await playBrowse({ section: "tracks" });
  expect(player.repeat).not.toHaveBeenCalled();
  expect(player.shuffle).toHaveBeenCalledWith(false);
});

it("starts shuffle at a random index without rearranging the list", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.spyOn(Math, "random").mockReturnValue(0.75);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ids: ["a", "b", "c"], limit: 500 })),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ items: [{ id: "a" }, { id: "b" }, { id: "c" }] }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  await playBrowse({ section: "tracks", start: "b" }, "album", true);
  const url = new URL(fetch.mock.calls[0][0], "http://localhost");
  expect(JSON.parse(url.searchParams.get("query") ?? "{}")).not.toHaveProperty(
    "start",
  );
  expect(player.shuffle).toHaveBeenCalledWith(true);
  expect(player.replace).toHaveBeenCalledWith(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    2,
    "album",
    "library",
  );
  vi.restoreAllMocks();
});

it("resolves 500 tracks in bounded batches while preserving order and selection", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  const ids = Array.from({ length: 500 }, (_, i) => String(i));
  const items = ids.map((id) => ({ id }));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ ids, limit: 500 })));
  for (let offset = 0; offset < 500; offset += 200) {
    fetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ items: items.slice(offset, offset + 200) }),
      ),
    );
  }
  vi.stubGlobal("fetch", fetch);
  await playBrowse({ section: "tracks", start: "499" });
  expect(
    fetch.mock.calls
      .slice(1)
      .map((call) => JSON.parse(call[1].body).ids.length),
  ).toEqual([200, 200, 100]);
  expect(player.replace).toHaveBeenCalledWith(items, 499, "track", "library");
});

it("waits for shuffle mode before starting a new queue", async () => {
  let enableShuffle!: () => void;
  vi.mocked(player.shuffle).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        enableShuffle = resolve;
      }),
  );
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ids: ["a"] })))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [{ id: "a" }] })),
      ),
  );
  const playback = playBrowse(
    { section: "albums", detail: "album" },
    "album",
    true,
  );
  await vi.waitFor(() => expect(player.shuffle).toHaveBeenCalledOnce());
  expect(player.replace).not.toHaveBeenCalled();
  enableShuffle();
  await playback;
  expect(player.replace).toHaveBeenCalledOnce();
});

it("submits remote browse IDs directly with the selected album index", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ ids: ["a", "b", "c"] })));
  vi.stubGlobal("fetch", fetch);
  player.state.remote = true;
  try {
    await playBrowse(
      { section: "albums", detail: "album", start: "b" },
      "album",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(player.startRemote).toHaveBeenCalledWith(
      ["a", "b", "c"],
      1,
      "album",
      "album",
    );
    expect(player.replace).not.toHaveBeenCalled();
  } finally {
    player.state.remote = false;
  }
});

it("includes marked tracks when skipping is off and does not replace the queue for an empty automatic selection", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify({ api: "", skipNotInterested: false }),
  });
  const items = [{ id: "marked", notInterested: true }];
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ ids: ["marked"] })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ items })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ids: [] })));
  vi.stubGlobal("fetch", fetch);
  await playBrowse({ section: "tracks" });
  const url = new URL(fetch.mock.calls[0][0], "http://localhost");
  expect(JSON.parse(url.searchParams.get("query") ?? "{}")).toMatchObject({
    includeNotInterested: true,
  });
  expect(player.replace).toHaveBeenCalledWith(items, 0, "track", "library");
  vi.stubGlobal("localStorage", { getItem: () => null });
  await expect(
    playBrowse({ section: "tracks" }, "track", true),
  ).rejects.toThrow("noAutoTracks");
  expect(player.replace).toHaveBeenCalledTimes(1);
  expect(player.shuffle).not.toHaveBeenCalled();
});

it("sends an entire section directly to the remote queue without resolving local tracks", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  const fetch = vi.fn(
    async () => new Response(JSON.stringify({ ids: ["b", "c"] })),
  );
  vi.stubGlobal("fetch", fetch);
  player.state.remote = true;
  await appendSection(sectionQuery("album-id", "act-2"));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(player.remote).toHaveBeenCalledWith({
    action: "append",
    ids: ["b", "c"],
    position: -1,
  });
  expect(player.add).not.toHaveBeenCalled();
});

it("plays or appends a complete album section independently of the displayed page and disc", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  const query = sectionQuery("album-id", "act-2");
  const fetch = vi.fn(
    async (url: string) =>
      new Response(
        JSON.stringify(
          url.includes("/queue/query")
            ? { ids: ["b", "c"] }
            : { items: [{ id: "b" }, { id: "c" }] },
        ),
      ),
  );
  vi.stubGlobal("fetch", fetch);
  await appendSection(query);
  expect(player.add).toHaveBeenCalledWith([{ id: "b" }, { id: "c" }]);
  expect(player.replace).not.toHaveBeenCalled();
  await playBrowse(query, "album");
  expect(player.replace).toHaveBeenCalledWith(
    [{ id: "b" }, { id: "c" }],
    0,
    "album",
    "album",
  );
  for (const index of [0, 2]) {
    const path = new URL(fetch.mock.calls[index][0], "http://localhost");
    expect(JSON.parse(path.searchParams.get("query") ?? "")).toEqual({
      section: "albums",
      detail: "album-id",
      albumSectionId: "act-2",
      sort: "number",
    });
  }
});
