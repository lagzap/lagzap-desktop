import { describe, expect, test } from "bun:test";
import { pickTips, type TipContext } from "../utils/dashboardTips";

const base: TipContext = {
  active: true, admin: false, basic: false, maxInternets: 0, usableInternets: 1, usedInternets: 1,
  loss: 0, jitter: 0, realtime: true, depth: "high", gaming: true, domestic: true,
};
const ids = (c: Partial<TipContext>) => pickTips({ ...base, ...c }).map((t) => t.id);

describe("pickTips", () => {
  test("nothing to suggest, or no plan, gives none", () => {
    expect(ids({})).toEqual([]);
    expect(ids({ active: false, realtime: false })).toEqual([]);
  });
  test("settings the plan allows and the user has off", () => {
    expect(ids({ realtime: false, gaming: false })).toEqual(["realtime", "gaming"]);
    expect(pickTips({ ...base, depth: "low" })[0]).toEqual({ id: "depth", upgrade: false, depth: "high" });
  });
  test("basic plans cap depth at medium and get one upgrade tip last", () => {
    expect(pickTips({ ...base, basic: true, depth: "low", realtime: false })).toEqual([
      { id: "depth", upgrade: false, depth: "medium" },
      { id: "routeLevel", upgrade: true },
    ]);
    expect(ids({ basic: true, depth: "medium" })).toEqual(["routeLevel"]);
  });
  test("a second internet: a tip, or a plan tip when the plan has one internet", () => {
    expect(ids({ usableInternets: 2 })).toEqual(["multi"]);
    expect(ids({ usableInternets: 2, maxInternets: 1 })).toEqual(["multiPlan"]);
    expect(ids({ usableInternets: 2, usedInternets: 2 })).toEqual([]);
  });
  test("loss puts another internet first, jitter real-time optimization", () => {
    expect(ids({ usableInternets: 2, gaming: false, loss: 2 })).toEqual(["multi", "gaming"]);
    expect(ids({ gaming: false, realtime: false, jitter: 12 })).toEqual(["realtime", "gaming"]);
  });
});
