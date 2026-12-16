<script setup lang="ts">
import { useLocale, useTheme } from "vuetify";
import Container from "~/components/layout/Container.vue";
import { chartLineColor, interfaceBaseColor } from "~/composables/useLatencyMetrics";
import { ProfileFlag } from "~/constants/profile";
import HelpTip from "~/components/settings/HelpTip.vue";
import SensitiveText from "~/components/common/SensitiveText.vue";
import AppSparkline, { type SparkSeries } from "~/components/network/bandwidth/AppSparkline.vue";
import AppLimitDialog from "~/components/network/bandwidth/AppLimitDialog.vue";
import AppRouteDialog from "~/components/network/bandwidth/AppRouteDialog.vue";
import AppTunnelDialog from "~/components/network/bandwidth/AppTunnelDialog.vue";
import AppRulesDialog from "~/components/network/bandwidth/AppRulesDialog.vue";
import CountryFlag from "vue-country-flag-next";
import { GetProfileWireGuard } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { WireGuardConfig } from "~/composables/useProfileWireGuard";
import type { AppTunnel } from "~/utils/indexedDB";
import { limitActiveNow, nowMs, routeFor, useBandwidthControl } from "~/composables/useBandwidthControl";
import { untilText } from "~/components/network/bandwidth/until";
import { formatSize, formatSpeed } from "~/utils/localeFormat";
import type { AppTraffic } from "~/bindings/github.com/lagzap/lagzap/adapter";
import type { AppLimit, AppRoute } from "~/utils/indexedDB";

/** Every app's download right now, routed by LagZap or not, and the speed
 * caps the user sets per app, per folder or for the whole PC. Go counts and
 * caps on the NDIS layer; the caps are kept on this PC only. */
const { t, isRtl } = useLocale();
const bc = (key: string, ...params: unknown[]) => t(`$vuetify.bandwidthControl.${key}`, ...params);
const {
  apps,
  gaming,
  running,
  limits,
  routes,
  historyTick,
  historyOf,
  internets,
  linkHistoryOf,
  internetsOf,
  infoOf,
  saveLimit,
  deleteLimit,
  saveRoute,
  deleteRoute,
  tunnels,
  saveTunnel,
  deleteTunnel,
} = useBandwidthControl();
// The page shows at once; its content a frame later (placeholders meanwhile).
const contentReady = useDeferredRender();

const displayName = (path: string, fallback: string) =>
  infoOf(path).name || fallback || bc("unknown");

const limitById = computed(() => new Map(limits.value.map((limit) => [limit.id, limit])));
const pcLimit = computed(() => limits.value.find((limit) => limit.kind === "pc") ?? null);
// The whole-PC cap first, then the routed-profile caps, then apps.
const kindOrder: Record<string, number> = { pc: 0, adapter: 1, high_traffic: 2, profile: 3 };
const sortedLimits = computed(() =>
  [...limits.value].sort((a, b) => (kindOrder[a.kind] ?? 3) - (kindOrder[b.kind] ?? 3)),
);

function capLabel(limit: AppLimit, active: boolean) {
  if (!limit.enabled) return bc("capOff");
  if (limit.kind === "profile" && limit.download <= 0) return bc("neverCapped");
  const speed = formatSpeed(limit.download);
  let label = active || !limit.only_while_gaming ? bc("capped", speed) : bc("capWaiting", speed);
  if (limit.until_restart) label += `   ${bc("untilRestartShort")}`;
  else if (limit.expires_at) label += `   ${bc("endsIn", untilText(limit.expires_at, t, nowMs.value))}`;
  return label;
}

const limitActive = (limit: AppLimit) => limitActiveNow(limit);

const store = useStore();
/** A routed profile as "Title and Profile". */
/** A routed profile's cap shows its title's icon, as its apps do. */
function profileIcon(id: string) {
  const profile = store.profiles.find((item) => item.id === id);
  return store.titles.find((item) => item.id === profile?.title_id)?.icon_url ?? "";
}

function profileName(id: string) {
  const profile = store.profiles.find((item) => item.id === id);
  if (!profile) return bc("unknown");
  const title = store.titles.find((item) => item.id === profile.title_id);
  const name = store.localized(profile.name);
  const titleName = title ? store.titleName(title.name) : "";
  // A title's only profile is named like it: say it once.
  return titleName && titleName.toLowerCase() !== name.toLowerCase() ? `${titleName}   ${name}` : name;
}

const limitIcon = (limit: AppLimit) =>
  ({
    pc: "mdi-monitor",
    folder: "mdi-folder-outline",
    high_traffic: "mdi-download-network-outline",
    profile: "mdi-download-network-outline",
    adapter: "mdi-lan",
  })[limit.kind];

const limitSubtitle = (limit: AppLimit) =>
  ({ pc: bc("allApps"), high_traffic: bc("highTrafficHint"), adapter: bc("oneInternet") })[limit.kind] ??
  bc("routedProfile");

const limitName = (limit: AppLimit) => {
  if (limit.kind === "pc") return bc("wholePc");
  if (limit.kind === "high_traffic") return bc("highTraffic");
  if (limit.kind === "profile") return profileName(limit.path);
  if (limit.kind === "adapter") return limit.path;
  const base = limit.path.split(/[\\/]/).filter(Boolean).pop() ?? limit.path;
  return limit.kind === "folder" ? base : displayName(limit.path, base);
};

type SortKey = "today" | "speed" | "name";
const sortKey = ref<SortKey>("today");
const sortOptions = computed(() => [
  { value: "today" as SortKey, title: bc("sortToday"), icon: "mdi-sigma" },
  { value: "speed" as SortKey, title: bc("sortSpeed"), icon: "mdi-speedometer" },
  { value: "name" as SortKey, title: bc("sortName"), icon: "mdi-sort-alphabetical-ascending" },
]);
const sortTitle = computed(() => sortOptions.value.find((option) => option.value === sortKey.value)?.title);

