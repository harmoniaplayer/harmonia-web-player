import type { TextKey } from "./i18n";
import { useReportText } from "./report-common";
import type { ListeningShare, Report, ReportListening } from "./report-model";

function TimeTotal({
  label,
  ms,
  previous,
}: {
  label: string;
  ms: number;
  previous?: number;
}) {
  const { t, time, percent } = useReportText();
  function change(baseline: number) {
    const delta = ms - baseline;
    if (delta === 0) return t("reportNoChange");
    const sign = delta > 0 ? "+" : "−";
    const difference = Math.abs(delta);
    const amount = sign + time(difference);
    return baseline
      ? `${amount} (${sign}${percent(difference / baseline)})`
      : amount;
  }
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {time(ms)}
        {previous !== undefined && <small>{change(previous)}</small>}
      </dd>
    </div>
  );
}

export function ListeningSummary({ report }: { report: Report }) {
  const { t, date, count } = useReportText();
  const info = report.listening;
  if (!info.totalMs) return null;
  return (
    <>
      <dl className="report-totals report-time-totals">
        <TimeTotal
          label={t("reportTotalTime")}
          ms={info.totalMs}
          previous={info.comparable ? info.previousMs : undefined}
        />
        {info.activeDays > 0 && (
          <TimeTotal
            label={t("reportDailyAverage")}
            ms={Math.floor(info.totalMs / info.activeDays)}
            previous={
              info.comparable && info.previousActiveDays > 0
                ? Math.floor(info.previousMs / info.previousActiveDays)
                : undefined
            }
          />
        )}
      </dl>
      <p className="help">
        {t("reportTimeHint").replace("{days}", count(info.activeDays, "Day"))}
        {info.comparable &&
          !report.comparable &&
          ` ${t("reportCompared")} ${date(report.previousFrom)} – ${date(report.previousTo)}`}
      </p>
    </>
  );
}

const originNames: Record<string, TextKey> = {
  home: "home",
  library: "reportLibrary",
  album: "albums",
  artist: "artists",
  playlist: "playlists",
  smartPlaylist: "reportSmartPlaylists",
  search: "reportSearch",
  favorites: "favorites",
  report: "report",
  recent: "recent",
  folder: "folders",
  genre: "genres",
  queue: "queue",
  cache: "reportCache",
  unknown: "reportUnknown",
};
const clientNames: Record<string, TextKey> = {
  ios: "reportIOS",
  web: "reportWeb",
  server: "remotePlay",
};

function TimeShares({
  title,
  values,
  names,
  totalMs,
}: {
  title: string;
  values: ListeningShare[];
  names: Record<string, TextKey>;
  totalMs: number;
}) {
  const { t, time, percent } = useReportText();
  const totals = new Map<TextKey, number>();
  for (const { name, ms } of values) {
    const key = Object.hasOwn(names, name) ? names[name] : "reportOther";
    totals.set(key, (totals.get(key) ?? 0) + ms);
  }
  return (
    <div>
      <h3>{title}</h3>
      <ol className="report-frequencies report-time-shares">
        {[...totals]
          .sort((a, b) => b[1] - a[1])
          .map(([key, ms]) => (
            <li key={key}>
              <span>{t(key)}</span>
              <span className="report-fill" aria-hidden="true">
                <span style={{ width: `${(100 * ms) / totalMs}%` }} />
              </span>
              <span>
                {time(ms)} · {percent(ms / totalMs)}
              </span>
            </li>
          ))}
      </ol>
    </div>
  );
}

export function ListeningBreakdown({ info }: { info: ReportListening }) {
  const { t, number, percent } = useReportText();
  const total = info.completed + info.skipped;
  const rates = [
    ["reportCompletedRate", info.completed],
    ["reportSkipRate", info.skipped],
    ["reportEarlySkipRate", info.earlySkipped],
  ] as const;
  return (
    <>
      {total > 0 && (
        <section>
          <h2>{t("reportOutcomes")}</h2>
          <dl className="report-totals report-outcomes">
            {rates.map(([key, value]) => (
              <div key={key}>
                <dt>{t(key)}</dt>
                <dd>
                  {percent(value / total)}{" "}
                  <small>
                    {number(value)} / {number(total)}
                  </small>
                </dd>
              </div>
            ))}
          </dl>
          <p className="help">{t("reportOutcomesHint")}</p>
        </section>
      )}
      {info.totalMs > 0 &&
        (info.origins.length > 0 || info.clients.length > 0) && (
          <section>
            <h2>{t("reportTimeBreakdown")}</h2>
            <div className="report-columns">
              {!!info.origins.length && (
                <TimeShares
                  title={t("reportOrigins")}
                  values={info.origins}
                  names={originNames}
                  totalMs={info.totalMs}
                />
              )}
              {!!info.clients.length && (
                <TimeShares
                  title={t("reportClients")}
                  values={info.clients}
                  names={clientNames}
                  totalMs={info.totalMs}
                />
              )}
            </div>
          </section>
        )}
    </>
  );
}
