import { describe, expect, test } from "bun:test";
import { roomFor, routeStepMax, splitRouteCap } from "../composables/routeCountUtils";

describe("splitRouteCap", () => {
  test("matches the core's split", () => {
    const cases: [number, number, number, number, number][] = [
      [4, 4, 0, 4, 4],
      [2, 2, 4, 2, 2],
      [4, 4, 4, 2, 2],
      [3, 3, 3, 1, 2],
      [5, 1, 4, 3, 1],
      [1, 5, 4, 1, 3],
      [2, 0, 1, 1, 0],
      [2, 2, 1, 0, 1],
      [0, 6, 4, 0, 4],
      [2, 2, 2, 1, 1],
    ];
    for (const [tcp, udp, cap, wantTcp, wantUdp] of cases) {
      expect(splitRouteCap(tcp, udp, cap)).toEqual({ tcp: wantTcp, udp: wantUdp });
    }
  });

  test("a side can take the whole limit from the other", () => {
    expect(routeStepMax(2)).toBe(2);
    expect(routeStepMax(0)).toBe(4);
    expect(roomFor(2, 1, 2)).toBe(0);
    expect(roomFor(1, 1, 2)).toBeNull();
    expect(roomFor(3, 2, 4)).toBe(1);
    expect(roomFor(3, 9, 0)).toBeNull();
  });
});
