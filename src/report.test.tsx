import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { en, type TextKey, zh } from "./i18n";
import { defaults, type Track } from "./model";
import { ReportBody } from "./report";
import { listeningTime } from "./report-common";
import {
  localDay,
  monthlyTotals,
  periodFor,
  playable,
  type Report,
  type ReportListening,
  reportPath,
  validPeriod,
} from "./report-model";

vi.mock("./player", () => ({ player: {} }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./context", () => ({
  useApp: () => ({
    prefs: { ...defaults, language: "en" },
    lib: {},
    isNotInterested: (track: Track) => track.notInterested,
    t: (key: TextKey) => en[key],
  }),
}));
// DialogPresence uses layout effects. This suite only renders closed dialogs.
vi.mock("./dialog-presence", () => ({ DialogPresence: () => null }));

it("uses inclusive civil dates across month and year boundaries", () => {
  expect(localDay(new Date(2024, 2, 1, 0, 1))).toBe("2024-03-01");
  expect(periodFor("week", "2025-01-02")).toEqual({
    from: "2024-12-27",
    to: "2025-01-02",
  });
  expect(periodFor("month", "2024-03-01")).toEqual({
    from: "2024-02-01",
    to: "2024-03-01",
  });
  expect(periodFor("lastMonth", "2024-03-15")).toEqual({
    from: "2024-02-01",
    to: "2024-02-29",
  });
  expect(periodFor("lastMonth", "2025-01-01")).toEqual({
    from: "2024-12-01",
    to: "2024-12-31",
  });
  expect(periodFor("thisMonth", "2025-02-16")).toEqual({
    from: "2025-02-01",
    to: "2025-02-16",
  });
  expect(periodFor("thisYear", "2025-02-16")).toEqual({
    from: "2025-01-01",
    to: "2025-02-16",
  });
  expect(periodFor(2024, "2025-02-16")).toEqual({
    from: "2024-01-01",
    to: "2024-12-31",
  });
});

it("accepts a single day, rejects reversed, missing, future and overlong periods", () => {
  const to = "2025-01-01";
  expect(validPeriod({ from: to, to }, to)).toBe(true);
  expect(validPeriod({ from: "2025-01-02", to }, to)).toBe(false);
  expect(validPeriod({ from: "", to }, to)).toBe(false);
  expect(validPeriod({ from: "2024-10-01", to }, "2024-12-31")).toBe(false);
  expect(validPeriod({ from: "2010-01-01", to }, to)).toBe(false);
});

it("keeps the timezone, album ID and one-day page parameters in distinct cache keys", () => {
  const period = { from: "2026-12-12", to: "2026-12-12" };
  const tz = "America/Los_Angeles";
  const path = reportPath(period, tz);
  expect(path).toBe(
    "/playback-report?from=2026-12-12&to=2026-12-12&tz=America%2FLos_Angeles",
  );
  expect(reportPath(period, tz, { page: 2 })).toBe(
    `${path}&view=history&page=2&pageSize=50`,
  );
  expect(reportPath(period, tz, { page: 2, metric: "ms" })).toBe(
    `${path}&view=listening&page=2&pageSize=50`,
  );
  expect(reportPath(period, tz, { albumId: "a+b&c" })).toBe(
    `${path}&view=remaining&albumId=a%2Bb%26c`,
  );
});

it("groups trend data by calendar month, including months without plays", () => {
  const days = [
    { date: "2024-12-30", plays: 2, ms: 0 },
    { date: "2024-12-31", plays: 3, ms: 0 },
    { date: "2025-01-01", plays: 0, ms: 0 },
    { date: "2025-02-01", plays: 4, ms: 0 },
  ];
  expect(monthlyTotals(days)).toEqual([
    { date: "2024-12", plays: 5, ms: 0 },
    { date: "2025-01", plays: 0, ms: 0 },
    { date: "2025-02", plays: 4, ms: 0 },
  ]);
  expect(days[0].plays).toBe(2);
});

