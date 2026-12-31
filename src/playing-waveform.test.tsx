import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PlayingArtworkStatus, waveformFrame } from "./playing-waveform";

it("matches the centered iOS bars and loops continuously", () => {
  const heights = [7.703, 14.396, 12.763, 11.438, 5.862];
  const bars = waveformFrame(0.22, 0);
  const end = waveformFrame(4.9 - 0.000001, 0);
  const start = waveformFrame(0, 0);
  expect(bars).toHaveLength(5);
  bars.forEach((bar, i) => {
    expect(bar.height).toBeCloseTo(heights[i], 3);
    expect(bar.width).toBe(2.4);
    expect(bar.x + bar.width / 2).toBeCloseTo((i - 2) * 4.4);
    expect(bar.y + bar.height / 2).toBe(0);
    expect(end[i].height).toBeCloseTo(start[i].height, 3);
  });
});

it("morphs the two inner bars into pause and leaves a still reduced-motion frame", () => {
  const still = waveformFrame(null, 0);
  const halfway = waveformFrame(null, 0.5);
  const closing = waveformFrame(null, 0.75);
  const paused = waveformFrame(null, 1);
  expect(still[2].height).toBeCloseTo(16.35);
  const centers = closing.map((bar) => bar.x + bar.width / 2);
  expect(centers[0]).toBeLessThan(centers[1]);
  expect(centers[4]).toBeGreaterThan(centers[3]);
  expect(paused).toEqual(waveformFrame(2, 1));
  paused.forEach((bar, i) => {
    expect(halfway[i].width).toBeCloseTo((bar.width + still[i].width) / 2);
    expect(halfway[i].height).toBeCloseTo((bar.height + still[i].height) / 2);
    if (i === 1 || i === 3) {
      expect(bar).toMatchObject({ width: 3.6, height: 14 });
      expect(Math.abs(bar.x + bar.width / 2)).toBeCloseTo(3.8);
    } else expect(bar.width).toBe(0);
  });
});

it("keeps the same five bars and a single status label while paused", () => {
  for (const playing of [false, true]) {
    const label = playing ? "Now playing" : "Paused";
    const html = renderToStaticMarkup(
      <PlayingArtworkStatus playing={playing} label={label} />,
    );
    expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain('aria-hidden="true"');
    expect(html.match(/<rect /g)).toHaveLength(5);
  }
});
