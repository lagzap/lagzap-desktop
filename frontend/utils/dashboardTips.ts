export type TipId = "realtime" | "depth" | "multi" | "gaming" | "domestic" | "multiPlan" | "routeLevel";
export type Depth = "veryLow" | "low" | "medium" | "high";

export interface TipContext {
  active: boolean;
  admin: boolean;
  basic: boolean;
  maxInternets: number;
  usableInternets: number;
  usedInternets: number;
  loss: number;
  jitter: number;
  realtime: boolean;
  depth: Depth;
  gaming: boolean;
  domestic: boolean;
}

export interface Tip {
  id: TipId;
  upgrade: boolean;
  depth?: Depth;
}

const DEPTHS: Depth[] = ["veryLow", "low", "medium", "high"];
const LOSS_HIGH = 1;
const JITTER_HIGH = 10;

/** The tips that fit now, best first: ones the plan already allows, ranked by
 * what the user's own network shows (loss, then jitter), then at most one
 * that needs a higher plan. No plan, no tips. */
export function pickTips(c: TipContext): Tip[] {
  if (!c.active) return [];
  const own: Tip[] = [];
  const upgrades: Tip[] = [];
  const multiAllowed = c.admin || c.maxInternets === 0 || c.maxInternets >= 2;
  if (c.usableInternets >= 2 && c.usedInternets <= 1) {
    (multiAllowed ? own : upgrades).push({ id: multiAllowed ? "multi" : "multiPlan", upgrade: !multiAllowed });
  }
  if (!c.basic && !c.realtime) own.push({ id: "realtime", upgrade: false });
  const best = c.basic ? "medium" : "high";
  if (DEPTHS.indexOf(c.depth) < DEPTHS.indexOf(best)) own.push({ id: "depth", upgrade: false, depth: best });
  if (!c.gaming) own.push({ id: "gaming", upgrade: false });
  if (!c.domestic) own.push({ id: "domestic", upgrade: false });
  if (c.basic) upgrades.push({ id: "routeLevel", upgrade: true });

  const first = c.loss >= LOSS_HIGH ? "multi" : c.jitter >= JITTER_HIGH ? "realtime" : "";
  own.sort((a, b) => Number(b.id === first) - Number(a.id === first));
  return [...own, ...upgrades.slice(0, 1)];
}
