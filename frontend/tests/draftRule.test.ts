import { expect, test } from "bun:test";
import { buildRuleSet, emptyBuilder, pathRegex, suffixOf, toggle, togglePort } from "../utils/draftRule";

test("path regexes: an exe exactly, a folder and below, any case", () => {
  expect(pathRegex(String.raw`C:\EA\EA Desktop.exe`)).toBe(String.raw`(?i)^C:\\EA\\EA Desktop\.exe$`);
  // A trailing backslash can't end a String.raw template (it escapes the backtick).
  expect(pathRegex("D:\\Games\\EA\\")).toBe(String.raw`(?i)^D:\\Games\\EA[\\/]`);
  expect(pathRegex(String.raw`D:\Games\EA`)).toBe(String.raw`(?i)^D:\\Games\\EA[\\/]`);
});

test("suffixes", () => {
  expect(suffixOf("api3.origin.ea.com")).toBe("ea.com");
  expect(suffixOf("ea.com")).toBe("ea.com");
  expect(suffixOf("x.y.co.uk")).toBe("y.co.uk");
  expect(suffixOf("Cdn.EA.com.")).toBe("ea.com");
});

test("rule set: hosts and ports of the paths, an exclude around them", () => {
  const paths = ["C:\\EA\\"];
  const b = { ...emptyBuilder(), include: ["ea.com"], ports: [{ network: "udp" as const, port: 3074 }], exclude: ["cdn.ea.com"] };
  const re = String.raw`(?i)^C:\\EA[\\/]`;
  expect(buildRuleSet(b, paths)).toEqual({
    version: 1,
    rules: [
      {
        type: "logical",
        mode: "and",
        rules: [
          {
            type: "logical",
            mode: "or",
            rules: [
              { domain_suffix: ["ea.com"], process_path_regex: [re] },
              { network: ["udp"], port: [3074], process_path_regex: [re] },
            ],
          },
          { domain_suffix: ["cdn.ea.com"], invert: true },
        ],
      },
    ],
  });
});

test("nothing picked: everything the paths send; no paths: no rules", () => {
  const paths = [String.raw`C:\a.exe`];
  expect(buildRuleSet(emptyBuilder(), paths)).toEqual({
    version: 1,
    rules: [{ process_path_regex: [String.raw`(?i)^C:\\a\.exe$`] }],
  });
  expect(buildRuleSet(emptyBuilder(), [])).toEqual({ version: 1, rules: [] });
});

test("a bare file name is a process_name, never an anchored path regex", () => {
  expect(buildRuleSet(emptyBuilder(), ["curl.exe"])).toEqual({ version: 1, rules: [{ process_name: ["curl.exe"] }] });
  const b = { ...emptyBuilder(), include: ["ea.com"] };
  expect(buildRuleSet(b, ["EADesktop.exe", "C:\\EA\\"])).toEqual({
    version: 1,
    rules: [{ domain_suffix: ["ea.com"], process_name: ["EADesktop.exe"], process_path_regex: [String.raw`(?i)^C:\\EA[\\/]`] }],
  });
});

test("toggles", () => {
  expect(toggle(["a"], "b")).toEqual(["a", "b"]);
  expect(toggle(["a", "b"], "a")).toEqual(["b"]);
  expect(togglePort([{ network: "udp", port: 1 }], { network: "udp", port: 1 })).toEqual([]);
  expect(togglePort([], { network: "tcp", port: 2 })).toEqual([{ network: "tcp", port: 2 }]);
});