const sortedApps = computed(() => {
  const list = [...apps.value];
  const byName = (a: AppTraffic, b: AppTraffic) =>
    displayName(a.path, a.name).localeCompare(displayName(b.path, b.name));
  switch (sortKey.value) {
    case "name":
      return list.sort(byName);
    case "speed":
      return list.sort((a, b) => b.download_speed - a.download_speed || b.download - a.download || byName(a, b));
    default:
      return list.sort((a, b) => b.today - a.today || b.download - a.download || byName(a, b));
  }
});

// Search in the app list: its name, exe or path.
const searchOpen = ref(false);
const search = ref<string | null>("");
const shownApps = computed(() => {
  const query = (search.value ?? "").trim().toLowerCase();
  if (!query) return sortedApps.value;
  return sortedApps.value.filter((app) =>
    [displayName(app.path, app.name), app.name, app.path].some((text) => text?.toLowerCase().includes(query)),
  );
});
function closeSearch() {
  search.value = "";
  searchOpen.value = false;
}
/** The magnifier is the search box, closed: its pill shows, then widens
 * into the field. */
const searchField = ref<{ focus: () => void } | null>(null);
function openSearch() {
  if (searchOpen.value || !apps.value.length) return;
  searchOpen.value = true;
  nextTick(() => searchField.value?.focus());
}

// One dialog for adding a cap (from a row or the header) or editing one.
const dialog = ref(false);
type FixedKind = "pc" | "adapter" | "high_traffic" | "profile";
const dialogTarget = ref<{ path: string; name: string; limit: AppLimit | null; speed?: number; fixed?: FixedKind }>({
  path: "",
  name: "",
  limit: null,
});

function openForApp(app: AppTraffic) {
  dialogTarget.value = {
    path: app.path,
    name: displayName(app.path, app.name),
    limit: app.rule_id ? limitById.value.get(app.rule_id) ?? null : null,
    speed: app.download_speed,
  };
  dialog.value = true;
}

function openForLimit(limit: AppLimit) {
  const fixed = ["pc", "adapter", "high_traffic", "profile"].includes(limit.kind) ? (limit.kind as FixedKind) : undefined;
  dialogTarget.value = { path: limit.path, name: limitName(limit), limit, fixed };
  dialog.value = true;
}

function openForCustom() {
  dialogTarget.value = { path: "", name: "", limit: null };
  dialog.value = true;
}

/** An internet's own speed cap (set here or on Multi Internet). */
const adapterCapOf = (name: string) => {
  const key = name.toLowerCase();
  return limits.value.find((limit) => limit.kind === "adapter" && limit.path.toLowerCase() === key) ?? null;
};

function openForInternet(name: string) {
  dialogTarget.value = { path: name, name, limit: adapterCapOf(name), fixed: "adapter" };
  dialog.value = true;
}

function openForPC() {
  dialogTarget.value = { path: "", name: bc("wholePc"), limit: pcLimit.value, fixed: "pc" };
  dialog.value = true;
}

function toggle(limit: AppLimit, enabled: boolean | null) {
  saveLimit({ ...limit, enabled: Boolean(enabled) });
}

// Apps sent through another internet (new connections; open ones stay).
const routeDialog = ref(false);
const routeTarget = ref<{ path: string; name: string; route: AppRoute | null }>({ path: "", name: "", route: null });

/** An app's own rule or its folder's, while on. */
const activeRoute = (path: string) => {
  const route = routeFor(path);
  return route?.enabled ? route : null;
};

const routeName = (route: AppRoute) => {
  const base = route.path.split(/[\\/]/).filter(Boolean).pop() ?? route.path;
  return route.kind === "folder" ? base : displayName(route.path, base);
};

// Apps, folders or the whole PC sent through a Dedicated IP (WireGuard).
const tunnelDialog = ref(false);
const tunnelTarget = ref<{ path: string; name: string; tunnel: AppTunnel | null; wholePc: boolean }>({
  path: "",
  name: "",
  tunnel: null,
  wholePc: false,
});
/** The saved Dedicated IP configs (one list on this PC). */
const wireGuardConfigs = ref<WireGuardConfig[]>([]);
async function loadWireGuardConfigs() {
  try {
    const summary = (await GetProfileWireGuard("")) as { configs?: WireGuardConfig[] };
    wireGuardConfigs.value = summary.configs ?? [];
  } catch {
    wireGuardConfigs.value = [];
  }
}
onMounted(loadWireGuardConfigs);
watch(tunnelDialog, (shown) => !shown && void loadWireGuardConfigs());
const configOf = (id: string) => wireGuardConfigs.value.find((config) => config.id === id) ?? null;

const tunnelName = (tunnel: AppTunnel) => {
  if (tunnel.kind === "pc") return bc("wholePc");
  const base = tunnel.path.split(/[\\/]/).filter(Boolean).pop() ?? tunnel.path;
  return tunnel.kind === "folder" ? base : displayName(tunnel.path, base);
};

function openTunnel(tunnel: AppTunnel | null, wholePc = false) {
  tunnelTarget.value = { path: tunnel?.path ?? "", name: tunnel ? tunnelName(tunnel) : "", tunnel, wholePc };
  tunnelDialog.value = true;
}

function openTunnelForApp(app: AppTraffic) {
  tunnelTarget.value = { path: app.path, name: displayName(app.path, app.name), tunnel: null, wholePc: false };
  tunnelDialog.value = true;
}

