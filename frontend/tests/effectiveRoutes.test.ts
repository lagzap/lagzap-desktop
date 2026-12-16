import { describe, expect, test } from "bun:test";
import { effectiveRouteConnections } from "../composables/routeCountUtils";

const on = { on: true, count: 3 };

describe("effectiveRouteConnections", () => {
  test("a profile with no routes follows the global Smart routes", () => {
    expect(effectiveRouteConnections({}, on)).toBe(3);
  });
  test("its own Smart count wins", () => {
    expect(effectiveRouteConnections({ route_connections: 5 }, on)).toBe(5);
  });
  test("Manual overrides the global Smart routes", () => {
    expect(effectiveRouteConnections({ tcp_connections: 1 }, on)).toBeNull();
    expect(effectiveRouteConnections({ udp_connections: 0 }, on)).toBeNull();
  });
  test("switch off follows nothing", () => {
    expect(effectiveRouteConnections({}, { on: false, count: 3 })).toBeNull();
  });
});
