import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Heart, Play } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { playBrowse } from "./browse-api";
import { Cover, FavoriteButton, IconButton, Menu, Modal } from "./components";
import { useApp } from "./context";
import { DialogPresence } from "./dialog-presence";
import type { TextKey } from "./i18n";
import { formatMembers, type Track } from "./model";
import { usePage } from "./page-cache";
import { player } from "./player";
import { PlayingArtworkStatus } from "./playing-waveform";
import { ReportError, useReportText } from "./report-common";
import {
  type Group,
  playable,
  type Play as RecordedPlay,
  type Report,
  type ReportMetric,
  reportPath,
  type Song,
} from "./report-model";
import { Select, SelectOption } from "./select";
import { TrackDetails } from "./track-details";

function usePlayTrack() {
  const { prefs, isNotInterested, notice, t } = useApp();
  const skip = (track: Track) =>
    prefs.skipNotInterested && isNotInterested(track);
  return (tracks: Track[], selected: Track, album = false) => {
    const queue = playable(tracks, skip, selected);
    if (!queue.length) return notice(t("noAutoTracks"));
    player.replace(
      queue,
      queue.indexOf(selected),
      album ? "album" : "track",
      "report",
    );
  };
}

function TrackRow({
  track,
  onPlay,
  children,
  rank,
}: {
  track: Track;
  onPlay: () => void;
  children?: ReactNode;
  rank?: number;
}) {
  const { t, toggleFavorite, lib } = useApp();
  const [details, setDetails] = useState(false);
  const title = track.title || track.filename;
  const playing = useSyncExternalStore(
    player.subscribe,
    () => {
      const state = player.snapshot();
      return state.queue[state.index]?.id === track.id ? state.playing : null;
    },
    () => null,
  );
  return (
    <li className="report-row">
      {rank && <span className="report-rank">{rank}</span>}
      <button
        type="button"
        className="track-art"
        disabled={track.missing}
        aria-label={`${t("play")} ${title}`}
        onClick={onPlay}
      >
        <Cover track={track} className={children ? "report-cover-large" : ""} />
        {playing === null ? (
          <Play size={16} fill="currentColor" />
        ) : (
          <PlayingArtworkStatus
            playing={playing}
            label={t(playing ? "queuePlaying" : "queuePaused")}
          />
        )}
      </button>
      <div className="report-copy">
        <button
          type="button"
          className="track-title"
          disabled={track.missing}
          onClick={onPlay}
        >
          {title}
        </button>
        <span>
          {formatMembers(track.artist, lib.tagSeparators, track.artists) ||
            t("unknownArtist")}
        </span>
        {track.missing && <span>{t("missing")}</span>}
        {children}
      </div>
      <FavoriteButton
        label={t(track.favorite ? "reportUnfavorite" : "reportFavorite")}
        active={track.favorite}
        disabled={track.missing}
        onClick={() => void toggleFavorite(track)}
      >
        <Heart size={17} fill={track.favorite ? "currentColor" : "none"} />
      </FavoriteButton>
      <Menu>
        {(close) => (
          <>
            <button
              type="button"
              disabled={track.missing}
              onClick={() => {
                player.add([track], true);
                close();
              }}
            >
              {t("playNext")}
            </button>
            <button
              type="button"
              disabled={track.missing}
              onClick={() => {
                player.add([track]);
                close();
              }}
            >
              {t("addQueue")}
            </button>
            <button
              type="button"
              onClick={() => {
                setDetails(true);
                close();
              }}
            >
              {t("details")}
            </button>
          </>
        )}
      </Menu>
      <DialogPresence>
        {details && (
          <TrackDetails track={track} close={() => setDetails(false)} />
        )}
      </DialogPresence>
    </li>
  );
}

export function DayHistory({
  day,
  tz,
  metric,
  close,
}: {
  day: string;
  tz: string;
  metric: ReportMetric;
  close: () => void;
}) {
  const [page, setPage] = useState(1);
  const { date, timestamp, count, time, number, t } = useReportText();
  const { data, loading, error, refresh } = usePage<{
    items: RecordedPlay[];
    total: number;
  }>(reportPath({ from: day, to: day }, tz, { page, metric }), {
    restoreScroll: false,
  });
  const play = usePlayTrack();
  return (
    <Modal title={date(day, { dateStyle: "full" })} close={close}>
      {loading && <p role="status">{t("loadingLibrary")}</p>}
      {error && <ReportError error={error} retry={refresh} />}
      {data && (
        <>
          <div className="report-line">
            <strong>
              {metric === "ms"
                ? t("reportSessions").replace("{n}", number(data.total))
                : count(data.total)}
            </strong>
            {data.total > 50 && (
              <div className="report-actions">
                <IconButton
                  label={t("previousPage")}
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft size={18} />
                </IconButton>
                {page} / {Math.ceil(data.total / 50)}
                <IconButton
                  label={t("nextPage")}
                  disabled={page * 50 >= data.total}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight size={18} />
                </IconButton>
              </div>
            )}
          </div>
          <ol className="report-list">
            {data.items.map(({ track, playedAt, ms }, i) => (
              <TrackRow
                key={`${playedAt}-${i}`}
                track={track}
                onPlay={() => play([track], track)}
              >
                <time dateTime={new Date(playedAt).toISOString()}>
                  {timestamp(playedAt)}
                  {metric === "ms" && ms !== undefined && ` · ${time(ms)}`}
                </time>
              </TrackRow>
            ))}
          </ol>
        </>
      )}
    </Modal>
  );
}

