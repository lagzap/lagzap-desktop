import { describe, expect, test } from "bun:test";
import { stableOrder } from "../utils/stableOrder";

const id = (s: string) => s;

describe("stableOrder", () => {
  test("keeps the first order while the set is the same", () => {
    const first = stableOrder(["a", "b", "c"], id, []);
    expect(first.items).toEqual(["a", "b", "c"]);
    const next = stableOrder(["c", "a", "b"], id, first.order);
    expect(next.items).toEqual(["a", "b", "c"]);
  });

  test("keeps the rest in place when one goes and one comes", () => {
    const next = stableOrder(["d", "c", "a"], id, ["a", "b", "c"]);
    expect(next.items).toEqual(["a", "c", "d"]);
    expect(next.order).toEqual(["a", "c", "d"]);
  });

  test("uses the given order the first time", () => {
    expect(stableOrder(["b", "a"], id, []).items).toEqual(["b", "a"]);
  });
});
