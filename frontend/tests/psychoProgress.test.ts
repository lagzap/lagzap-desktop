import { describe, expect, test } from "bun:test";
import { backload, newProgressState, stepProgress } from "../utils/psychoProgress";

/** Runs the bar at 60 fps against a real-progress function (seconds → %). */
function run(seconds: number, real: (s: number) => number) {
  const state = newProgressState(0);
  const frames: { s: number; real: number; shown: number }[] = [];
  for (let f = 0; f <= seconds * 60; f++) {
    const ms = (f * 1000) / 60;
    const r = Math.min(100, real(ms / 1000));
    frames.push({ s: ms / 1000, real: r, shown: stepProgress(state, r, ms) });
  }
  return frames;
}

const stepped = (total: number, every: number) => (s: number) => (Math.floor(s / every) * every * 100) / total;

describe("psycho progress", () => {
  test("never goes backwards and only real completion reaches 100", () => {
    const frames = run(61, stepped(60, 2));
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].shown).toBeGreaterThanOrEqual(frames[i - 1].shown);
      if (frames[i].real < 100) expect(frames[i].shown).toBeLessThanOrEqual(99);
    }
    expect(frames.at(-1)!.shown).toBe(100);
  });

  test("fills to 100 quickly once the work is done", () => {
    const frames = run(61, stepped(60, 2));
    const done = frames.find((f) => f.real >= 100)!;
    const full = frames.find((f) => f.shown >= 100)!;
    expect(full.s - done.s).toBeLessThan(0.5);
  });

  test("keeps moving while the real work waits", () => {
    // 20s with no news at 50%.
    const frames = run(40, (s) => (s < 20 ? s * 2.5 : 50));
    const at = (s: number) => frames.find((f) => f.s >= s)!.shown;
    expect(at(39)).toBeGreaterThan(at(25) + 1);
  });

  test("does not race ahead of the real work early", () => {
    // Nothing done for 10s (checking the internet first).
    const frames = run(10, () => 0);
    expect(frames.at(-1)!.shown).toBeLessThan(12);
  });

  test("stays close to the real work, never far ahead", () => {
    for (const total of [15, 60, 120]) {
      for (const f of run(total, stepped(total, 2))) {
        if (f.real >= 100) continue;
        expect(f.shown).toBeLessThanOrEqual(f.real + 12);
      }
    }
  });

  test("seems to speed up: slower than real early, level at the ends", () => {
    expect(backload(0)).toBe(0);
    expect(backload(100)).toBeCloseTo(100);
    expect(backload(50)).toBeLessThan(50);
    for (let r = 1; r <= 100; r++) expect(backload(r)).toBeGreaterThan(backload(r - 1));
    expect(backload(100) - backload(90)).toBeGreaterThan(backload(10) - backload(0));
  });
});
