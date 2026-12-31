import { useEffect, useRef, useState } from "react";

// Shared with iOS PlaybackMark. Each row is a peak time followed by the
// five levels. This is a playback indicator and needs no audio analysis.
const period = 4.9;
const pulses = [
  [0, 0.88, 0.61, 0.35, 0.16, 0.29],
  [0.24, 0.07, 0.64, 0.95, 0.58, 0.19],
  [0.69, 0.16, 0.29, 0.52, 0.82, 0.95],
  [1.1, 0.46, 0.89, 0.43, 0.2, 0.53],
  [1.37, 0.84, 0.35, 0.95, 0.68, 0.13],
  [1.94, 0.09, 0.37, 0.68, 0.92, 0.53],
  [2.2, 0.34, 0.76, 0.24, 0.39, 0.8],
  [2.58, 0.98, 0.32, 0.66, 0.27, 0.13],
  [2.92, 0.23, 0.74, 0.97, 0.52, 0.68],
  [3.18, 0.42, 0.15, 0.32, 0.84, 0.59],
  [3.73, 0.58, 0.95, 0.48, 0.27, 0.47],
  [4.16, 0.1, 0.47, 0.77, 0.66, 0.95],
  [4.53, 0.53, 0.33, 0.22, 0.83, 0.24],
];
const offsets = [0.04, 0, 0.065, 0.016, 0.09];
const stillLevels = [0.38, 0.58, 0.85, 0.48, 0.24];
const minimum = [4, 5, 7, 5, 4];
const amplitude = [7, 11, 11, 11, 7];

function smooth(x: number) {
  return x * x * (3 - 2 * x);
}

function level(time: number | null, i: number) {
  if (time === null) return stillLevels[i];
  const phase = (time % period) - offsets[i];
  let value = 0.05;
  for (const pulse of pulses) {
    const delta = phase - pulse[0];
    const age = delta - Math.round(delta / period) * period;
    const distance = Math.abs(age) / (age < 0 ? 0.13 : 0.36);
    if (distance < 1) value += pulse[i + 1] * (1 - smooth(distance));
  }
  return Math.min(1, value);
}

export function waveformFrame(time: number | null, pause: number) {
  const blend = smooth(pause);
  return offsets.map((_, i) => {
    const offset = i - 2;
    const keep = Math.abs(offset) === 1;
    const center = offset * 4.4 * (1 - blend) + Math.sign(offset) * 3.8 * blend;
    const width = 2.4 * (1 - blend) + (keep ? 3.6 : 0) * blend;
    const wave = blend === 1 ? 0 : minimum[i] + amplitude[i] * level(time, i);
    const height = wave * (1 - blend) + (keep ? 14 : 0) * blend;
    return {
      x: center - width / 2,
      y: -height / 2,
      width,
      height,
      rx: 1.2 - 0.05 * blend,
    };
  });
}

function PlayingWaveform({ playing }: { playing: boolean }) {
  const icon = useRef<SVGSVGElement>(null);
  const pause = useRef(playing ? 0 : 1);
  // Keep React's initial geometry stable while the animation owns the bars.
  const [initial] = useState(() => waveformFrame(null, playing ? 0 : 1));
  useEffect(() => {
    const svg = icon.current;
    if (!svg) return;
    const bars = Array.from(svg.querySelectorAll("rect"));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const target = playing ? 0 : 1;
    let frame = 0;
    const started = performance.now();
    let previous = started;
    let visible = true;
    function draw(now: number) {
      const step = Math.max(0, now - previous) / 160;
      previous = now;
      const transitioning = pause.current !== target;
      pause.current = motion.matches
        ? target
        : Math.max(0, Math.min(1, pause.current + (playing ? -step : step)));
      const time = motion.matches ? null : (playing ? now : started) / 1000;
      waveformFrame(time, pause.current).forEach((bar, i) => {
        const rect = bars[i];
        rect.y.baseVal.value = bar.y;
        rect.height.baseVal.value = bar.height;
        if (transitioning) {
          rect.x.baseVal.value = bar.x;
          rect.width.baseVal.value = bar.width;
          rect.rx.baseVal.value = bar.rx;
        }
      });
      if (visible && !motion.matches && (playing || pause.current !== target))
        frame = requestAnimationFrame(draw);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      draw(performance.now());
    }
    refresh();
    const observer = new IntersectionObserver(([entry]) => {
      if (visible === entry.isIntersecting) return;
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(svg);
    motion.addEventListener("change", refresh);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", refresh);
    };
  }, [playing]);
  return (
    <svg
      ref={icon}
      className="playing-waveform"
      viewBox="-10 -9 20 18"
      fill="currentColor"
      aria-hidden="true"
    >
      {initial.map((bar, i) => (
        <rect key={offsets[i]} {...bar} />
      ))}
    </svg>
  );
}

export function PlayingArtworkStatus({
  label,
  playing,
}: {
  label: string;
  playing: boolean;
}) {
  return (
    <span
      className="queue-artwork-status track-playing-status"
      role="img"
      aria-label={label}
      title={label}
    >
      <PlayingWaveform playing={playing} />
    </span>
  );
}