it("sums monthly time independently of recorded plays and localizes durations", () => {
  expect(
    monthlyTotals([
      { date: "2024-12-30", plays: 0, ms: 2000 },
      { date: "2024-12-31", plays: 1, ms: 61000 },
      { date: "2025-01-01", plays: 0, ms: 0 },
    ]),
  ).toEqual([
    { date: "2024-12", plays: 1, ms: 63000 },
    { date: "2025-01", plays: 0, ms: 0 },
  ]);
  expect(listeningTime(0, "en-US")).toBe("0s");
  expect(listeningTime(250, "en-US")).toBe("<1s");
  expect(listeningTime(61000, "en-US")).toBe("1m 1s");
  expect(listeningTime(3615000, "en-US")).toBe("1h 15s");
  expect(listeningTime(3660000, "en-US")).toBe("1h 1m");
  expect(listeningTime(3750000, "en-US")).toBe("1h 2m");
  expect(listeningTime(33399000, "en-US")).toBe("9h 17m");
  expect(listeningTime(3660000, "zh-CN")).not.toBe("1h 1m");
});

it("filters unavailable and skipped tracks while respecting explicit selection and rank order", () => {
  const tracks = [
    { id: "a", missing: true },
    { id: "b" },
    { id: "c", notInterested: true },
    { id: "d" },
  ] as Track[];
  const skip = (track: Track) => !!track.notInterested;
  expect(playable(tracks, skip)).toEqual([tracks[1], tracks[3]]);
  expect(playable(tracks, skip, tracks[0])).toEqual([tracks[1], tracks[3]]);
  expect(playable(tracks, skip, tracks[2])).toEqual(tracks.slice(1));
  expect(playable(tracks, () => false)).toEqual(tracks.slice(1));
});

const zero = {
  plays: 0,
  independentPlays: 0,
  activeDays: 0,
  tracks: 0,
  artists: 0,
  albums: 0,
};
const empty: Report = {
  from: "2026-01-01",
  to: "2026-01-01",
  previousFrom: "2025-12-31",
  previousTo: "2025-12-31",
  stats: zero,
  previous: zero,
  comparable: false,
  days: [{ date: "2026-01-01", plays: 0, ms: 0 }],
  hours: Array(24).fill(0),
  weekdays: Array(7).fill(0),
  genres: [],
  decades: [],
  currentStreak: 0,
  longestStreak: 0,
  libraryTracks: 0,
  heardTracks: 0,
  newTracks: 0,
  songs: [],
  artists: [],
  albums: [],
  discoveries: [],
  uncollected: [],
  rediscovered: [],
  rising: [],
  loops: [],
  unfinished: [],
  completedAlbums: [],
  completedAlbumCount: 0,
  steady: [],
  listening: {
    totalMs: 0,
    activeDays: 0,
    previousMs: 0,
    previousActiveDays: 0,
    comparable: false,
    completed: 0,
    skipped: 0,
    earlySkipped: 0,
    origins: [],
    clients: [],
    artists: [],
    albums: [],
    songs: [],
  },
};

const listening: ReportListening = {
  totalMs: 7200000,
  activeDays: 2,
  previousMs: 3600000,
  previousActiveDays: 1,
  comparable: true,
  completed: 3,
  skipped: 2,
  earlySkipped: 1,
  origins: [{ name: "smartPlaylist", ms: 7200000 }],
  clients: [
    { name: "server", ms: 3600000 },
    { name: "ios", ms: 1800000 },
    { name: "web", ms: 900000 },
    { name: "desktop", ms: 600000 },
    { name: "android", ms: 300000 },
  ],
  artists: [],
  albums: [],
  songs: [],
};

const song = {
  track: {
    id: "one",
    title: "Timed track",
    artist: "",
    albumId: "abc",
  } as Track,
  ms: 13000,
  plays: 0,
  independentPlays: 0,
  previousIndependentPlays: 0,
  days: 0,
  peakDate: empty.from,
  peakPlays: 0,
  gapDays: 0,
  previousPlays: 0,
};

it("uses listening days for averages, known outcomes for rates and time for shares", () => {
  const html = renderToStaticMarkup(
    <ReportBody report={{ ...empty, listening }} tz="UTC" annual={false} />,
  );
  for (const text of [
    "Total listening time</dt><dd>2h<small>+1h (+100%)",
    "Average per listening day</dt><dd>1h<small>No change",
    "Completion rate</dt><dd>60%",
    "Manual skip rate</dt><dd>40%",
    "Skipped within 30 seconds</dt><dd>20%",
    en.reportSmartPlaylists,
    en.remotePlay,
    en.reportIOS,
    en.reportWeb,
    en.reportOther,
    "15m · 12.5%",
  ])
    expect(html).toContain(text);
  expect(html).not.toContain("android");
  expect(html).not.toContain(en.reportEmpty);
});

