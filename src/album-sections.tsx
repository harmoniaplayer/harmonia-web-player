import { ChevronDown, ChevronRight, ListPlus, Play } from "lucide-react";
import { IconButton } from "./components";
import { useApp } from "./context";
import { type AlbumSection, duration, type Track } from "./model";

type AlbumRow =
  | { section: AlbumSection; depth: number; key: string }
  | { track: Track; index: number; startsStandalone: boolean };

// A web page starts with its full breadcrumb, even if the previous page
// ended partway through a work. Headers never consume a track index.
export function albumRows(
  tracks: Track[],
  grouped: boolean,
  folded: ReadonlySet<string>,
): AlbumRow[] {
  const rows: AlbumRow[] = [];
  let previous: AlbumSection[] = [];
  tracks.forEach((track, index) => {
    const path = grouped ? (track.sections ?? []) : [];
    let hidden = false;
    for (const [depth, section] of path.entries()) {
      if (previous[depth]?.id !== section.id)
        rows.push({ section, depth, key: `${section.id}-${track.id}` });
      if (folded.has(section.id)) {
        hidden = true;
        break;
      }
    }
    if (!hidden)
      rows.push({
        track,
        index,
        startsStandalone: !path.length && previous.length > 0,
      });
    previous = path;
  });
  return rows;
}

export function AlbumSectionHeader({
  section,
  depth,
  folded,
  toggle,
  play,
  append,
}: {
  section: AlbumSection;
  depth: number;
  folded: boolean;
  toggle: () => void;
  play: () => void;
  append: () => void;
}) {
  const { t } = useApp();
  const Arrow = folded ? ChevronRight : ChevronDown;
  return (
    <div
      className={`album-section-header${depth ? " nested" : ""}`}
      style={{ paddingInlineStart: `min(${depth * 16 + 6}px, 15%)` }}
    >
      <button
        type="button"
        className="album-section-name"
        aria-expanded={!folded}
        onClick={toggle}
      >
        <Arrow size={16} aria-hidden="true" />
        <span>{section.title}</span>
        <small>
          {section.trackCount} {t("tracks")}
          {section.movementTotal && section.movementTotal !== section.trackCount
            ? ` · ${section.movementTotal} ${t("movements")}`
            : ""}{" "}
          · {duration(section.duration)}
        </small>
      </button>
      <IconButton
        label={`${t("playSection")} · ${section.title}`}
        onClick={play}
      >
        <Play size={15} fill="currentColor" />
      </IconButton>
      <IconButton
        label={`${t("addQueue")} · ${section.title}`}
        onClick={append}
      >
        <ListPlus size={18} />
      </IconButton>
    </div>
  );
}
