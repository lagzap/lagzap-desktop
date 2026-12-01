/** The Profile Drafter's rule helpers: programs and domains picked from the
 * seen connections, written into the draft's rule. */

/** Only a file name ("curl.exe"), no folder: matched as process_name. */
export function isFileName(path: string): boolean {
  return !/[\\/]/.test(path.trim());
}

/** A path as a process_path_regex: an exe exactly, a folder and everything
 * under it; any case (Windows paths). A bare file name is a process_name
 * instead (see processMatch). */
export function pathRegex(path: string): string {
  const trimmed = path.trim();
  if (/\.exe$/i.test(trimmed)) return `(?i)^${escapeRe(trimmed)}$`;
  return `(?i)^${escapeRe(trimmed.replace(/[\\/]+$/, ""))}[\\\\/]`;
}

/** Which programs: bare names as process_name, paths as process_path_regex. */
export function processMatch(paths: string[]): Record<string, string[]> {
  const used = paths.map((path) => path.trim()).filter(Boolean);
  const names = used.filter(isFileName);
  const regexes = used.filter((path) => !isFileName(path)).map(pathRegex);
  const match: Record<string, string[]> = {};
  if (names.length) match.process_name = names;
  if (regexes.length) match.process_path_regex = regexes;
  return match;
}

function escapeRe(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}

const SECOND_LEVEL = new Set(["co", "com", "net", "org", "gov", "ac", "edu"]);

/** The part of a host a rule usually catches: "api.cdn.example.com" → "example.com". */
export function suffixOf(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const last = labels[labels.length - 1];
  const second = labels[labels.length - 2];
  const take = last.length === 2 && SECOND_LEVEL.has(second) ? 3 : 2;
  return labels.slice(-take).join(".");
}

/** A new draft's rule: empty, or taking everything the paths send. */
export function newRuleText(paths: string[] = []): string {
  const who = processMatch(paths);
  const entries = Object.keys(who).length ? [{ apps: { windows: who }, apps_traffic: "all" }] : [];
  return JSON.stringify({ version: 2, entries }, null, 2);
}

const APP_FIELDS = ["process_name", "process_path", "process_path_regex"] as const;

/** The programs a rule names, for a draft's line. */
export function ruleApps(text: string): string[] {
  let set: any;
  try {
    set = JSON.parse(text);
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of Array.isArray(set?.entries) ? set.entries : []) {
    const windows = entry?.apps?.windows;
    if (windows && typeof windows === "object") {
      for (const key of APP_FIELDS) if (Array.isArray(windows[key])) found.push(...windows[key]);
    }
    if (Array.isArray(entry?.apps?.android?.package_name)) found.push(...entry.apps.android.package_name);
  }
  return found;
}

export type AddField = "process_name" | "process_path_regex" | "domain_suffix";

/** Adds a value to a rule: to its first entry's apps or domains, or a new
 * entry (an app alone takes all of its traffic). Throws when the rule's JSON
 * does not parse or is in another format. */
export function addToRuleText(text: string, field: AddField, value: string): string {
  const set = JSON.parse(text);
  if (set?.version !== 2) throw new Error("not this rule format");
  if (!Array.isArray(set.entries)) set.entries = [];
  let entry = set.entries.find((item: any) => item && typeof item === "object");
  if (!entry) {
    entry = field === "domain_suffix" ? {} : { apps_traffic: "all" };
    set.entries.push(entry);
  }
  // A block naming a shared list becomes the entry's own copy of it, so the
  // list other entries share stays as it is.
  const own = (key: string) => {
    const current = entry[key];
    if (typeof current === "string") {
      const shared = set.shared?.[current];
      entry[key] = shared && typeof shared === "object" ? JSON.parse(JSON.stringify(shared)) : {};
    } else if (!current || typeof current !== "object") {
      entry[key] = {};
    }
    return entry[key];
  };
  let target: any;
  if (field === "domain_suffix") {
    target = own("domains");
  } else {
    own("apps");
    if (!entry.apps.windows || typeof entry.apps.windows !== "object") entry.apps.windows = {};
    target = entry.apps.windows;
  }
  const list: string[] = Array.isArray(target[field]) ? target[field] : [];
  if (!list.includes(value)) target[field] = [...list, value];
  return JSON.stringify(set, null, 2);
}