function AlbumRemainder({
  report,
  tz,
  album,
  close,
}: {
  report: Report;
  tz: string;
  album: Group;
  close: () => void;
}) {
  const { t } = useApp();
  const play = usePlayTrack();
  const { data, loading, error, refresh } = usePage<{ items: Track[] }>(
    reportPath(report, tz, { albumId: album.id }),
    { restoreScroll: false },
  );
  return (
    <Modal
      title={`${album.name || t("unknownAlbum")} · ${t("reportRemaining")}`}
      close={close}
    >
      {loading && <p role="status">{t("loadingLibrary")}</p>}
      {error && <ReportError error={error} retry={refresh} />}
      {data &&
        (data.items.length ? (
          <ol className="report-list">
            {data.items.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                onPlay={() => play(data.items, track, true)}
              />
            ))}
          </ol>
        ) : (
          <p>{t("allTracksHeard")}</p>
        ))}
    </Modal>
  );
}

const rankings = {
  songs: "tracks",
  artists: "artists",
  albums: "albums",
} as const;
const mixes = {
  discoveries: "reportNew",
  uncollected: "reportUncollected",
  rediscovered: "reportRediscovered",
  rising: "reportRising",
  loops: "reportLoops",
  unfinished: "reportUnfinished",
  completedAlbums: "reportCompletedAlbums",
  steady: "reportSteady",
} as const;
type Chart = keyof typeof rankings | keyof typeof mixes;
// The report API caps each ranked list independently of the collapsed preview.
const reportListLimit = 20;
const hints = {
  songs: "reportIndependentHint",
  artists: "reportIndependentHint",
  albums: "reportIndependentHint",
  discoveries: "reportNewHint",
  uncollected: "reportUncollectedHint",
  rediscovered: "reportRediscoveredHint",
  rising: "reportIndependentRisingHint",
  loops: "reportLoopsHint",
  unfinished: "reportUnfinishedHint",
  completedAlbums: "reportCompletedHint",
  steady: "reportSteadyHint",
} as const;

type GroupChart = "artists" | "albums" | "unfinished" | "completedAlbums";

function GroupRow({
  group,
  rank,
  chart,
  metric,
  onRemaining,
}: {
  group: Group;
  rank: number;
  chart: GroupChart;
  metric: ReportMetric;
  onRemaining: () => void;
}) {
  const { t, time, count, number, rankedCount } = useReportText();
  const { notice } = useApp();
  const artist = chart === "artists";
  const params = { section: artist ? "artists" : "albums", detail: group.id };
  const title = group.name || t(artist ? "unknownArtist" : "unknownAlbum");
  const detail = metric === "ms" ? time(group.ms) : rankedCount(group);
  const progress =
    artist || group.tracks > group.totalTracks || metric === "ms"
      ? count(group.tracks, "Track")
      : `${t("reportPlayed")} ${group.tracks}/${group.totalTracks}`;
  return (
    <li className="report-row">
      <span className="report-rank">{rank}</span>
      <Link to="/$section/$detail" params={params} aria-label={title}>
        <Cover
          artwork={group.artwork}
          className={
            artist ? "report-artist" : group.artist ? "report-cover-large" : ""
          }
        />
      </Link>
      <div className="report-copy">
        <Link className="track-title" to="/$section/$detail" params={params}>
          {title}
        </Link>
        {group.artist && <span>{group.artist}</span>}
        <small>
          {detail} · {progress}
          {chart === "completedAlbums" &&
            group.firstCompletion &&
            ` · ${t("reportFirstCompletion")}`}
          {chart === "completedAlbums" && group.rounds > 1
            ? ` · ${t("reportRounds").replace("{n}", number(group.rounds))}`
            : null}
        </small>
      </div>
      {chart === "unfinished" ? (
        <button type="button" className="secondary" onClick={onRemaining}>
          {t("reportRemaining")} <ChevronRight size={15} />
        </button>
      ) : (
        <IconButton
          label={`${t("play")} ${title}`}
          onClick={() => {
            void playBrowse(
              { ...params, sort: artist ? undefined : "number" },
              artist ? "track" : "album",
              false,
              "report",
            ).catch((err) => notice(t(err.message as TextKey) || err.message));
          }}
        >
          <Play size={16} fill="currentColor" />
        </IconButton>
      )}
    </li>
  );
}

