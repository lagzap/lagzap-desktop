// The Discord free trial's rules, kept apart from Vue so they can be tested
// alone (tests/accessOffer.test.ts). The server decides everything; these only
// say what to show.

/** How often /data is fetched while the Discord login is open in the browser. */
export const DISCORD_WAIT_POLL_MS = 3_000;

/** LagZap's Discord server, for "Rejoin our Discord" (an invite that never
 * expires; the same one as discord_presence.go). */
export const DISCORD_INVITE_URL = "https://discord.gg/spshhDFcbw";

/** Reasons with their own text (accessOffer.blocked.*); any other is "other". */
export const OFFER_REASONS = [
  "no_campaign",
  "discord_unavailable",
  "has_plan",
  "account_used",
  "device_used",
  "discord_used",
  "discord_too_new",
  "unknown_device",
  "revoked",
  "unreachable",
] as const;

/** The i18n key under $vuetify.accessOffer.blocked for a refusal code. */
export function reasonKey(code: string | null | undefined): string {
  if (!code) return "";
  return (OFFER_REASONS as readonly string[]).includes(code) ? code : "other";
}

interface OfferLike {
  can_start?: boolean;
  claimed?: boolean;
}

/** "Get a free trial with Discord" is shown. */
export function canStartOffer(o: OfferLike | null | undefined): boolean {
  return !!o && !!o.can_start && !o.claimed;
}

/** While the Discord login is open: "waiting" keeps polling, "done" when the
 * offer was granted, "expired" once the login's time is up. */
export type DiscordWait = "waiting" | "done" | "expired";

export function discordWait(o: OfferLike | null | undefined, expiresAtMs: number, nowMs: number): DiscordWait {
  if (o?.claimed) return "done";
  if (!Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs) return "expired";
  return "waiting";
}

/** expires_at from the start reply in Unix ms; a missing or bad one gives the
 * login its 10 minutes from now. */
export function loginExpiry(expiresAt: string | null | undefined, nowMs: number): number {
  const ms = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(ms) ? ms : nowMs + 10 * 60_000;
}

/** The browser category: its slug, or its English name ("Browsers" on the chips). */
export const BROWSER_CATEGORY_SLUGS = ["browser", "browsers"];

interface TitleLike {
  name?: Record<string, string> | null;
  categories?: ({ slug?: string; name?: Record<string, string> | null } | null)[] | null;
}

/** The Discord title: one of its names is "discord" (as on the Home screen). */
export function isDiscordTitle(title: TitleLike): boolean {
  return Object.values(title.name ?? {}).some((name) => name.trim().toLowerCase() === "discord");
}

/** The program file names (lower case) a profile's rule sends: the apps.windows
 * process_name lists of its entries. Bad JSON gives none. */
export function ruleProgramNames(rule: string | null | undefined): string[] {
  if (!rule) return [];
  let parsed: any;
  try {
    parsed = JSON.parse(rule);
  } catch {
    return [];
  }
  const names = new Set<string>();
  for (const entry of Array.isArray(parsed?.entries) ? parsed.entries : []) {
    const list = entry?.apps?.windows?.process_name;
    if (!Array.isArray(list)) continue;
    for (const name of list) {
      if (typeof name === "string" && name.trim()) names.add(name.trim().toLowerCase());
    }
  }
  return [...names];
}

/** A title in the browser category. */
export function isBrowserTitle(title: TitleLike): boolean {
  return (title.categories ?? []).some((category) => {
    if (!category) return false;
    const english = (category.name?.en ?? "").trim().toLowerCase();
    return BROWSER_CATEGORY_SLUGS.includes(category.slug ?? "") || english === "browsers";
  });
}