// One popup for an app, with a tab each for a speed cap, another internet and a
// Dedicated IP. Clicking or right-clicking a row opens it.
const rulesDialog = ref(false);
const rulesTab = ref<"cap" | "internet" | "dedicated">("cap");
const rulesName = ref("");
const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function openRules(
  path: string,
  name: string,
  tab: "cap" | "internet" | "dedicated",
  rules: { limit?: AppLimit | null; route?: AppRoute | null; tunnel?: AppTunnel | null; speed?: number } = {},
) {
  dialogTarget.value = { path, name, limit: rules.limit ?? null, speed: rules.speed };
  routeTarget.value = { path, name, route: rules.route ?? null };
  tunnelTarget.value = { path, name, tunnel: rules.tunnel ?? null, wholePc: false };
  rulesName.value = name;
  rulesTab.value = tab;
  rulesDialog.value = true;
}

/** The rules an app (or folder) path already has, one per tab. */
const rulesAt = (path: string) => ({
  limit: limits.value.find((limit) => (limit.kind === "exe" || limit.kind === "folder") && samePath(limit.path, path)) ?? null,
  route: routes.value.find((route) => samePath(route.path, path)) ?? null,
  tunnel: tunnels.value.find((tunnel) => tunnel.kind !== "pc" && samePath(tunnel.path, path)) ?? null,
});

// A routed app can be capped too (its routed traffic is slowed by pausing,
// the rest by dropping); LagZap still picks its internet and Dedicated IP.
function openApp(app: AppTraffic, tab: "cap" | "internet" | "dedicated" = "cap") {
  if (app.path.startsWith(":")) return;
  const own = routeFor(app.path);
  openRules(app.path, displayName(app.path, app.name), tab, {
    limit: app.rule_id ? limitById.value.get(app.rule_id) ?? null : null,
    route: own?.kind === "exe" ? own : null,
    tunnel: rulesAt(app.path).tunnel,
    speed: app.download_speed,
  });
}

function openLimitRow(limit: AppLimit) {
  if (["pc", "adapter", "high_traffic", "profile"].includes(limit.kind)) return openForLimit(limit);
  openRules(limit.path, limitName(limit), "cap", { ...rulesAt(limit.path), limit });
}

function openRouteRow(route: AppRoute) {
  openRules(route.path, routeName(route), "internet", { ...rulesAt(route.path), route });
}

function openTunnelRow(tunnel: AppTunnel) {
  if (tunnel.kind === "pc") return openTunnel(tunnel);
  openRules(tunnel.path, tunnelName(tunnel), "dedicated", { ...rulesAt(tunnel.path), tunnel });
}

function openRouteForApp(app: AppTraffic) {
  // A folder's rule is edited from its own row; an app row makes its own.
  const own = routeFor(app.path);
  routeTarget.value = {
    path: app.path,
    name: displayName(app.path, app.name),
    route: own?.kind === "exe" ? own : null,
  };
  routeDialog.value = true;
}

function openRoute(route: AppRoute | null) {
  routeTarget.value = { path: route?.path ?? "", name: route ? routeName(route) : "", route };
  routeDialog.value = true;
}

function toggleRoute(route: AppRoute, enabled: boolean | null) {
  saveRoute({ ...route, enabled: Boolean(enabled) });
}

/** The internets Multi Internet knows, by the name Windows gives them. */
const internetNames = computed(() => [...new Set(store.interfaces.map((iface) => iface.Name).filter(Boolean))]);

// Shortcuts from other pages: ?open=cap caps the whole PC, ?open=internet
// sends an app through another internet.
const pageRoute = useRoute();
const router = useRouter();
watch(
  () => pageRoute.query.open,
  (open) => {
    if (open === "cap") {
      openForPC();
    } else if (open === "internet") {
      openRoute(null);
    } else {
      return;
    }
    router.replace({ query: { ...pageRoute.query, open: undefined } });
  },
  { immediate: true },
);

// Each internet keeps the color it has on every other chart in the app.
const theme = useTheme();
const internetOrder = computed(() => [...new Set(store.interfaces.map((iface) => iface.Name).filter(Boolean))]);
const internetColor = (name: string) =>
  interfaceBaseColor(name, Math.max(0, internetOrder.value.indexOf(name)), theme.current.value.dark);

/** Per app: one line per internet its download arrived on (so an app moved
 * to another internet shows it), else its total. */
const sparks = computed(() => {
  void historyTick.value;
  return new Map(
    apps.value.map((app) => {
      const internets = app.routed ? [] : internetsOf(app.path);
      const series: SparkSeries[] = internets.length
        ? internets.map((item) => ({ points: item.points, color: internetColor(item.name) }))
        : [{ points: historyOf(app.path), color: app.limited ? "rgb(var(--v-theme-warning))" : undefined }];
      return [app.path, { series, internets: internets.map((item) => item.name) }];
    }),
  );
});

/** The internets the app lines are drawn in, once for the whole list: each
 * line's color says which internet it is. */
const sparkLegend = computed(() => {
  const used = new Set([...sparks.value.values()].flatMap((spark) => spark.internets));
  return internetOrder.value
    .filter((name) => used.has(name))
    .map((name) => ({ name, color: internetColor(name) }));
});

/** The internets Multi Internet knows, one card each: download now, its
 * last minute, today and this month (LagZap's relays included). */
const internetCards = computed(() => {
  void historyTick.value;
  const byName = new Map(internets.value.map((item) => [item.name, item]));
  const names = internetOrder.value.length ? internetOrder.value : [...byName.keys()];
  return names.map((name) => {
    const item = byName.get(name);
    return {
      name,
      color: internetColor(name),
      speed: item?.download_speed ?? 0,
      today: item?.today ?? 0,
      month: item?.month ?? 0,
      points: linkHistoryOf(name),
      isDefault: store.defaultInterface === name,
    };
  });
});

// Hovering the total's or any internet's chart points them all at that
// second (they end together) and their speeds show it, with no tooltip.
const hoverAgo = ref<number | null>(null);
/** A chart's value hoverAgo points before its newest, else now's. */
const atHover = (points: number[], now: number) =>
  hoverAgo.value == null ? now : Math.max(0, points[points.length - 1 - hoverAgo.value] ?? 0);