it("defaults to the time calendar and ranking for short listens and respects a manual count choice", () => {
  const report = {
    ...empty,
    days: [{ date: empty.from, plays: 0, ms: 13000 }],
    listening: {
      ...listening,
      activeDays: 1,
      totalMs: 13000,
      songs: [song],
      completed: 0,
      skipped: 0,
      earlySkipped: 0,
      origins: [],
      clients: [],
      comparable: false,
    },
  };
  const html = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual />,
  );
  expect(html).toContain(en.reportDailyTime);
  expect(html).toContain('aria-label="Jan 1, 2026 · 13s" style=');
  expect(html).toContain("Timed track");
  expect(html).not.toContain(en.reportMixes);
  expect(html).not.toContain(en.reportShortOnly);
  expect(html).not.toContain(en.reportHighlights);
  expect(html).not.toContain(en.reportOutcomes);
  expect(html).not.toContain("NaN");
  const countView = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} metric="plays" />,
  );
  expect(countView).toContain(en.reportShortOnly);
  expect(countView).not.toContain("Timed track");
});

it("defaults to plays when available and keeps time rankings independent of the play leaders", () => {
  const report = {
    ...empty,
    stats: { ...zero, plays: 1, independentPlays: 1 },
    days: [{ date: empty.from, plays: 1, ms: listening.totalMs }],
    listening: { ...listening, songs: [song] },
  };
  const plays = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} />,
  );
  expect(plays).toContain(en.reportDaily);
  expect(plays).not.toContain(en.reportDailyTime);
  expect(plays).not.toContain("Timed track");
  const time = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} metric="ms" />,
  );
  expect(time).toContain(en.reportDailyTime);
  expect(time).toContain("Timed track");
  expect(time).toContain(en.reportMixes);
});

it("shows play count changes independently of listening time comparisons", () => {
  const report = {
    ...empty,
    comparable: true,
    stats: { ...zero, plays: 1, independentPlays: 1 },
    days: [{ date: empty.from, plays: 1, ms: listening.totalMs }],
    listening: { ...listening, comparable: false },
  };
  const html = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} />,
  );
  expect(html).toContain(`${en.reportPlays}</dt><dd>1<small>+1</small>`);
  expect(html).toContain(en.reportCompared);
  expect(html).not.toContain("+1h");
});

it("shows the full completed album count, first completion and minimum listens per track", () => {
  const report = {
    ...empty,
    stats: { ...zero, plays: 6, independentPlays: 6 },
    days: [{ date: empty.from, plays: 6, ms: 0 }],
    completedAlbumCount: 25,
    completedAlbums: [
      {
        id: "album",
        name: "Full album",
        artist: "Duo",
        tracks: 3,
        totalTracks: 3,
        plays: 6,
        independentPlays: 6,
        ms: 0,
        rounds: 2,
        firstCompletion: true,
      },
    ],
  };
  const html = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} />,
  );
  expect(html).toContain(`${en.reportCompletedAlbums} · 25`);
  expect(html).toContain(en.reportFirstCompletion);
  expect(html).toContain(en.reportRounds.replace("{n}", "2"));
});

it("shows steady tracks by distinct listening days", () => {
  const report = {
    ...empty,
    stats: { ...zero, plays: 12, independentPlays: 12 },
    days: [{ date: empty.from, plays: 12, ms: 0 }],
    steady: [{ ...song, plays: 12, independentPlays: 8, days: 3 }],
  };
  const html = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} />,
  );
  expect(html).toContain(en.reportSteadyHint);
  expect(html).toContain("3 days · 8 independent listens · 12 plays");
});

it("avoids fake comparisons and empty charts without plays", () => {
  const html = renderToStaticMarkup(
    <ReportBody report={empty} tz="UTC" annual />,
  );
  expect(html).toContain(en.reportEmpty);
  expect(html).toContain("Independent listens</dt><dd>0</dd>");
  expect(html).toContain(en.reportPartial);
  expect(html).not.toContain(en.reportCompared);
  expect(html).not.toContain(en.reportHighlights);
  expect(html).not.toContain(en.reportHabits);
  expect(html).not.toContain("NaN");
});

