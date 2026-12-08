/**
 * Progress that feels fast and stays honest.
 *
 * What people judge a progress bar by:
 * - It should never stall, and never go backwards.
 * - A bar that speeds up toward the end feels shorter than the same wait at
 *   a steady pace; one that crawls near the end ("stuck at 99%") feels the
 *   longest of all.
 * - A quick first move shows the work started.
 *
 * So the bar follows the real work at the pace it is measured to go, keeps
 * moving between updates, runs only a little ahead of the real work, and
 * draws the real work a bit behind early and a bit ahead late (it seems to
 * speed up). Only real completion reaches 100, with a short quick fill.
 */

export interface ProgressState {
  shown: number;
  startedAt: number;
  lastTs: number;
  lastReal: number;
  lastRealAt: number;
  rate: number;
}

export function newProgressState(now: number): ProgressState {
  return { shown: 0, startedAt: now, lastTs: now, lastReal: 0, lastRealAt: now, rate: 0 };
}

/** Real progress drawn up to 6 points behind mid-way and level at both
 * ends: it moves slower early and faster late, so it feels like it speeds
 * up. Always rising. */
export function backload(realPct: number): number {
  const r = Math.min(100, Math.max(0, realPct));
  return r - 6 * Math.sin((Math.PI * r) / 100);
}

/** How far ahead of the real work the bar may run: more early, when updates
 * are far apart, less near the end, so it never waits long at the top. */
export function leadAllowance(realPct: number): number {
  return 3 + 7 * (1 - Math.min(100, Math.max(0, realPct)) / 100);
}

/** The quick first move: 0 to 6 in about a second. */
export function openingFloor(elapsedMs: number): number {
  const u = Math.min(1, Math.max(0, elapsedMs / 1200));
  return 6 * (1 - Math.pow(1 - u, 3));
}

/** The slowest the bar moves while it has room: still visibly alive. */
const MIN_SPEED = 0.25;
/** Without news from the real work, the room ahead grows this fast (%/s),
 * up to IDLE_ROOM, so a long quiet step still shows movement. */
const IDLE_GROWTH = 0.2;
const IDLE_ROOM = 15;

/** Moves the bar one frame toward the real progress and returns what to
 * show. */
export function stepProgress(state: ProgressState, realPct: number, now: number): number {
  const dt = Math.min(0.1, Math.max(0, (now - state.lastTs) / 1000));
  state.lastTs = now;
  const real = Math.min(100, Math.max(0, realPct));

  if (real >= 100) {
    state.shown = Math.min(100, state.shown + Math.max(40, (100 - state.shown) * 8) * dt);
    return state.shown;
  }

  // The real work's pace, smoothed over its last updates.
  if (real > state.lastReal) {
    const since = Math.max(0.25, (now - state.lastRealAt) / 1000);
    const measured = (real - state.lastReal) / since;
    state.rate = state.rate > 0 ? state.rate * 0.6 + measured * 0.4 : measured;
    state.lastReal = real;
    state.lastRealAt = now;
  }

  const base = backload(real);
  const opening = openingFloor(now - state.startedAt);
  const idle = (now - state.lastRealAt) / 1000;
  const ceiling = Math.min(99, Math.max(opening, base + leadAllowance(real) + Math.min(IDLE_ROOM, idle * IDLE_GROWTH)));

  // A little under the measured pace, so between updates it keeps moving
  // but seldom gets far ahead.
  let speed = Math.max(MIN_SPEED, state.rate * 0.85);
  // The real work jumped ahead, or the opening move: catch up in a moment.
  if (state.shown < base) speed = Math.max(speed, (base - state.shown) * 3);
  if (state.shown < opening) speed = Math.max(speed, (opening - state.shown) * 4);
  // Ease in toward the room's edge instead of hitting it.
  const room = ceiling - state.shown;
  if (room <= 0) return state.shown;
  speed = Math.min(speed, Math.max(MIN_SPEED, room * 1.5));

  state.shown = Math.min(ceiling, state.shown + speed * dt);
  return state.shown;
}
