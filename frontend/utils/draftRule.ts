/** The Profile Drafter's rule builder: what was picked from the seen
 * connections, turned into a rule set (version 1, as the core accepts). */
export interface PortRef {
  network: "tcp" | "udp";
  port: number;
}

/** Nothing picked means everything the paths send. */
export interface RuleBuilder {
  /** Domain suffixes caught. */
  include: string[];
  /** Domain suffixes or hosts kept out (an invert part). */
  exclude: string[];
  ports: PortRef[];
}

export const emptyBuilder = (): RuleBuilder => ({ include: [], exclude: [], ports: [] });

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

/** The part of a host a rule usually catches: "api3.origin.ea.com" → "ea.com". */
export function suffixOf(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const last = labels[labels.length - 1];
  const second = labels[labels.length - 2];
  const take = last.length === 2 && SECOND_LEVEL.has(second) ? 3 : 2;
  return labels.slice(-take).join(".");
}

export function buildRuleSet(b: RuleBuilder, paths: string[]): { version: 1; rules: object[] } {
  const who = processMatch(paths);
  if (!Object.keys(who).length) return { version: 1, rules: [] };
  const includes: object[] = [];
  if (b.include.length) includes.push({ domain_suffix: [...b.include], ...who });
  for (const network of ["udp", "tcp"] as const) {
    const ports = b.ports
      .filter((ref) => ref.network === network)
      .map((ref) => ref.port)
      .sort((x, y) => x - y);
    if (ports.length) includes.push({ network: [network], port: ports, ...who });
  }
  // Nothing picked: everything the paths send.
  if (!includes.length) includes.push({ ...who });
  const anyOf = includes.length === 1 ? includes[0] : { type: "logical", mode: "or", rules: includes };
  if (!b.exclude.length) return { version: 1, rules: [anyOf] };
  return {
    version: 1,
    rules: [{ type: "logical", mode: "and", rules: [anyOf, { domain_suffix: [...b.exclude], invert: true }] }],
  };
}

export function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function togglePort(list: PortRef[], ref: PortRef): PortRef[] {
  const has = list.some((item) => item.network === ref.network && item.port === ref.port);
  return has ? list.filter((item) => !(item.network === ref.network && item.port === ref.port)) : [...list, ref];
}