const hoverTime = computed(() =>
  hoverAgo.value == null ? "" : formatTimeOfDay(new Date(Date.now() - hoverAgo.value * 1000)),
);

/** One ceiling for every internet card's chart, so they compare at a glance. */
const internetMax = computed(() => Math.max(0, ...internetCards.value.flatMap((card) => card.points)));

const internetIcon = (name: string) => {
  if (/wi-?fi|wlan|wireless/i.test(name)) return "mdi-wifi";
  if (/cell|mobile|wwan|lte|5g/i.test(name)) return "mdi-signal-cellular-3";
  return "mdi-ethernet";
};

/** The whole PC: every internet added up. */
const total = computed(() => {
  const cards = internetCards.value;
  const points = new Array(Math.max(0, ...cards.map((card) => card.points.length))).fill(0);
  for (const card of cards) {
    const offset = points.length - card.points.length;
    card.points.forEach((value, i) => (points[offset + i] += value));
  }
  return {
    speed: cards.reduce((sum, card) => sum + card.speed, 0),
    today: cards.reduce((sum, card) => sum + card.today, 0),
    month: cards.reduce((sum, card) => sum + card.month, 0),
    series: [{ points, color: lineColor.value }] as SparkSeries[],
  };
});

/** The line and bar color: cyan, never the gold primary. */
const lineColor = computed(() => chartLineColor(theme.current.value.dark));

/** An app's fastest second in the last minute (its internets' lines added up). */
const lastMinutePeak = (path: string) => {
  const series = sparks.value.get(path)?.series ?? [];
  const length = Math.max(0, ...series.map((line) => line.points.length));
  let peak = 0;
  for (let i = 0; i < length; i++) {
    peak = Math.max(peak, series.reduce((sum, line) => sum + (line.points[i] ?? 0), 0));
  }
  return peak;
};

/** Each app's download bar: its speed against the fastest second any app had in
 * the last minute, so the bars share one steady scale and don't jump when the
 * leader changes. */
const barScale = computed(() =>
  Math.max(1, ...apps.value.map((app) => Math.max(app.download_speed, lastMinutePeak(app.path)))),
);
const speedShare = (app: AppTraffic) => Math.min(100, Math.round((app.download_speed / barScale.value) * 100));

/** "using Wi-Fi, Ethernet 4": the internets the app's download arrived on
 * in the last minute. */
const usingText = (app: AppTraffic) => {
  const names = sparks.value.get(app.path)?.internets ?? [];
  return names.length ? bc("using", names.join(isRtl.value ? "، " : ", ")) : "";
};

/** The profile routing an app now, from LagZap's live connections. */
const { connections } = useMonitoringStore();
const profileByApp = computed(() => {
  const map = new Map<string, string>();
  for (const connection of connections.value ?? []) {
    if (!connection.profile_id || !connection.process) continue;
    const key = connection.process.toLowerCase();
    if (!map.has(key)) map.set(key, connection.profile_id);
  }
  return map;
});
const routedProfile = (app: AppTraffic) => {
  const id = profileByApp.value.get(app.path.toLowerCase());
  return id ? store.profiles.find((profile) => profile.id === id) ?? null : null;
};

/** "Through LagZap": its profile's page, with the popup that controls this
 * app's traffic there: the download cap for a download profile, else the
 * route settings. */
const titleMenu = useTitleMenu();
function openRoutedProfile(app: AppTraffic) {
  const profile = routedProfile(app);
  if (!profile) return;
  const download =
    (profile.flags & ProfileFlag.HIGH_TRAFFIC) !== 0 &&
    (profile.flags & (ProfileFlag.MULTIPATH | ProfileFlag.GAME_PACKET | ProfileFlag.PREVENT_DISCONNECT)) === 0;
  titleMenu.requestProfile(profile.id, download ? "cap" : "settings");
  router.push({ name: "title-id", params: { id: profile.title_id } });
}
</script>


