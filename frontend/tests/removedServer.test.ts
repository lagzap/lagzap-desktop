import { describe, expect, test } from "bun:test";
import { removedPicks } from "../utils/removedServer";

const node = (id: string, city: string, country = "de") => ({ id, name: id, country, city: { en: city } }) as any;
const nodes = { a: node("a", "Berlin"), b: node("b", "Paris", "fr") };

describe("removedPicks", () => {
  test("a server, city or country still listed is fine", () => {
    expect(removedPicks({ mode: 4, node_id: "a" }, nodes)).toEqual([]);
    expect(removedPicks({ mode: 3, cities: ["paris"] }, nodes)).toEqual([]);
    expect(removedPicks({ mode: 2, countries: ["fr"] }, nodes)).toEqual([]);
  });
  test("one that is gone is reported", () => {
    expect(removedPicks({ mode: 4, node_id: "x" }, nodes)).toEqual(["x"]);
    expect(removedPicks({ mode: 3, cities: ["paris", "rome"] }, nodes)).toEqual(["rome"]);
    expect(removedPicks({ mode: 2, countries: ["it"] }, nodes)).toEqual(["it"]);
  });
  test("Automatic, and a list not loaded yet, report nothing", () => {
    expect(removedPicks({ mode: 0, cities: ["rome"] }, nodes)).toEqual([]);
    expect(removedPicks({ mode: 4, node_id: "x" }, {})).toEqual([]);
  });
});
