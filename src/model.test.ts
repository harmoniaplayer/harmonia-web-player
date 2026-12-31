import { describe, expect, it, vi } from "vitest";
import { validateRule } from "./components";
import {
  audioInfoURL,
  conversionDraft,
  defaults,
  loadPreferences,
  lyricsLines,
  mediaURL,
  playCountThreshold,
  type Rule,
  replayGain,
  save,
  splitMembers,
  type Track,
} from "./model";
import { trackColumnValue } from "./track-columns";

it("edits only conversion rule fields and keeps input formats as arrays", () => {
  const defaults = conversionDraft();
  expect(defaults.formats).toEqual([]);
  const saved = { ...defaults, formats: ["flac"], bitrate: 0, extra: true };
  const draft = conversionDraft(saved);
  expect(draft).toEqual({ ...defaults, formats: ["flac"], bitrate: 0 });
  draft.formats.push("aac");
  expect(saved.formats).toEqual(["flac"]);
});

it("uses the album grouping preference and preserves other appearance settings", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  try {
    expect(loadPreferences().groupAlbumSections).toBe(true);
    storage.set("harmonia.preferences", JSON.stringify({ language: "en" }));
    expect(loadPreferences().groupAlbumSections).toBe(true);
    const prefs = loadPreferences();
    save("preferences", { ...prefs, groupAlbumSections: true });
    expect(loadPreferences()).toMatchObject({
      groupAlbumSections: true,
      language: "en",
    });
    save("preferences", { ...prefs, groupAlbumSections: false });
    expect(loadPreferences().groupAlbumSections).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("uses the default play threshold for missing or invalid server settings", () => {
  for (const value of [undefined, 29, 121, 45.5, Number.NaN]) {
    expect(playCountThreshold(value)).toBe(60);
  }
});

it("splits configured literal separators while preserving semicolons", () => {
  expect(splitMembers("Rock/Pop; Jazz", "/")).toEqual(["Rock", "Pop", "Jazz"]);
  expect(splitMembers("AC/DC; Rock")).toEqual(["AC/DC", "Rock"]);
  expect(splitMembers("A/B、C; A", "/、")).toEqual(["A", "B", "C"]);
  expect(splitMembers("A]B-C", "]-")).toEqual(["A", "B", "C"]);
});

const makeTrack = (patch: Partial<Track>): Track =>
  ({
    id: "t",
    title: "",
    artist: "",
    album: "",
    genre: "",
    year: 0,
    disc: 0,
    number: 0,
    addedAt: 1,
    playCount: 0,
    favorite: false,
    trackGain: null,
    albumGain: null,
    trackPeak: null,
    albumPeak: null,
    ...patch,
  }) as Track;
describe("library rules", () => {
  it("validates nested groups and enforces the group depth and node limits", () => {
    const favorite = { field: "favorite", op: "eq", value: false };
    const group = (...rules: Rule[]): Rule => ({ mode: "all", rules });
    const any: Rule = {
      mode: "any",
      rules: [
        { field: "genre", op: "contains", value: "Jazz" },
        { field: "year", op: "gte", value: 2020 },
      ],
    };
    const nested = group(favorite, group(group(any)));
    expect(validateRule(nested)).toBe(true);
    expect(validateRule(group(nested))).toBe(false);
    expect(validateRule(group())).toBe(false);
    expect(validateRule(group(...Array(29).fill(favorite)))).toBe(true);
    expect(validateRule(group(...Array(30).fill(favorite)))).toBe(false);
  });
  it("validates relative paths as text, including the filename", () => {
    const path = { field: "path", op: "contains", value: "Jazz/01.flac" };
    for (const op of ["contains", "notContains", "eq", "ne"])
      expect(validateRule({ ...path, op })).toBe(true);
    expect(validateRule({ ...path, op: "gte" })).toBe(false);
    expect(validateRule({ ...path, value: 1 })).toBe(false);
    expect(validateRule({ ...path, value: "" })).toBe(false);
  });
  it("requires a supported field and a name for custom tags", () => {
    const condition = { op: "eq", value: "happy" };
    for (const field of ["unknown", "tag", "tag:"])
      expect(validateRule({ ...condition, field })).toBe(false);
    expect(validateRule({ ...condition, field: "tag:mood" })).toBe(true);
  });
  it("requires numbers for numeric comparisons", () => {
    for (const field of ["year", "bpm", "playCount"]) {
      const rule = { field, op: "gte" };
      expect(validateRule({ ...rule, value: 0 })).toBe(true);
      expect(validateRule({ ...rule, value: "NaN" })).toBe(false);
      expect(validateRule({ ...rule, value: "" })).toBe(false);
    }
  });
  it("allows empty checks without a comparison value", () => {
    for (const field of ["genre", "path", "tag:comment", "bpm"])
      for (const op of ["isEmpty", "isNotEmpty"])
        expect(validateRule({ field, op })).toBe(true);
  });
});
it("displays the date favorited only when present", () => {
  const favorite = makeTrack({ favorite: true, favoritedAt: 2000 });
  expect(trackColumnValue(makeTrack({}), "favoritedAt", "en")).toBe("—");
  expect(trackColumnValue(favorite, "favoritedAt", "en")).toBe(
    new Date(2000).toLocaleString("en-US"),
  );
});
describe("playback metadata", () => {
  it("uses the remote output and server audio parameters for Remote Play audio info", () => {
    const track = makeTrack({ revision: "r1" });
    const parameters = {
      output: "remote" as const,
      ruleSet: "stereo",
      gain: "track",
      preamp: 2,
      protect: true,
    };
    const current = audioInfoURL(track, true, parameters);
    const query = new URL(current, "http://server").searchParams;
    expect(query.get("output")).toBe("remote");
    expect(query.get("ruleSet")).toBe("stereo");
    expect(query.get("gain")).toBe("track");
    expect(query.get("preamp")).toBe("2");
    expect(query.get("protect")).toBe("true");
    expect(audioInfoURL(track, true)).toBe("");
    expect(audioInfoURL(track, false, parameters)).toBe(
      mediaURL(track, "audio-info"),
    );
  });

  it("resolves automatic gain from playback context and preserves explicit modes", () => {
    const track = makeTrack({
      trackGain: -3,
      albumGain: -6,
      trackPeak: 1,
      albumPeak: 1,
    });
    const prefs = { ...defaults, gain: "auto" as const };
    expect(replayGain(track, prefs, "album").db).toBeCloseTo(-6);
    expect(replayGain(track, prefs, "track").db).toBeCloseTo(-3);
    expect(replayGain(track, prefs, "track").reason).toBe("gainActive");
    expect(
      replayGain(track, { ...prefs, gain: "track" }, "album").db,
    ).toBeCloseTo(-3);
    expect(
      replayGain(makeTrack({ trackGain: -3, trackPeak: 1 }), prefs, "album")
        .reason,
    ).toBe("fallbackGain");
    expect(replayGain(makeTrack({}), prefs, "album").factor).toBe(1);
  });
  it("falls back to track gain and limits amplitude using peaks", () => {
    const result = replayGain(makeTrack({ trackGain: 6, trackPeak: 0.9 }), {
      ...defaults,
      gain: "album",
    });
    expect(result.mode).toBe("track");
    expect(result.factor).toBeCloseTo(1 / 0.9);
    expect(
      replayGain(makeTrack({}), { ...defaults, gain: "track", preamp: 10 })
        .factor,
    ).toBe(1);
  });
  it("groups translations at equal timestamps in source order while keeping untimed lines separate", () => {
    expect(
      lyricsLines(
        "[00:02][00:12]Hello\n[00:03]Next\n[00:02.00]你好\n[00:02]Bonjour\nFirst note\nSecond note",
      ),
    ).toEqual([
      { time: 2, text: "Hello\n你好\nBonjour" },
      { time: 3, text: "Next" },
      { time: 12, text: "Hello" },
      { time: null, text: "First note" },
      { time: null, text: "Second note" },
    ]);
  });
  it("parses multiple lyric timestamps and offsets without inventing timestamps", () => {
    expect(
      lyricsLines("[offset:100]\n[00:01.20][00:03.00]Hello\nPlain text"),
    ).toEqual([
      { time: 1.3, text: "Hello" },
      { time: 3.1, text: "Hello" },
      { time: null, text: "Plain text" },
    ]);
  });
  it("renders timed NetEase credits as text and skips unsupported records", () => {
    const lyrics = [
      ' {"t":0,"c":[{"tx":"作词: "},{"tx":"刘志宏","li":"https://example.com/cover.jpg","or":"orpheus://artist/1"}]}',
      '{"t":1250,"c":[{"tx":"作曲: "},{"tx":"甲"},{"tx":"/"},{"tx":"乙"}]}',
      "[00:01.25]同一时间",
      '{"other":"[offset:9000][00:30]"}',
      '{"t":"1000","c":[{"tx":"invalid"}]}',
      '{"t":1000,"c":[{"li":"image"}]}',
      '{"t":2000,"c":[{"tx":" "}]}',
      "{bad JSON",
      "[3000,500](3000,500,0)word",
      "[offset:250]",
      "普通歌词",
    ].join("\n");
    expect(lyricsLines(lyrics)).toEqual([
      { time: 0.25, text: "作词: 刘志宏" },
      { time: 1.5, text: "作曲: 甲/乙\n同一时间" },
      { time: null, text: "普通歌词" },
    ]);
  });
});

it("uses supplied content URLs without per-track artwork requests", () => {
  const artwork = { url: "/api/artwork/shared", revision: "shared" };
  const first = makeTrack({
    id: "one",
    albumId: "album",
    artwork,
    revision: "audio-v1",
  });
  const second = makeTrack({
    ...first,
    id: "two",
    albumId: "other",
    revision: "audio-v2",
  });
  expect(mediaURL(first, "cover")).toBe(
    mediaURL(second, "cover", { ruleSet: "mobile" }),
  );
  expect(mediaURL(first, "cover")).toContain("/api/artwork/shared?");
  expect(mediaURL(first, "cover")).not.toContain("ruleSet");
  expect(
    mediaURL(
      {
        ...first,
        artwork: { url: "/api/artwork/changed", revision: "changed" },
      },
      "cover",
    ),
  ).not.toBe(mediaURL(first, "cover"));
  expect(mediaURL({ ...first, artwork: null }, "cover")).toBe("");
  expect(mediaURL({ ...first, artwork: undefined }, "cover")).toBe("");
  expect(mediaURL(first)).toContain("/tracks/one/stream?");
});