<template>
  <div>
    <Container>
      <template #header>
        <v-app-bar-title class="text-body-large">
          {{ t("$vuetify.navigation.bandwidthControl") }}
          <HelpTip
            class="ms-1"
            :text="bc('description')" />
        </v-app-bar-title>
        <template v-if="running">
          <v-tooltip
            :text="bc('gamingHint')"
            location="bottom"
            open-delay="300">
            <template #activator="{ props: tip }">
              <v-chip
                v-bind="tip"
                :color="gaming ? 'success' : undefined"
                :prepend-icon="gaming ? 'mdi-controller' : 'mdi-controller-off'"
                size="small"
                variant="tonal"
                class="me-3"
              >
                {{ gaming ? bc("gaming") : bc("notGaming") }}
              </v-chip>
            </template>
          </v-tooltip>
        </template>
      </template>

      <!-- Until the page's content renders (a frame after it shows): its
           placeholders. -->
      <div v-if="!contentReady" class="bandwidth">
        <v-skeleton-loader type="heading, text" class="bw-skeleton" />
        <v-skeleton-loader type="image" height="120" class="bw-skeleton" />
        <v-skeleton-loader v-for="n in 4" :key="n" type="list-item-avatar-two-line" class="bw-skeleton" />
      </div>
      <div v-else class="bandwidth">
        <v-alert
          v-if="!running"
          type="info"
          variant="tonal"
          density="compact"
          :text="bc('serviceOff')"
        />

        <template v-else>
          <!-- Sort, top right above every card, where the range chips sit on the other pages. -->
          <div class="bw-sortbar">
            <v-menu location="bottom end">
              <template #activator="{ props: menu }">
                <v-chip
                  v-bind="menu"
                  size="small"
                  variant="tonal"
                  :prepend-icon="sortOptions.find((option) => option.value === sortKey)?.icon"
                  append-icon="mdi-menu-down"
                  :aria-label="bc('sortBy')">
                  {{ bc("sortBy") }}: {{ sortTitle }}
                </v-chip>
              </template>
              <v-list density="compact">
                <v-list-item
                  v-for="option in sortOptions"
                  :key="option.value"
                  :title="option.title"
                  :prepend-icon="option.icon"
                  :active="sortKey === option.value"
                  @click="sortKey = option.value"
                />
              </v-list>
            </v-menu>
          </div>

          <!-- The whole PC: download now, its last minute, today and month. -->
          <div class="bw-hero">
            <div class="bw-hero__text">
              <div class="bw-hero__speed bw-num">
                <v-icon
                  icon="mdi-arrow-down"
                  size="22"
                  class="bw-down" />
                {{ formatSpeed(atHover(total.series[0].points, total.speed)) }}
              </div>
              <div class="text-body-small text-medium-emphasis bw-num">
                <template v-if="hoverTime">{{ hoverTime }}</template>
                <template v-else>
                  {{ bc("today") }} {{ formatSize(total.today) }}   {{ bc("thisMonth") }} {{ formatSize(total.month) }}
                </template>
              </div>
            </div>
            <v-btn
              prepend-icon="mdi-speedometer-slow"
              size="large"
              color="on-surface"
              variant="tonal"
              :text="pcLimit ? capLabel(pcLimit, limitActive(pcLimit)) : bc('pcCap')"
              @click="openForPC"
            />
          </div>

          <!-- One card per internet. -->
          <div
            v-if="internetCards.length"
            class="bw-internets">
            <v-sheet
              v-for="card in internetCards"
              :key="card.name"
              rounded="xl"
              class="bw-card bw-internet">
              <div class="d-flex align-center ga-2">
                <v-icon
                  :icon="internetIcon(card.name)"
                  size="18"
                  class="text-medium-emphasis flex-shrink-0" />
                <span class="bw-internet__name text-body-medium font-weight-medium text-truncate">{{ card.name }}</span>
                <v-chip
                  v-if="card.isDefault"
                  size="x-small"
                  variant="tonal"
                  class="flex-shrink-0">
                  {{ bc("defaultInternet") }}
                </v-chip>
                <v-spacer />
                <v-chip
                  size="small"
                  variant="tonal"
                  class="flex-shrink-0"
                  prepend-icon="mdi-speedometer-slow"
                  :color="adapterCapOf(card.name) && limitActive(adapterCapOf(card.name)!) ? 'warning' : undefined"
                  @click="openForInternet(card.name)"
                >
                  {{ adapterCapOf(card.name) ? capLabel(adapterCapOf(card.name)!, limitActive(adapterCapOf(card.name)!)) : bc("addCap") }}
                </v-chip>
              </div>
              <div
                class="bw-internet__speed bw-num"
                :style="{ color: card.color }">
                ↓ {{ formatSpeed(atHover(card.points, card.speed)) }}
              </div>
              <AppSparkline
                :series="[{ points: card.points, color: card.color }]"
                :max="internetMax"
                :cursor-ago="hoverAgo"
                @hover="hoverAgo = $event"
                :width="240"
                :height="40"
                fill />
              <div class="d-flex justify-space-between text-body-small text-medium-emphasis bw-num mt-1">
                <span>{{ bc("today") }} {{ formatSize(card.today) }}</span>
                <span>{{ bc("thisMonth") }} {{ formatSize(card.month) }}</span>
              </div>
            </v-sheet>
          </div>

          <!-- The rules: caps, apps on another internet, Dedicated IPs. -->
          <v-sheet
            v-if="limits.length || routes.length || tunnels.length"
            rounded="xl"
            class="bw-card bw-list">
            <section v-if="limits.length">
              <div class="bw-section-title">
                {{ bc("caps") }}
              </div>
              <div
                v-for="limit in sortedLimits"
                :key="limit.id"
                class="bw-row bw-row--click"
                @click="openLimitRow(limit)"
                @contextmenu.prevent="openLimitRow(limit)">
                <v-avatar
                  size="32"
                  rounded="0"
                  class="flex-none">
                  <v-img
                    v-if="limit.kind === 'profile' && profileIcon(limit.path)"
                    :src="profileIcon(limit.path)" />
                  <v-icon
                    v-else-if="limitIcon(limit)"
                    :icon="limitIcon(limit)"
                    class="text-medium-emphasis" />
                  <v-img
                    v-else-if="infoOf(limit.path).icon"
                    :src="infoOf(limit.path).icon" />
                  <v-icon
                    v-else
                    icon="mdi-application-outline"
                    class="text-medium-emphasis" />
                </v-avatar>
                <div class="bw-name">
                  <div class="text-body-medium font-weight-medium text-truncate">
                    {{ limitName(limit) }}
                  </div>
                  <div class="text-body-small text-medium-emphasis text-truncate">
                    <template v-if="limit.kind !== 'exe' && limit.kind !== 'folder'">
                      {{ limitSubtitle(limit) }}
                    </template>
                    <span v-else dir="ltr">{{ limit.path }}</span>
                  </div>
                </div>
                <v-chip
                  :color="limitActive(limit) ? 'warning' : undefined"
                  size="small"
                  variant="tonal"
                  prepend-icon="mdi-speedometer-slow"
                >
                  {{ capLabel(limit, limitActive(limit)) }}
                </v-chip>
              </div>
            </section>

            <section v-if="routes.length">
              <div class="bw-section-title">
                {{ bc("internets") }}
              </div>
              <div
                v-for="route in routes"
                :key="route.id"
                class="bw-row bw-row--click"
                @click="openRouteRow(route)"
                @contextmenu.prevent="openRouteRow(route)">
                <v-avatar
                  size="32"
                  rounded="0"
                  class="flex-none">
                  <v-icon
                    v-if="route.kind === 'folder'"
                    icon="mdi-folder-outline"
                    class="text-medium-emphasis" />
                  <v-img
                    v-else-if="infoOf(route.path).icon"
                    :src="infoOf(route.path).icon" />
                  <v-icon
                    v-else
                    icon="mdi-application-outline"
                    class="text-medium-emphasis" />
                </v-avatar>
                <div class="bw-name">
                  <div class="text-body-medium font-weight-medium text-truncate">
                    {{ routeName(route) }}
                  </div>
                  <div class="text-body-small text-medium-emphasis text-truncate">
                    <span dir="ltr">{{ route.path }}</span>
                  </div>
                </div>
                <v-chip
                  size="small"
                  variant="tonal"
                  prepend-icon="mdi-swap-horizontal"
                  :class="{ 'text-medium-emphasis': !route.enabled }">
                  {{ route.enabled ? route.interface : bc("internetOff") }}
                </v-chip>
              </div>
            </section>

            <section v-if="tunnels.length">
              <div class="bw-section-title">
                {{ bc("dedicatedIps") }}
              </div>
              <div
                v-for="tunnel in tunnels"
                :key="tunnel.id"
                class="bw-row bw-row--click"
                @click="openTunnelRow(tunnel)"
                @contextmenu.prevent="openTunnelRow(tunnel)">
                <v-avatar
                  size="32"
                  rounded="0"
                  class="flex-none">
                  <v-icon
                    v-if="tunnel.kind === 'pc'"
                    icon="mdi-monitor"
                    class="text-medium-emphasis" />
                  <v-icon
                    v-else-if="tunnel.kind === 'folder'"
                    icon="mdi-folder-outline"
                    class="text-medium-emphasis" />
                  <v-img
                    v-else-if="infoOf(tunnel.path).icon"
                    :src="infoOf(tunnel.path).icon" />
                  <v-icon
                    v-else
                    icon="mdi-application-outline"
                    class="text-medium-emphasis" />
                </v-avatar>
                <div class="bw-name">
                  <div class="text-body-medium font-weight-medium text-truncate">
                    {{ tunnelName(tunnel) }}
                  </div>
                  <div class="text-body-small text-medium-emphasis text-truncate">
                    <span v-if="tunnel.kind === 'pc'">{{ bc("allApps") }}</span>
                    <span v-else dir="ltr">{{ tunnel.path }}</span>
                  </div>
                </div>
                <v-chip
                  size="small"
                  variant="tonal"
                  :class="{ 'text-medium-emphasis': !tunnel.enabled }">
                  <CountryFlag
                    v-if="configOf(tunnel.config_id)?.country"
                    :country="configOf(tunnel.config_id)!.country"
                    size="small"
                    class="me-1" />
                  {{ tunnel.enabled ? (configOf(tunnel.config_id)?.name ?? bc("dedicatedIpGone")) : bc("dedicatedIpOff") }}
                </v-chip>
              </div>
            </section>
          </v-sheet>

          <!-- Every app: last minute, download now, data used. -->
          <v-sheet
            rounded="xl"
            class="bw-card bw-list">
            <div class="bw-apps-head d-flex align-center">
              <span class="text-title-small">{{ bc("apps") }}</span>
              <v-tooltip
                :text="bc('searchApps')"
                location="top"
                :disabled="searchOpen">
                <template #activator="{ props: tip }">
                  <div
                    v-bind="tip"
                    class="bw-search ms-1"
                    :class="{ 'bw-search--open': searchOpen, 'bw-search--off': !apps.length }"
                    @click="openSearch">
                <v-text-field
                  ref="searchField"
                  v-model="search"
                  :placeholder="bc('searchApps')"
                  :aria-label="bc('searchApps')"
                  :tabindex="searchOpen ? 0 : -1"
                  prepend-inner-icon="mdi-magnify"
                  density="compact"
                  variant="solo-filled"
                  flat
                  rounded="pill"
                  hide-details
                  single-line
                  :clearable="searchOpen"
                  @click:clear="closeSearch"
                  @keydown.esc="closeSearch"
                  @blur="search?.trim() || closeSearch()" />
                  </div>
                </template>
              </v-tooltip>
              <v-spacer />
              <div class="bw-legend">
                <span
                  v-for="item in sparkLegend"
                  :key="item.name"
                  class="bw-legend__item">
                  <span
                    class="bw-dot"
                    :style="{ background: item.color }" />
                  {{ item.name }}
                </span>
              </div>
            </div>
            <div
              v-if="!apps.length"
              class="pa-4 text-medium-emphasis text-body-medium">
              {{ bc("empty") }}
            </div>
            <div
              v-else-if="!shownApps.length"
              class="pa-4 text-medium-emphasis text-body-medium">
              {{ bc("searchNone", search?.trim()) }}
            </div>
            <template v-else>
              <div class="bw-app bw-app--head text-body-small text-medium-emphasis">
                <span />
                <span>{{ bc("colApp") }}</span>
                <span class="bw-col-chart">{{ bc("colLastMinute") }}</span>
                <span>{{ bc("colDownload") }}</span>
                <span class="text-end">{{ bc("colUsed") }}</span>
              </div>
              <div
                v-for="app in shownApps"
                :key="app.path"
                class="bw-app bw-row"
                :class="{ 'bw-row--click': !app.path.startsWith(':') }"
                @click="openApp(app)"
                @contextmenu.prevent="openApp(app)">
                <v-avatar
                  size="32"
                  rounded="0">
                  <v-img
                    v-if="infoOf(app.path).icon"
                    :src="infoOf(app.path).icon" />
                  <v-icon
                    v-else
                    icon="mdi-application-outline"
                    class="text-medium-emphasis" />
                </v-avatar>
                <div class="bw-name">
                  <div class="text-body-medium font-weight-medium text-truncate">
                    {{ displayName(app.path, app.name) }}
                  </div>
                  <div class="bw-tags">
                    <template v-if="app.routed">
                      <v-chip
                        v-if="routedProfile(app)"
                        color="primary"
                        size="x-small"
                        variant="tonal"
                        v-tooltip:top="bc('openRoutedProfile', store.localized(routedProfile(app)!.name))"
                        @click.stop="openRoutedProfile(app)"
                      >
                        {{ bc("routed") }}
                        <v-icon
                          icon="mdi-chevron-right"
                          size="14"
                          class="ms-1 bw-chevron" />
                      </v-chip>
                      <v-chip
                        v-else
                        color="primary"
                        size="x-small"
                        variant="tonal">
                        {{ bc("routed") }}
                      </v-chip>
                    </template>
                    <v-chip
                      v-if="app.rule_id && limitById.get(app.rule_id)"
                      :color="app.limited ? 'warning' : undefined"
                      size="x-small"
                      variant="tonal"
                      prepend-icon="mdi-speedometer-slow"
                      @click.stop="openApp(app, 'cap')"
                    >
                      {{ capLabel(limitById.get(app.rule_id)!, app.limited) }}
                    </v-chip>
                    <v-chip
                      v-if="activeRoute(app.path)"
                      size="x-small"
                      variant="tonal"
                      prepend-icon="mdi-swap-horizontal"
                      @click.stop="openApp(app, 'internet')"
                    >
                      {{ bc("viaInternet", activeRoute(app.path)!.interface) }}
                    </v-chip>
                    <span class="text-body-small text-medium-emphasis text-truncate">{{ usingText(app) }}</span>
                  </div>
                </div>
                <AppSparkline
                  class="bw-col-chart"
                  :height="27"
                  :series="sparks.get(app.path)?.series ?? []" />
                <div class="bw-download">
                  <div class="text-body-medium font-weight-medium bw-num">
                    {{ formatSpeed(app.download_speed) }}
                  </div>
                  <div class="bw-bar">
                    <span
                      :style="{
                        width: `${speedShare(app)}%`,
                        background: app.limited ? 'rgb(var(--v-theme-warning))' : lineColor,
                      }" />
                  </div>
                </div>
                <div class="text-end bw-num">
                  <div class="text-body-medium">
                    {{ formatSize(app.today) }}
                  </div>
                  <div class="text-body-small text-medium-emphasis">
                    {{ bc("usedMonth", formatSize(app.month)) }}
                  </div>
                </div>
              </div>
            </template>
          </v-sheet>
        </template>
      </div>

      <div
        v-if="running"
        class="bandwidth__fabs">
        <v-menu
          location="top end"
          offset="8">
          <template #activator="{ props: menu }">
            <v-fab
              v-bind="menu"
              appear
              icon="mdi-plus"
              size="large"
              color="primary"
              variant="elevated"
              v-tooltip="bc('addRule')"
              :aria-label="bc('addRule')"
            />
          </template>
          <v-list density="compact">
            <v-list-item
              :title="bc('addCustom')"
              prepend-icon="mdi-speedometer-slow"
              @click="openForCustom"
            />
            <v-list-item
              :title="bc('useInternet')"
              prepend-icon="mdi-swap-horizontal"
              @click="openRoute(null)"
            />
            <v-list-item
              :title="bc('useDedicatedIp')"
              prepend-icon="mdi-tunnel-outline"
              @click="openTunnel(null)"
            />
            <v-list-item
              :title="bc('dedicatedIpWholePc')"
              prepend-icon="mdi-monitor"
              @click="openTunnel(tunnels.find((item) => item.kind === 'pc') ?? null, true)"
            />
          </v-list>
        </v-menu>
      </div>
    </Container>

    <AppRulesDialog
      v-model="rulesDialog"
      v-model:tab="rulesTab"
      :name="rulesName"
      :limit="dialogTarget"
      :route="routeTarget"
      :tunnel="tunnelTarget"
      @save-limit="saveLimit"
      @remove-limit="deleteLimit"
      @save-route="saveRoute"
      @remove-route="deleteRoute"
      @save-tunnel="saveTunnel"
      @remove-tunnel="deleteTunnel"
    />
    <AppLimitDialog
      v-model="dialog"
      :path="dialogTarget.path"
      :name="dialogTarget.name"
      :limit="dialogTarget.limit"
      :speed="dialogTarget.speed"
      :fixed="dialogTarget.fixed"
      @save="saveLimit"
      @remove="deleteLimit"
    />
    <AppTunnelDialog
      v-model="tunnelDialog"
      :path="tunnelTarget.path"
      :name="tunnelTarget.name"
      :tunnel="tunnelTarget.tunnel"
      :whole-pc="tunnelTarget.wholePc"
      @save="saveTunnel"
      @remove="deleteTunnel"
    />
    <AppRouteDialog
      v-model="routeDialog"
      :path="routeTarget.path"
      :name="routeTarget.name"
      :route="routeTarget.route"
      @save="saveRoute"
      @remove="deleteRoute"
    />
  </div>
