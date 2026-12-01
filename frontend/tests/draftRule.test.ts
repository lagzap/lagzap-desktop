import { describe, expect, test as it } from "bun:test";
import { addToRuleText, newRuleText, pathRegex, ruleApps, suffixOf } from "../utils/draftRule";

it("path regexes: an exe exactly, a folder and below, any case", () => {
  expect(pathRegex(String.raw`C:\Vendor\App Desktop.exe`)).toBe(String.raw`(?i)^C:\\Vendor\\App Desktop\.exe$`);
  // A trailing backslash can't end a String.raw template (it escapes the backtick).
  expect(pathRegex("D:\\Games\\Vendor\\")).toBe(String.raw`(?i)^D:\\Games\\Vendor[\\/]`);
  expect(pathRegex(String.raw`D:\Games\Vendor`)).toBe(String.raw`(?i)^D:\\Games\\Vendor[\\/]`);
});

it("suffixes", () => {
  expect(suffixOf("api3.origin.example.com")).toBe("example.com");
  expect(suffixOf("example.com")).toBe("example.com");
  expect(suffixOf("x.y.co.uk")).toBe("y.co.uk");
  expect(suffixOf("Cdn.Example.com.")).toBe("example.com");
});

describe("new draft rules", () => {
  it("starts empty", () => {
    expect(JSON.parse(newRuleText())).toEqual({ version: 2, entries: [] });
  });

  it("starts from an app: all of its traffic", () => {
    expect(JSON.parse(newRuleText(["a.exe"]))).toEqual({
      version: 2,
      entries: [{ apps: { windows: { process_name: ["a.exe"] } }, apps_traffic: "all" }],
    });
  });

  it("starts from a folder: a path regex, never a name", () => {
    expect(JSON.parse(newRuleText([String.raw`C:\Vendor`]))).toEqual({
      version: 2,
      entries: [{ apps: { windows: { process_path_regex: [String.raw`(?i)^C:\\Vendor[\\/]`] } }, apps_traffic: "all" }],
    });
  });
});

describe("ruleApps", () => {
  it("lists the apps of every entry", () => {
    const text = JSON.stringify({
      version: 2,
      entries: [
        { apps: { windows: { process_name: ["a.exe"], process_path_regex: ["x"] } } },
        { domains: { domain: ["example.com"] } },
        { apps: { android: { package_name: ["com.example.app"] } } },
      ],
    });
    expect(ruleApps(text)).toEqual(["a.exe", "x", "com.example.app"]);
  });

  it("is empty for a rule that does not parse", () => {
    expect(ruleApps("{")).toEqual([]);
  });
});

describe("addToRuleText", () => {
  it("adds apps and domains to the first entry", () => {
    let text = newRuleText();
    text = addToRuleText(text, "process_name", "a.exe");
    text = addToRuleText(text, "domain_suffix", "example.com");
    text = addToRuleText(text, "process_name", "a.exe");
    expect(JSON.parse(text)).toEqual({
      version: 2,
      entries: [
        {
          apps_traffic: "all",
          apps: { windows: { process_name: ["a.exe"] } },
          domains: { domain_suffix: ["example.com"] },
        },
      ],
    });
  });

  it("starts an entry from a domain without taking any app's traffic", () => {
    const text = addToRuleText(newRuleText(), "domain_suffix", "example.com");
    expect(JSON.parse(text)).toEqual({ version: 2, entries: [{ domains: { domain_suffix: ["example.com"] } }] });
  });

  it("adds to the first entry and leaves the rest alone", () => {
    const start = JSON.stringify({
      version: 2,
      shared: { list: { domain: ["x.com"] } },
      entries: [{ domains: "list", match_from: "listed_apps" }, { apps: { windows: { process_name: ["z.exe"] } } }],
    });
    const out = JSON.parse(addToRuleText(start, "process_path_regex", "re"));
    expect(out.entries[0]).toEqual({ domains: "list", match_from: "listed_apps", apps: { windows: { process_path_regex: ["re"] } } });
    expect(out.entries[1]).toEqual({ apps: { windows: { process_name: ["z.exe"] } } });
    expect(out.shared).toEqual({ list: { domain: ["x.com"] } });
  });

  it("adds a domain to an entry naming a shared list: its own copy, the list untouched", () => {
    const start = JSON.stringify({
      version: 2,
      shared: { list: { domain: ["x.com"] } },
      entries: [{ domains: "list" }, { domains: "list", apps: { windows: { process_name: ["z.exe"] } } }],
    });
    const out = JSON.parse(addToRuleText(start, "domain_suffix", "y.com"));
    expect(out.entries[0].domains).toEqual({ domain: ["x.com"], domain_suffix: ["y.com"] });
    expect(out.entries[1].domains).toBe("list");
    expect(out.shared.list).toEqual({ domain: ["x.com"] });
  });

  it("refuses JSON that does not parse, or another rule format", () => {
    expect(() => addToRuleText("{", "process_name", "a.exe")).toThrow();
    expect(() => addToRuleText(JSON.stringify({ version: 1, rules: [] }), "process_name", "a.exe")).toThrow();
  });
});