function SongStats({
  song,
  chart,
  metric,
}: {
  song: Song;
  chart: Chart;
  metric: ReportMetric;
}) {
  const { date, number, count, time, rankedCount, t } = useReportText();
  if (metric === "ms")
    return (
      <small>
        {time(song.ms)} · {count(song.plays)}
      </small>
    );
  if (chart === "steady")
    return (
      <small>
        {count(song.days, "Day")} · {rankedCount(song)}
      </small>
    );
  const summary = `${rankedCount(song)} · ${count(song.days, "Day")}`;
  const increase = song.independentPlays - song.previousIndependentPlays;
  if (chart === "loops")
    return (
      <small>
        {date(song.peakDate)} · {count(song.peakPlays)}
      </small>
    );
  return (
    <small>
      {summary}
      {chart === "rediscovered" &&
        ` · ${t("reportGap").replace("{n}", number(song.gapDays))}`}
      {chart === "rising" && ` · +${number(increase)}`}
    </small>
  );
}

function chartRows(report: Report, chart: Chart, metric: ReportMetric) {
  const ranked = metric === "ms" ? report.listening : report;
  switch (chart) {
    case "artists":
    case "albums":
      return { groups: ranked[chart], chart };
    case "unfinished":
    case "completedAlbums":
      return { groups: report[chart], chart };
    case "songs":
      return { songs: ranked.songs };
    default:
      return { songs: report[chart] };
  }
}

function ChartList({
  report,
  tz,
  chart,
  metric = "plays",
}: {
  report: Report;
  tz: string;
  chart: Chart;
  metric?: ReportMetric;
}) {
  const [expanded, setExpanded] = useState(false);
  const [remaining, setRemaining] = useState<Group>();
  const play = usePlayTrack();
  const { t } = useApp();
  const { groups, songs, chart: groupChart } = chartRows(report, chart, metric);
  const rows = groups ?? songs;
  const size = rows.length;
  const hint = metric === "ms" ? "reportTimeRankHint" : hints[chart];
  const limit = expanded ? size : 5;
  const tracks = songs?.map((s) => s.track) ?? [];
  return (
    <>
      <p className="help">{t(hint).replace("{n}", String(reportListLimit))}</p>
      {!size ? (
        <p className="home-empty">{t("reportNoMatches")}</p>
      ) : (
        <ol className="report-list">
          {groups
            ? groups
                .slice(0, limit)
                .map((group, i) => (
                  <GroupRow
                    key={group.id}
                    group={group}
                    rank={i + 1}
                    chart={groupChart}
                    metric={metric}
                    onRemaining={() => setRemaining(group)}
                  />
                ))
            : songs.slice(0, limit).map((song, i) => (
                <TrackRow
                  key={song.track.id}
                  rank={i + 1}
                  track={song.track}
                  onPlay={() => play(tracks, song.track)}
                >
                  <SongStats song={song} chart={chart} metric={metric} />
                </TrackRow>
              ))}
        </ol>
      )}
      {size > 5 && (
        <button
          type="button"
          className="subtle full-width"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {t(expanded ? "reportLess" : "reportListMore")} · {size}
        </button>
      )}
      <DialogPresence>
        {remaining && (
          <AlbumRemainder
            album={remaining}
            report={report}
            tz={tz}
            close={() => setRemaining(undefined)}
          />
        )}
      </DialogPresence>
    </>
  );
}

export function ReportLists({
  report,
  tz,
  metric,
}: {
  report: Report;
  tz: string;
  metric: ReportMetric;
}) {
  const { t } = useApp();
  const [top, setTop] = useState<keyof typeof rankings>("songs");
  const available = (Object.keys(mixes) as (keyof typeof mixes)[]).filter(
    (key) => key !== "rising" || report.comparable,
  );
  const size = (key: keyof typeof mixes) =>
    key === "completedAlbums" ? report.completedAlbumCount : report[key].length;
  const [selectedMix, setMix] = useState(
    () => available.find((key) => size(key) > 0) ?? available[0],
  );
  const mix = available.includes(selectedMix) ? selectedMix : available[0];
  const showMixes =
    report.stats.plays > 0 || available.some((key) => size(key) > 0);
  return (
    <div className={showMixes ? "report-columns" : undefined}>
      <section>
        <div className="report-line">
          <h2>{t(metric === "ms" ? "reportTopTime" : "reportTop")}</h2>
          <div className="report-tabs">
            {(Object.keys(rankings) as (keyof typeof rankings)[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={top === key}
                onClick={() => setTop(key)}
              >
                {t(rankings[key])}
              </button>
            ))}
          </div>
        </div>
        <ChartList
          key={top}
          report={report}
          tz={tz}
          chart={top}
          metric={metric}
        />
      </section>
      {showMixes && (
        <section>
          <div className="report-line">
            <h2>{t("reportMixes")}</h2>
            <Select
              aria-label={t("reportMixes")}
              value={mix}
              onChange={(e) => setMix(e.target.value as keyof typeof mixes)}
            >
              {available.map((key) => (
                <SelectOption key={key} value={key}>
                  {t(mixes[key])} · {size(key)}
                </SelectOption>
              ))}
            </Select>
          </div>
          <ChartList key={mix} report={report} tz={tz} chart={mix} />
        </section>
      )}
    </div>
  );
}
