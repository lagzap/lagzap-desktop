import { expect, test } from "bun:test";
import { similarConnections } from "../utils/similarConnections";

const c = (id: string, profile_id: string | null, title_id: string | null, start: number) => ({ id, profile_id, title_id, start });

test("same profile first; the connection itself is left out; newest first", () => {
  const target = c("a", "p1", "t1", 10);
  const list = [target, c("b", "p1", "t1", 5), c("c", "p1", "t1", 20), c("d", "p2", "t1", 30), c("e", null, null, 40)];
  expect(similarConnections(target, list).map((x) => x.id)).toEqual(["c", "b"]);
});

test("no profile: same title", () => {
  const target = c("a", null, "t1", 10);
  const list = [target, c("b", "p9", "t1", 5), c("c", null, "t2", 20)];
  expect(similarConnections(target, list).map((x) => x.id)).toEqual(["b"]);
});

test("neither profile nor title: none", () => {
  const target = c("a", null, null, 10);
  expect(similarConnections(target, [target, c("b", null, null, 5)])).toEqual([]);
});

test("limit", () => {
  const target = c("a", "p1", null, 0);
  const list = [target, ...Array.from({ length: 30 }, (_, i) => c(`x${i}`, "p1", null, i))];
  expect(similarConnections(target, list, 5)).toHaveLength(5);
});