</template>

<style scoped>
.bw-skeleton {
  border-radius: 24px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

/* Room under the last card for the buttons. */
.bandwidth {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 16px 190px;
}

.bandwidth__fabs {
  position: fixed;
  bottom: 16px;
  /* The end side in both directions (left in RTL), the small ones lined up
   * with the wide one's outer edge. */
  inset-inline-end: 16px;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
}

/* Cards a step above the page, no border: LagZap's flat look. */
/* The game page's cards: its surface and a thin outline. */
.bw-card {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

.v-theme--light .bw-card {
  background: rgb(var(--v-theme-background));
}

.bw-num {
  font-variant-numeric: tabular-nums;
}

.bw-down {
  color: v-bind(lineColor);
}

.bw-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 28px;
  padding: 12px 16px 12px 20px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 24px;
  background: rgba(var(--v-theme-surface), 0.45);
}

.bw-hero__text {
  flex: 1 1 auto;
  min-width: 0;
}

.bw-hero__speed {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 1.75rem;
  font-weight: 500;
  line-height: 1.2;
}

.bw-internets {
  display: grid;
  /* auto-fit: one or two internets stretch across the whole row. */
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}

.bw-internet {
  padding: 12px 14px;
  min-width: 0;
}

.bw-internet__name {
  line-height: 18px;
}

.bw-internet__speed {
  font-size: 1.125rem;
  font-weight: 500;
  margin: 6px 0 4px;
}

.bw-list {
  padding: 4px 0;
}

.bw-section-title,
.bw-apps-head {
  font-size: 0.875rem;
  font-weight: 500;
  padding: 10px 16px 4px;
}

.bw-apps-head {
  box-sizing: content-box;
  height: 32px;
}

.bw-sortbar {
  display: flex;
  justify-content: flex-end;
}

.bw-row--click {
  cursor: pointer;
}

.bw-row--click:hover,
.bw-app.bw-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

/* Rows sit 8px in from the card's edge, so a hovered row's rounded fill
 * stays clear of the card's own round corners. */
.bw-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  margin-inline: 8px;
  padding: 8px;
  min-height: 52px;
  border-radius: 16px;
}

