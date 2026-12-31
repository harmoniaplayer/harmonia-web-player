import { useApp } from "./context";
import type { TextKey } from "./i18n";

export function listeningTime(ms: number, locale: string) {
  const unit = (n: number, unit: string) =>
    n.toLocaleString(locale, { style: "unit", unit, unitDisplay: "narrow" });
  if (ms > 0 && ms < 1000) return `<${unit(1, "second")}`;
  // Match iOS Duration's two nonzero units and round ties to even.
  const step = ms >= 3600000 && ms % 3600000 >= 60000 ? 60000 : 1000;
  const value = ms / step;
  const lower = Math.floor(value);
  const rounded =
    value - lower === 0.5 ? lower + (lower % 2) : Math.round(value);
  const seconds = (rounded * step) / 1000;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = seconds % 60;
  const parts: string[] = [];
  if (hours) parts.push(unit(hours, "hour"));
  if (minutes) parts.push(unit(minutes, "minute"));
  if (seconds === 0 || remainder) parts.push(unit(remainder, "second"));
  return parts.join(" ");
}

export function useReportText() {
  const { t, prefs } = useApp();
  const locale = prefs.language === "zh" ? "zh-CN" : "en-US";
  const number = (n: number) => n.toLocaleString(locale);
  const time = (ms: number) => listeningTime(ms, locale);
  const percent = (share: number) =>
    share.toLocaleString(locale, {
      style: "percent",
      maximumFractionDigits: 1,
    });
  const count = (
    n: number,
    unit: "Play" | "Day" | "Track" | "Listen" = "Play",
  ) => t(`report${unit}${n === 1 ? "One" : "Many"}`).replace("{n}", number(n));
  const rankedCount = ({
    plays,
    independentPlays,
  }: {
    plays: number;
    independentPlays: number;
  }) =>
    t("reportRankedCount")
      .replace("{listens}", count(independentPlays, "Listen"))
      .replace("{plays}", count(plays));
  const date = (
    value: string,
    options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
  ) =>
    new Date(value.length === 7 ? `${value}-01` : value).toLocaleDateString(
      locale,
      { ...options, timeZone: "UTC" },
    );
  const timestamp = (time: number, withDate = false) =>
    new Date(time).toLocaleString(locale, {
      ...(withDate && { month: "short", day: "numeric" }),
      timeStyle: withDate ? undefined : "medium",
      ...(withDate && { hour: "numeric", minute: "2-digit" }),
    });
  const weekdays = () =>
    Array.from({ length: 7 }, (_, i) =>
      date(`2024-01-0${i + 1}`, { weekday: "short" }),
    );
  return {
    t,
    locale,
    number,
    time,
    percent,
    count,
    rankedCount,
    date,
    timestamp,
    weekdays,
  };
}

export function ReportError({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  const { t } = useApp();
  return (
    <div className="error-banner" role="alert">
      <span>{t(error as TextKey) || error}</span>
      <button type="button" className="secondary" onClick={retry}>
        {t("retry")}
      </button>
    </div>
  );
}