it("groups the busiest day and both streaks above the hourly chart", () => {
  const report = {
    ...empty,
    stats: { ...zero, plays: 1, independentPlays: 1, activeDays: 1, tracks: 1 },
    days: [{ date: empty.from, plays: 1, ms: 0 }],
    currentStreak: 1,
    longestStreak: 1,
  };
  const html = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual={false} />,
  );
  const habits = html.indexOf(en.reportHabits);
  expect(habits).toBeGreaterThan(-1);
  for (const label of [en.reportPeak, en.reportLongest, en.reportCurrent]) {
    expect(html.indexOf(label)).toBeGreaterThan(habits);
    expect(html.lastIndexOf(label)).toBeLessThan(html.indexOf(en.reportHours));
  }
});

it("shows sparse year highlights and track controls without a bulk action row", () => {
  const track = {
    id: "a",
    title: "First song",
    artist: "",
    albumId: "abc",
    favorite: false,
  } as Track;
  const report = {
    ...empty,
    comparable: true,
    stats: { ...zero, plays: 1, independentPlays: 1, activeDays: 1, tracks: 1 },
    days: [{ date: "2026-01-01", plays: 1, ms: 0 }],
    hours: [1, ...Array(23).fill(0)],
    weekdays: [0, 0, 0, 1, 0, 0, 0],
    first: { track, playedAt: Date.parse("2026-01-01T00:15:00Z") },
    songs: [
      {
        ...song,
        track,
        plays: 1,
        independentPlays: 1,
        days: 1,
        peakDate: "2026-01-01",
        peakPlays: 1,
        gapDays: 0,
        previousPlays: 0,
      },
    ],
    genres: [{ name: "", plays: 1 }],
    decades: [{ name: "", plays: 1 }],
    currentStreak: 1,
    longestStreak: 1,
    libraryTracks: 4,
    heardTracks: 1,
    newTracks: 1,
  };
  const html = renderToStaticMarkup(
    <ReportBody report={report} tz="UTC" annual />,
  );
  const peak = html.indexOf(en.reportPeak);
  expect(peak).toBeGreaterThan(html.indexOf(en.reportHighlights));
  expect(peak).toBeLessThan(html.indexOf(en.reportDaily));
  for (const text of [
    en.reportHighlights,
    en.reportCompared,
    en.reportNoChange,
    en.reportFirst,
    en.unknownGenre,
    en.unknownYear,
    en.reportFavorite,
    "Top 20 by independent listens",
    "1 play · 1 day",
    "25%",
  ])
    expect(html).toContain(text);
  expect(html).not.toContain('class="report-actions"');
  expect(html).not.toContain(en.playAll);
  expect(html).not.toContain("Save as playlist");
  expect(html).not.toContain("NaN");
});

it("keeps total plays visible and shows independent listening ranks and growth", () => {
  const song = {
    track: { id: "a", title: "Looped", artist: "", albumId: "abc" } as Track,
    plays: 14,
    ms: 0,
    independentPlays: 3,
    previousIndependentPlays: 1,
    previousPlays: 30,
    days: 2,
    peakDate: empty.from,
    peakPlays: 12,
    gapDays: 0,
  };
  const html = renderToStaticMarkup(
    <ReportBody
      report={{
        ...empty,
        comparable: true,
        stats: { ...zero, plays: 14, independentPlays: 3, tracks: 1 },
        previous: { ...zero, plays: 30, independentPlays: 1 },
        days: [{ date: empty.from, plays: 14, ms: 0 }],
        songs: [song],
        rising: [song],
      }}
      tz="UTC"
      annual={false}
    />,
  );
  expect(html).toContain("Top 20 by independent listens");
  expect(html).toContain("Independent listens</dt><dd>3<small>+2</small>");
  expect(html).toContain("3 independent listens · 14 plays · 2 days · +2");
  expect(html).not.toContain("+-16");
});

it("has both translations for report content", () => {
  for (const key of Object.keys(en) as TextKey[]) {
    if (key.startsWith("report")) expect(zh[key], key).not.toBe(en[key]);
  }
});