/* The trailing control (a switch or the menu button) is one 56px slot, so
 * they line up in a column across both cards. */
.bw-row > .v-switch {
  flex: none;
  width: 56px;
}

.bw-row > .v-switch :deep(.v-selection-control) {
  justify-content: center;
}

.bw-name {
  flex: 1 1 auto;
  min-width: 0;
}

.flex-none {
  flex: none;
}

/* The apps table: icon, app, last minute, download, data used, actions. */
.bw-app {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) 120px 140px 110px;
  align-items: center;
  gap: 12px;
}

.bw-app--head {
  margin-inline: 8px;
  padding: 4px 8px 2px;
}

.bw-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-top: 2px;
}

.bw-tags > .v-chip {
  flex: none;
}

.bw-chevron {
  opacity: 0.7;
}

.bw-download {
  min-width: 0;
}

/* The chart's baseline and the download bar share one line: the download block is
 * 28px (a 20px line, 4px, a 4px bar) so its bar is centred 26px down; the chart
 * is 27px with its line 1px up from its bottom, plus 1px below, so it sits at 26px too. */
.bw-col-chart {
  margin-bottom: 1px;
}

.bw-bar {
  height: 4px;
  margin-top: 4px;
  border-radius: 2px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.bw-bar > span {
  display: block;
  height: 100%;
  border-radius: 2px;
  transition: width 400ms cubic-bezier(0.2, 0, 0, 1);
}

/* Narrow windows drop the last-minute column first. */
@media (max-width: 1100px) {
  .bw-app {
    grid-template-columns: 32px minmax(0, 1fr) 120px 100px;
  }

  .bw-col-chart {
    display: none;
  }
}

/* Closed, the search box is the magnifier alone: a 32px pill with no fill.
 * Opening fills the pill first, then widens it into the field; closing
 * runs back. */
.bw-search {
  position: relative;
  flex: 0 1 auto;
  width: 32px;
  min-width: 32px;
  overflow: hidden;
  border-radius: 24px;
  cursor: pointer;
  transition: width 250ms cubic-bezier(0.2, 0, 0, 1);
}

.bw-search--open {
  width: 220px;
  cursor: auto;
  transition-delay: 0.08s;
}

.bw-search--off {
  pointer-events: none;
  opacity: 0.38;
}

/* One magnifier for both states: the field's own icon, 7px from the left,
 * which is the centre of the closed 32px pill, so nothing swaps or jumps
 * when it opens. The pointer shows while it is closed; the field's text
 * cursor once it is open. */
.bw-search:not(.bw-search--open),
.bw-search:not(.bw-search--open) :deep(*) {
  cursor: pointer !important;
}

.bw-search :deep(.v-field__prepend-inner) {
  margin: 0;
  padding: 0;
}

.bw-search :deep(.v-field__outline),
.bw-search :deep(.v-field__underline) {
  display: none;
}

.bw-search :deep(.v-field) {
  transition: background-color 100ms cubic-bezier(0.2, 0, 0, 1) 0.18s;
}

.bw-search:not(.bw-search--open) :deep(.v-field) {
  background-color: transparent;
}

.bw-search:not(.bw-search--open):hover :deep(.v-field) {
  background-color: rgba(var(--v-theme-on-surface), 0.08);
  transition-delay: 0s;
}

.bw-search--open :deep(.v-field) {
  transition-delay: 0s;
}

.bw-search:not(.bw-search--open) :deep(.v-field__input) {
  opacity: 0;
  pointer-events: none;
}

.bw-search :deep(.v-field__input) {
  transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1) 0.15s;
}

/* Compact: as tall as the title row's buttons. */
.bw-search :deep(.v-field) {
  --v-field-padding-start: 7px;
  --v-field-padding-end: 7px;
  font-size: 0.8125rem;
}

.bw-search :deep(.v-input__control),
.bw-search :deep(.v-field) {
  --v-input-control-height: 32px;
  height: 32px;
}

.bw-search :deep(.v-field__input) {
  min-height: 32px;
  padding-block: 0;
}

.bw-search :deep(.v-field__prepend-inner .v-icon),
.bw-search :deep(.v-field__clearable .v-icon) {
  font-size: 18px;
}

.bw-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px 16px;
  margin-inline-start: 16px;
  font-size: 0.7rem;
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.bw-legend__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.bw-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}
</style>
