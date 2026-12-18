<script setup lang="ts">
import * as echarts from "echarts";
import { quietChart } from "~/utils/chartIdle";
import { useLocale, useTheme } from "vuetify";
import { PING_TIMEOUT_COLOR } from "~/composables/useLatencyMetrics";
import { OVERVIEW_RANGES } from "~/composables/useOverviewChart";
import RangeTabs from "~/components/network/RangeTabs.vue";
import { useHumanSpeed } from "~/composables/helper";
import type { OverviewTrafficChart } from "~/bindings/github.com/lagzap/lagzap/adapter";
import type { LiveLatencyChart, LiveLatencySeries } from "~/types/liveChart";
import { useNodeLocationLabel } from "~/composables/useNodeLocationLabel";
import { useNetworkColor } from "~/composables/useNetworkColor";

// Presentational chart: every number arrives ready from Go.

const props = withDefaults(
  defineProps<{
    latency?: LiveLatencyChart | null;
    traffic?: OverviewTrafficChart | null;
    range: string;
    latencyColor: (id: string) => string;
    trafficColor: (name: string) => string;
    chartHeight?: number;
    sessionStart?: number;
    compact?: boolean;
    /** Pin one view (no tabs); used by pages that show both charts. */
    fixedView?: "latency" | "traffic";
    hideStats?: boolean;
    /** A divider line above the chart with the session timer at its start
     * (instead of the timer among the controls). */
    sessionDivider?: boolean;
    /** The session line as a subtitle: no rule beside it. */
    sessionPlain?: boolean;
    /** The session time sits on the right, before the range pills. */
    sessionRight?: boolean;
    /** No session yet: said where the session's timer goes. */
    noSessionText?: string;
    /** Show the 1m … 60m pills even with a fixed view (they hide with one,
     * where the page has its own range control). */
    rangeTabs?: boolean;
    /** Controlled tab (v-model:view); internal when omitted. */
    view?: "latency" | "traffic" | "both";
    /** A cursor shared with another chart: the time (Unix ms) it points at
     * there, shown here too; null hides it. */
    cursorAt?: number | null;
  }>(),
  { chartHeight: 200, sessionStart: 0, compact: false, fixedView: undefined, hideStats: false, view: undefined, sessionDivider: false }
);
const emit = defineEmits<{
  "update:range": [string];
  "update:view": ["latency" | "traffic" | "both"];
  /** The time (Unix ms) under the pointer, null when it leaves. */
  hover: [number | null];
}>();

const { t } = useLocale();
const theme = useTheme();

/** both: the latency chart with the traffic drawn faintly behind it, on its
 * own speed axis on the right. */
type View = "latency" | "traffic" | "both";
const view = ref<View>(props.fixedView ?? props.view ?? "latency");
/** Latency leads the chart (legend, tooltip, stats): latency and both. */
const latencyLed = computed(() => view.value !== "traffic");
watch(
  () => props.view,
  (v) => v && !props.fixedView && (view.value = v)
);
function selectView(v: View) {
  view.value = v;
  emit("update:view", v);
}
const hidden = ref(new Set<string>());
// With an actual ping line the probe lines start hidden (the actual ping and
// the quality line are what matter); shown holds the ones turned back on.
const shown = ref(new Set<string>());
const hasActual = computed(() => !!latency.value?.series?.some((s) => s.actual));
function isHidden(id: string) {
  if (latencyLed.value && hasActual.value) {
    const s = latency.value?.series.find((x) => x.id === id);
    if (s && !s.actual) return !shown.value.has(id);
  }
  return hidden.value.has(id);
}
const chartEl = ref<HTMLDivElement>();
let instance: echarts.ECharts | null = null;
let resizeObserver: ResizeObserver | null = null;

/** No data (yet): the chart is drawn anyway, its axes over the range,
 * from a blank series that draws nothing and is not in the legend. */
const BLANK_POINTS = 60;
const RANGE_MS: Record<string, number> = { "1m": 60_000, "5m": 300_000, "15m": 900_000, "60m": 3_600_000 };
const blankStep = computed(() => (RANGE_MS[props.range] ?? 60_000) / BLANK_POINTS);
const blankLatency = computed<LiveLatencyChart>(() => ({
  step: blankStep.value,
  end: Date.now(),
  y_max: 100,
  stats: { min: 0, max: 0, avg: 0, loss: 0 } as LiveLatencyChart["stats"],
  series: [{ id: "__blank__", label: "", points: Array(BLANK_POINTS).fill(-1) }],
}));
const blankTraffic = computed(
  () =>
    ({
      step: blankStep.value,
      end: Date.now(),
      y_max: 1024,
      stats: { avg_download: 0, peak_download: 0, avg_upload: 0, peak_upload: 0, live_download: 0, live_upload: 0 },
      series: [{ name: "__blank__", download: Array(BLANK_POINTS).fill(0), upload: Array(BLANK_POINTS).fill(0) }],
    }) as unknown as OverviewTrafficChart,
);
const latency = computed(() => (props.latency?.series?.length ? props.latency : blankLatency.value));
const traffic = computed(() => (props.traffic?.series?.length ? props.traffic : blankTraffic.value));

const { getNodeLabelByIp } = useNodeLocationLabel();

/** A profile route named by where it enters: the hops before the relay
 * ("Turkey", "Tehran → Turkey"), or Direct straight to the relay. Other
 * charts keep Go's label. */
function pathName(pathKey: string): string {
  const hops = pathKey.split("->").filter(Boolean);
  if (hops.length <= 1) return t("$vuetify.networkLatency.routeDirect");
  return hops
    .slice(0, -1)
    .map((ip) => getNodeLabelByIp(ip) || ip)
    .join(" → ");
}

type PathAt = { pathKey: string; network?: string };

/** The latest path a line used (a pulled route keeps its last one). */
function latestPath(s: LiveLatencySeries): PathAt | null {
  for (let i = (s.paths?.length ?? 0) - 1; i >= 0; i--) {
    const p = s.paths![i];
    if (p.path_key) return { pathKey: p.path_key, network: p.network };
  }
  return s.pathKey ? { pathKey: s.pathKey, network: s.network } : null;
}

/** The path a line was on at time t (ms): null while it was pulled. Lines
 * without a history use their one path; before its first entry a line shows
 * the history it was started with, which is its first path's. */
function pathAt(s: LiveLatencySeries, at: number): PathAt | null {
  if (!s.paths?.length) return s.pathKey ? { pathKey: s.pathKey, network: s.network } : null;
  const first = s.paths[0];
  let found: PathAt | null = first.path_key ? { pathKey: first.path_key, network: first.network } : null;
  for (const p of s.paths) {
    if (p.at > at) break;
    found = p.path_key ? { pathKey: p.path_key, network: p.network } : null;
  }
  return found;
}

function routeName(s: LiveLatencySeries): string {
  const p = latestPath(s);
  return p ? pathName(p.pathKey) : displayLabel(s.label);
}

type LegendItem = { id: string; label: string; color: string; visible: boolean; network?: string; actual?: boolean };
type LegendGroup = { iface: string; items: LegendItem[] };

/** Legend and tooltip rows, grouped by adapter for profile routes. */
/** A series that only gives an empty chart its axes (no data yet): not in
 * the legend. */
const isBlank = (id: string) => id.startsWith("__blank");
const legendGroups = computed<LegendGroup[]>(() => {
  if (!latencyLed.value) {
    return [{
      iface: "",
      items: (traffic.value?.series ?? [])
        .filter((s) => !isBlank(s.name))
        .map((s) => ({ id: s.name, label: s.name, color: props.trafficColor(s.name), visible: !hidden.value.has(s.name) })),
    }];
  }
  const groups: LegendGroup[] = [];
  const byIface = new Map<string, LegendGroup>();
  for (const s of latency.value?.series ?? []) {
    if (isBlank(s.id)) continue;
    const iface = s.iface ?? "";
    let group = byIface.get(iface);
    if (!group) {
      group = { iface, items: [] };
      byIface.set(iface, group);
      groups.push(group);
    }
    group.items.push({
      id: s.id,
      label: s.actual ? t("$vuetify.networkLatency.actualPing") : routeName(s),
      color: seriesColor(s),
      visible: !isHidden(s.id),
      network: latestPath(s)?.network ?? s.network,
      actual: !!s.actual,
    });
  }
  // Two routes with the same entry and transport on one adapter: number them.
  for (const group of groups) {
    const seen = new Map<string, number>();
    for (const item of group.items) {
      const key = `${item.label}|${item.network ?? ""}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      if (n > 1) item.label = `${item.label} (${localDigits(n)})`;
    }
  }
  return groups;
});
const legend = computed(() => legendGroups.value.flatMap((g) => g.items));

// The route legend folds away behind a text button so the chart header stays
// calm; the actual ping stays in view. Remembered for this viewer.
const LEGEND_OPEN_KEY = "lz.chartLegendOpen";
const legendOpen = ref(false);
try {
  legendOpen.value = localStorage.getItem(LEGEND_OPEN_KEY) === "1";
} catch {
  // storage unavailable: folded
}
function toggleLegend() {
  legendOpen.value = !legendOpen.value;
  try {
    localStorage.setItem(LEGEND_OPEN_KEY, legendOpen.value ? "1" : "0");
  } catch {
    // not remembered
  }
}
// The stats row folds into a one-line summary in the header; clicking it
// opens the full row. Remembered for this viewer, like the legend.
const STATS_OPEN_KEY = "lz.chartStatsOpen";
const statsOpen = ref(false);
try {
  statsOpen.value = localStorage.getItem(STATS_OPEN_KEY) === "1";
} catch {
  // storage unavailable: folded
}
function toggleStats() {
  statsOpen.value = !statsOpen.value;
  try {
    localStorage.setItem(STATS_OPEN_KEY, statsOpen.value ? "1" : "0");
  } catch {
    // not remembered
  }
}
/** "Avg 99.8ms · 0.0% loss", or for traffic the live "↓ 9.67 KB/s · ↑ 244 B/s" (template). */
const statsSummary = computed(() => {
  if (latencyLed.value && latency.value) {
    const { avg, loss } = latency.value.stats;
    return `${t("$vuetify.networkLatency.avg")} ${formatMs(avg, "—", 1)}   ${localDigits(`${loss.toFixed(1)}%`)} ${t("$vuetify.networkLatency.loss").toLowerCase()}`;
  }
  if (view.value === "traffic" && traffic.value) {
    return null;
  }
  return "";
});

/** Route lines (everything but the actual ping) in the latency view. */
const routeLegendCount = computed(() =>
  latencyLed.value ? legend.value.filter((item) => !item.actual).length : 0,
);
const legendFoldable = computed(() => routeLegendCount.value > 0);
const actualLegend = computed(() => legend.value.filter((item) => item.actual));

const networkColor = useNetworkColor();

const hasData = computed(() =>
  latencyLed.value ? !!latency.value?.series?.length : !!traffic.value?.series?.length
);

function toggle(name: string) {
  const probe = latencyLed.value && hasActual.value && !latency.value?.series.find((x) => x.id === name)?.actual;
  const set = probe ? shown : hidden;
  const next = new Set(set.value);
  next.has(name) ? next.delete(name) : next.add(name);
  set.value = next;
}

function chrome() {
  return theme.current.value.dark
    ? { bg: "rgba(18,18,18,0.92)", border: "rgba(255,255,255,0.08)", text: "#fff", muted: "#888", shadow: "0 8px 24px rgba(0,0,0,0.35)" }
    : { bg: "rgba(255,255,255,0.96)", border: "rgba(0,0,0,0.14)", text: "#171717", muted: "#5C5C5C", shadow: "0 8px 24px rgba(0,0,0,0.12)" };
}

function alpha(hex: string, a: number) {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const gradients = new Map<string, echarts.graphic.LinearGradient>();
function area(color: string, top: number) {
  const key = `${color}|${top}`;
  let g = gradients.get(key);
  if (!g) {
    g = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
      { offset: 0, color: alpha(color, top) },
      { offset: 1, color: alpha(color, 0.02) },
    ]);
    gradients.set(key, g);
  }
  return g;
}

const gap = (v: number) => (v > 0 ? v : null);

/** A route's ping line: a timeout (0) cuts it; a stretch with no sample
 * (below 0: a session that paused reporting) is bridged straight across
 * between the pings on either side. */
function pingLine(points: number[]): (number | null)[] {
  const out: (number | null)[] = points.map((v) => (v > 0 ? v : null));
  let i = 0;
  while (i < points.length) {
    if (points[i] >= 0) {
      i++;
      continue;
    }
    let end = i;
    while (end < points.length && points[end] < 0) end++;
    const before = i > 0 ? points[i - 1] : 0;
    const after = end < points.length ? points[end] : 0;
    if (before > 0 && after > 0) {
      for (let k = i; k < end; k++) out[k] = before + ((after - before) * (k - i + 1)) / (end - i + 1);
    }
    i = end;
  }
  return out;
}

// The actual ping (the game's own round trip) is green.
const ACTUAL_COLOR = { dark: "#4ADE80", light: "#16A34A" };
function seriesColor(s: LiveLatencySeries) {
  if (s.actual) return theme.current.value.dark ? ACTUAL_COLOR.dark : ACTUAL_COLOR.light;
  return props.latencyColor(s.id);
}

// Route quality: red at 0, orange at 50, green at 100.
const QUALITY_STOPS: [number, [number, number, number]][] = [
  [0, [229, 72, 77]],
  [50, [245, 158, 11]],
  [75, [234, 179, 8]],
  [100, [34, 197, 94]],
];
function qualityColor(v: number, a: number) {
  let i = 1;
  while (i < QUALITY_STOPS.length - 1 && v > QUALITY_STOPS[i][0]) i++;
  const [v0, c0] = QUALITY_STOPS[i - 1];
  const [v1, c1] = QUALITY_STOPS[i];
  const f = Math.min(Math.max((v - v0) / (v1 - v0), 0), 1);
  const ch = (k: number) => Math.round(c0[k] + (c1[k] - c0[k]) * f);
  return `rgba(${ch(0)},${ch(1)},${ch(2)},${a})`;
}
const hasQuality = () => (latency.value?.quality ?? []).some((v) => v >= 0);

// Left to right, each moment in its own score's color (a gradient on the
// value axis would paint every area red at its foot). Pixel coordinates, so
// leading gaps do not shift the colors.
function qualityGradient(points: number[], a: number) {
  const n = points.length;
  const width = instance?.getWidth() ?? chartEl.value?.clientWidth ?? 0;
  const stops = points
    .map((v, i) => (v >= 0 ? { offset: n > 1 ? i / (n - 1) : 0, color: qualityColor(v, a) } : null))
    .filter((s): s is { offset: number; color: string } => s !== null);
  return new echarts.graphic.LinearGradient(GRID_LEFT_LATENCY, 0, width - gridRight(), 0, stops, true);
}

/** A ping's color by its value: green under 100ms, then lime, yellow,
 * amber, red, and purple from 500ms. */
const PING_COLORS: [number, string][] = [
  [100, "#4CAF50"],
  [120, "#9CCC65"],
  [150, "#FFEB3B"],
  [200, "#FFC107"],
  [500, "#F44336"],
];
const PING_COLOR_WORST = "#AB47BC";
function pingColor(ms: number) {
  return PING_COLORS.find(([below]) => ms < below)?.[1] ?? PING_COLOR_WORST;
}
/** The actual ping line colored along its length by each moment's value;
 * moments with no ping take the last one's color. */
function pingGradient(points: number[], a = 1) {
  const n = points.length;
  const width = instance?.getWidth() ?? chartEl.value?.clientWidth ?? 0;
  const stops = points
    .map((v, i) => (v > 0 ? { offset: n > 1 ? i / (n - 1) : 0, color: alpha(pingColor(v), a) } : null))
    .filter((s): s is { offset: number; color: string } => s !== null);
  if (stops.length === 0) return null;
  return new echarts.graphic.LinearGradient(GRID_LEFT_LATENCY, 0, width - gridRight(), 0, stops, true);
}

// A line in each moment's score color (no area), drawn first (series 0,
// under the pings) on its own hidden 0-100 axis.
function qualitySeries() {
  const points = latency.value?.quality ?? [];
  return {
    id: "__quality__",
    name: "__quality__",
    type: "line",
    yAxisIndex: 1,
    data: points.map((v) => (v >= 0 ? v : null)),
    showSymbol: false,
    connectNulls: false,
    // Dashed, like upload on the traffic chart: a guide, not a ping line.
    lineStyle: { width: 1, color: qualityGradient(points, 0.85), type: "dashed" },
    tooltip: { show: false },
    silent: true,
    emphasis: { disabled: true },
    z: 1,
  };
}

const GRID_LEFT_LATENCY = 28;
const GRID_LEFT_TRAFFIC = 56;
const GRID_RIGHT = 12;
/** Room on the right: the speed axis labels in the both view. */
function gridRight() {
  return view.value === "both" ? GRID_LEFT_TRAFFIC : GRID_RIGHT;
}
const GRID_Y = 8;

// The newest points still wait on replies (up to the 3s timeout) and can
// change; Go says how many. A plain overlay brightens that stretch: it never
// touches the chart's own updates.
// Only the route lines wait on probe replies; the actual ping does not. So
// the band shows only while a route line is turned on.
const routeLineShown = computed(
  () => latency.value?.series?.some((s) => !s.actual && !isHidden(s.id)) ?? false,
);
const pendingBand = computed(() => {
  // Both view: the newest traffic is not in yet either, so the band shows.
  if (!latencyLed.value || (!routeLineShown.value && view.value !== "both")) return null;
  const n = latency.value?.series?.[0]?.points.length ?? 0;
  const pending = Math.min(latency.value?.pending ?? 0, n - 1);
  if (n < 2 || pending <= 0) return null;
  const plot = `(100% - ${GRID_LEFT_LATENCY + gridRight()}px)`;
  return {
    right: `${gridRight()}px`,
    top: `${GRID_Y}px`,
    bottom: `${GRID_Y}px`,
    width: `calc(${plot} * ${pending / (n - 1)})`,
  };
});

// A line with symbols off draws nothing for a value between two gaps; give
// those lone samples a dot so a sparse series never looks empty.
function lonePoints(values: (number | null)[]) {
  return values.map((v, i) => (v !== null && values[i - 1] == null && values[i + 1] == null ? v : null));
}
const anyPoint = (values: (number | null)[]) => values.some((v) => v !== null);
// Overlay series exist only while they draw something: every series costs a
// full ECharts pass on each tick, and these are empty almost always.
function loneDots(name: string, values: (number | null)[], color: string) {
  const data = lonePoints(values);
  if (!anyPoint(data)) return null;
  return {
    id: `__lone__${name}`,
    name: `__lone__${name}`,
    type: "scatter",
    data,
    symbolSize: 4,
    itemStyle: { color },
    tooltip: { show: false },
    silent: true,
    z: 3,
  };
}
const pointCount = () =>
  (latencyLed.value ? latency.value?.series?.[0]?.points.length : traffic.value?.series?.[0]?.download.length) ?? 0;

/** A point's time (Unix ms) and back, for the shared cursor. */
function pointTime(idx: number) {
  const c = latencyLed.value ? latency.value : traffic.value;
  return c ? c.end - (pointCount() - 1 - idx) * c.step : 0;
}
function pointAt(at: number) {
  const c = latencyLed.value ? latency.value : traffic.value;
  if (!c?.step) return -1;
  const idx = Math.round((at - c.end) / c.step) + pointCount() - 1;
  return idx >= 0 && idx < pointCount() ? idx : -1;
}

/** Shows the cursor another chart points at (only while this one is not
 * hovered, so the two never chase each other). */
let hovered = false;
function showCursor() {
  if (!instance || hovered) return;
  const idx = props.cursorAt == null ? -1 : pointAt(props.cursorAt);
  if (idx < 0) instance.dispatchAction({ type: "hideTip" });
  else instance.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: idx });
}

// One red dot per route timeout (on that route's line); a full-height bar only
// when every route that was sampled timed out at the same moment.
/** Rounded tops for the latency axis (as Go's niceLatencyCeiling). */
const LATENCY_CEILINGS = [50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000];

/** The latency axis top: what the lines shown now reach in this window,
 * not every route's or an old peak (a hidden route at 1.3s left a 100ms
 * ping flat at the bottom). Go's top only when nothing shown has a value. */
function latencyYMax(): number {
  const c = latency.value!;
  let peak = 0;
  for (const s of c.series) {
    if (isHidden(s.id)) continue;
    for (const v of s.points) if (v > peak) peak = v;
  }
  if (peak <= 0) return c.y_max;
  const padded = Math.floor(peak * 1.12) + 1;
  return LATENCY_CEILINGS.find((top) => padded <= top) ?? Math.ceil(padded / 1000) * 1000;
}

function latencySeries() {
  const c = latency.value!;
  const yMax = latencyYMax();
  const visible = c.series.filter((s) => !isHidden(s.id));
  const allLost: (number | null)[] = new Array(pointCount()).fill(null);
  for (let i = 0; i < allLost.length; i++) {
    const sampled = visible.filter((s) => (s.points[i] ?? -1) >= 0);
    if (sampled.length > 0 && sampled.every((s) => s.points[i] === 0)) allLost[i] = yMax;
  }
  const lines: Record<string, unknown>[] = [];
  const dots: (Record<string, unknown> | null)[] = [];
  for (const s of visible) {
    const color = seriesColor(s);
    let last = 0;
    const timeouts = s.points.map((v, i) => {
      if (v > 0) last = v;
      return v === 0 && allLost[i] === null ? last || yMax * 0.04 : null;
    });
    // A timeout cuts the line (and keeps its own dot); a stretch with no
    // sample is bridged (pingLine). A ping between two timeouts is a dot.
    const values = pingLine(s.points);
    dots.push(loneDots(s.id, values, color));
    lines.push({
      id: `line:${s.id}`,
      name: s.id,
      type: "line",
      data: values,
      showSymbol: false,
      connectNulls: false,
      // The actual ping is colored by its value (green … red, purple).
      lineStyle: { width: s.actual ? 1.75 : 1.25, color: (s.actual && pingGradient(s.points)) || color },
      // Line with a soft fill under it, like the traffic lines.
      areaStyle: { color: (s.actual && pingGradient(s.points, 0.14)) || area(color, s.actual ? 0.2 : 0.08) },
      itemStyle: { color },
      emphasis: { disabled: true },
      z: s.actual ? 4 : 3,
    });
    if (!anyPoint(timeouts)) continue;
    dots.push({
      id: `__timeout__${s.id}`,
      name: `__timeout__${s.id}`,
      type: "scatter",
      data: timeouts,
      // Small and thin: a run of timeouts must not bury the lines.
      symbolSize: 3.5,
      itemStyle: { color: PING_TIMEOUT_COLOR, borderColor: color, borderWidth: 0.6 },
      tooltip: { show: false },
      silent: true,
      z: 4,
    });
  }
  const out: Record<string, unknown>[] = [
    ...(hasQuality() ? [qualitySeries()] : []),
    ...lines,
    ...dots.filter((d): d is Record<string, unknown> => d !== null),
  ];
  if (!anyPoint(allLost)) return out;
  return [
    ...out,
    {
      id: "__lost__",
      name: "__lost__",
      type: "bar",
      data: allLost,
      barWidth: "60%",
      itemStyle: { color: alpha(PING_TIMEOUT_COLOR, 0.35) },
      tooltip: { show: false },
      silent: true,
      z: 1,
    },
  ];
}

/** Traffic lines are stacked (downloads on downloads, uploads on uploads),
 * so the top line is the total traffic. With one line there is nothing to
 * stack, and gaps stay gaps. */
const trafficStacked = computed(
  () => (traffic.value?.series ?? []).filter((s) => !hidden.value.has(s.name)).length > 1,
);
/** The highest stacked total: the axis must fit the sum, not one line. */
function stackedTrafficPeak() {
  const shown = (traffic.value?.series ?? []).filter((s) => !hidden.value.has(s.name));
  let peak = 0;
  const length = Math.max(0, ...shown.map((s) => s.download.length));
  for (let i = 0; i < length; i++) {
    let down = 0;
    let up = 0;
    for (const s of shown) {
      down += Math.max(0, s.download[i] ?? 0);
      up += Math.max(0, s.upload[i] ?? 0);
    }
    peak = Math.max(peak, down, up);
  }
  return peak;
}

function trafficSeries() {
  const stacked = trafficStacked.value;
  // Stacked, a missing sample counts as nothing so the lines above stay put.
  const value = (v: number) => (v < 0 ? (stacked ? 0 : null) : v);
  return traffic.value!.series
    .filter((s) => !hidden.value.has(s.name))
    .flatMap((s) => {
      const color = props.trafficColor(s.name);
      const down = s.download.map(value);
      const lone = stacked ? null : loneDots(`${s.name}↓`, down, color);
      return [
        ...(lone ? [lone] : []),
        {
          id: `down:${s.name}`,
          name: `${s.name} ↓`,
          type: "line",
          data: down,
          stack: stacked ? "download" : undefined,
          showSymbol: false,
          lineStyle: { width: 1.25, color },
          itemStyle: { color },
          areaStyle: { color: area(color, 0.2) },
          emphasis: { disabled: true },
          z: 3,
        },
        {
          id: `up:${s.name}`,
          name: `${s.name} ↑`,
          type: "line",
          data: s.upload.map(value),
          stack: stacked ? "upload" : undefined,
          showSymbol: false,
          lineStyle: { width: 1, color, opacity: 0.65, type: "dashed" },
          itemStyle: { color },
          areaStyle: { color: area(color, 0.08) },
          emphasis: { disabled: true },
          z: 2,
        },
      ];
    });
}

/** Both view: the traffic, stacked and faint, behind the latency lines on
 * the right-hand speed axis. Aligned to the latency points by their ends. */
/** For each latency point, the traffic sample taken at the same moment:
 * the two charts sample at different steps, so they are matched by time,
 * not by position (by position the traffic ran at its own pace and covered
 * only part of the chart). -1: no traffic sample for that moment. */
function trafficIndexForLatency(): number[] {
  const lat = latency.value;
  const tr = traffic.value;
  const n = pointCount();
  const m = tr?.series?.[0]?.download.length ?? 0;
  if (!lat || !tr || !m || !tr.step || !lat.step) return new Array(n).fill(-1);
  const trStart = tr.end - (m - 1) * tr.step;
  return Array.from({ length: n }, (_, i) => {
    const at = lat.end - (n - 1 - i) * lat.step;
    const j = Math.round((at - trStart) / tr.step);
    return j >= 0 && j < m ? j : -1;
  });
}

function trafficOverlay() {
  if (!traffic.value?.series?.length) return [];
  const map = trafficIndexForLatency();
  const resample = (data: unknown[]) => map.map((j) => (j < 0 ? null : (data[j] ?? null)));
  // Lone-dot helpers mark single samples on the traffic's own grid; on the
  // latency grid they would land on the wrong points.
  return trafficSeries()
    .filter((series: Record<string, any>) => !String(series.id ?? "").startsWith("__"))
    .map((series: Record<string, any>) => ({
      ...series,
      id: `both:${series.id}`,
      yAxisIndex: 2,
      data: resample(series.data as unknown[]),
      lineStyle: { ...(series.lineStyle ?? {}), opacity: 0.35 },
      areaStyle: series.areaStyle ? { ...series.areaStyle, opacity: 0.5 } : undefined,
      tooltip: { show: false },
      silent: true,
      z: 0,
    }));
}
function overlayTrafficAxis() {
  const tr = traffic.value;
  if (!tr) return null;
  return trafficAxis(trafficStacked.value ? Math.max(tr.y_max, stackedTrafficPeak()) : tr.y_max);
}
/** Total download and upload at a latency point (both view's tooltip). */
function trafficAt(idx: number) {
  const tr = traffic.value;
  if (!tr) return null;
  const i = trafficIndexForLatency()[idx] ?? -1;
  if (i < 0) return null;
  let down = 0;
  let up = 0;
  for (const s of tr.series.filter((x) => !hidden.value.has(x.name))) {
    down += Math.max(0, s.download[i] ?? 0);
    up += Math.max(0, s.upload[i] ?? 0);
  }
  return { down, up };
}

// Go names profile routes "Route 2 (PTP)"; say it in the UI language.
function displayLabel(label: string) {
  const m = /^Route (\d+) \((.*)\)$/.exec(label);
  return m ? `${t("$vuetify.networkLatency.routeN", localDigits(m[1]))} (${m[2]})` : label;
}

/** A traffic axis on round steps: four or fewer intervals of 1, 2, 2.5 or 5
 * times a power of ten, in the unit (B, KB, MB) that suits the peak. */
function trafficAxis(peak: number) {
  const power = peak >= 1024 * 1024 ? 2 : peak >= 1024 ? 1 : 0;
  const unit = 1024 ** power;
  const raw = Math.max(peak, 1) / 4 / unit;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  // Whole bytes at least: no fraction-of-a-byte steps.
  const step = Math.max(power === 0 ? 1 : 0, ([1, 2, 2.5, 5, 10].find((m) => m * magnitude >= raw) ?? 10) * magnitude);
  const steps = Math.max(1, Math.ceil(Math.max(peak, 1) / unit / step - 1e-9));
  return { max: steps * step * unit, interval: step * unit, unit, power };
}

function speedAxisLabel(v: number, axis: { unit: number; power: number }) {
  if (v <= 0) return localDigits(0);
  const n = v / axis.unit;
  const digits = Number.isInteger(n) ? 0 : Number.isInteger(+(n * 10).toFixed(6)) ? 1 : 2;
  return `${localDigits(+n.toFixed(digits))} ${speedUnit(axis.power)}`;
}

function networkTag(network?: string) {
  if (!network) return "";
  return `<span style="font-size:9px;font-weight:600;margin-left:6px;color:${networkColor(network)}">${network.toUpperCase()}</span>`;
}

/** Where a line is drawn at a point with no sample: lines connect across
 * missing samples, so this is the straight line between the nearest real
 * pings on either side (none before or after: nothing is drawn there). */
function drawnLatency(points: number[], idx: number): number | null {
  let before = idx - 1;
  while (before >= 0 && !(points[before] > 0)) before--;
  let after = idx + 1;
  while (after < points.length && !(points[after] > 0)) after++;
  if (before < 0 || after >= points.length) return null;
  const share = (idx - before) / (after - before);
  return points[before] + (points[after] - points[before]) * share;
}

function tooltip(params: any[]) {
  const c = latencyLed.value ? latency.value : traffic.value;
  const idx = params[0]?.dataIndex;
  if (!c || idx === undefined) return "";
  const at = formatTimeOfDay(new Date(c.end - (pointCount() - 1 - idx) * c.step));
  const score = latencyLed.value ? (latency.value?.quality?.[idx] ?? -1) : -1;
  const quality =
    score >= 0
      ? `<div style="display:flex;gap:12px;justify-content:space-between;margin-bottom:2px"><span>${t("$vuetify.networkLatency.routeQuality")}</span><span style="color:${qualityColor(score, 1)};font-weight:600">${localDigits(score)}/${localDigits(100)}</span></div>`
      : "";
  const shown = params.filter((p) => !String(p.seriesName).startsWith("__"));
  // ECharts' own marker carries margin-right, which hugs the name in RTL.
  const dot = (p: any) =>
    typeof p.color === "string"
      ? `<span style="flex:none;width:8px;height:8px;border-radius:50%;background:${p.color}"></span>`
      : p.marker;
  const row = (marker: string, name: string, value: string) =>
    `<div style="display:flex;gap:12px;justify-content:space-between;align-items:center"><span style="display:inline-flex;align-items:center;gap:6px">${marker}${name}</span><span>${value}</span></div>`;
  if (!latencyLed.value) {
    const rows = shown.map((p) => row(dot(p), p.seriesName, p.value === null || p.value === undefined ? "—" : useHumanSpeed(p.value)));
    return `<div style="opacity:.6;margin-bottom:4px">${at}</div>${rows.join("")}`;
  }
  const byId = new Map(shown.map((p) => [p.seriesName as string, p]));
  const ch = chrome();
  const atMs = c.end - (pointCount() - 1 - idx) * c.step;
  const blocks = legendGroups.value.map((group) => {
    const rows = group.items
      .filter((item) => byId.has(item.id))
      .map((item) => {
        const p = byId.get(item.id)!;
        const s = latency.value?.series.find((x) => x.id === item.id);
        // Each ping is named by the path it was on then, not the line's
        // current one; a route that did not exist yet is left out.
        const then = s ? pathAt(s, atMs) : null;
        const hasValue = p.value !== null && p.value !== undefined;
        // A 0 point is a lost probe; -1 is simply no sample.
        const timedOut = s?.points[idx] === 0;
        const notThere = !then || atMs < (s?.paths?.[0]?.at ?? 0);
        if (s?.paths?.length && !hasValue && !timedOut && notThere) return "";
        // No sample here but the line runs through: show where it is drawn.
        const drawn = !hasValue && !timedOut && s ? drawnLatency(s.points, idx) : null;
        const value = timedOut
          ? `<span style="color:${PING_TIMEOUT_COLOR}">${t("$vuetify.networkLatency.timeout")}</span>`
          : hasValue
            ? s?.actual
              ? `<span style="color:${pingColor(p.value)};font-weight:600">${formatMs(p.value)}</span>`
              : formatMs(p.value)
            : drawn !== null
              ? formatMs(Math.round(drawn))
              : "—";
        const name = then ? pathName(then.pathKey) : item.label;
        return row(dot(p), `${name}${networkTag(then?.network ?? item.network)}`, value);
      })
      .filter(Boolean);
    if (rows.length === 0) return "";
    const head = group.iface ? `<div style="color:${ch.muted};font-size:11px;margin-top:4px">${group.iface}</div>` : "";
    return head + rows.join("");
  });
  let usage = "";
  if (view.value === "both") {
    const sum = trafficAt(idx);
    if (sum) {
      usage = `<div style="color:${ch.muted};font-size:11px;margin-top:4px">${t("$vuetify.networkLatency.traffic")}</div>`
        + row("", t("$vuetify.network.download"), useHumanSpeed(sum.down))
        + row("", t("$vuetify.network.upload"), useHumanSpeed(sum.up));
    }
  }
  return `<div style="opacity:.6;margin-bottom:2px">${at}</div>${quality}${blocks.join("")}${usage}`;
}

function option() {
  const ch = chrome();
  const isLatency = latencyLed.value;
  const c = isLatency ? latency.value! : traffic.value!;
  const both = view.value === "both";
  const series = isLatency ? [...(both ? trafficOverlay() : []), ...latencySeries()] : trafficSeries();
  const speedAxis = both ? overlayTrafficAxis() : null;
  const length = pointCount();
  const axis = isLatency ? null : trafficAxis(trafficStacked.value ? Math.max(c.y_max, stackedTrafficPeak()) : c.y_max);
  const yMax = axis ? axis.max : latencyYMax();
  return {
    animation: false,
    textStyle: { fontFamily: chartFontFamily() },
    grid: { left: isLatency ? GRID_LEFT_LATENCY : GRID_LEFT_TRAFFIC, right: gridRight(), top: GRID_Y, bottom: GRID_Y },
    xAxis: {
      type: "category",
      data: Array.from({ length }, (_, i) => i),
      boundaryGap: false,
      axisLabel: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: [
      {
        type: "value",
        min: 0,
        max: yMax,
        interval: axis ? axis.interval : yMax / 5,
        axisLabel: {
          fontSize: 9,
          color: ch.muted,
          formatter: (v: number) => (axis ? speedAxisLabel(v, axis) : localDigits(v)),
        },
        splitLine: { lineStyle: { type: "dashed", opacity: 0.22 } },
      },
      // Route quality's own scale, never drawn.
      { type: "value", min: 0, max: 100, show: false },
      // Both view: the traffic's speed scale on the right.
      speedAxis
        ? {
            type: "value",
            position: "right",
            min: 0,
            max: speedAxis.max,
            interval: speedAxis.interval,
            axisLabel: { fontSize: 9, color: ch.muted, formatter: (v: number) => speedAxisLabel(v, speedAxis) },
            splitLine: { show: false },
          }
        : { type: "value", show: false },
    ],
    tooltip: {
      trigger: "axis",
      // In the chart's own DOM ECharts re-reads the container style on every
      // update (getComputedStyle); on <body> it never has to.
      appendTo: "body",
      axisPointer: { type: "line" },
      backgroundColor: ch.bg,
      borderColor: ch.border,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: ch.text, fontSize: 12, fontFamily: chartFontFamily() },
      extraCssText: `border-radius:8px;box-shadow:${ch.shadow};pointer-events:none;`,
      transitionDuration: 0,
      confine: true,
      formatter: tooltip,
    },
    series,
  };
}

// Axes/tooltip are rebuilt only when the layout changes; ticks push series data.
let layoutKey = "";
function currentLayoutKey() {
  const c = latencyLed.value ? latency.value : traffic.value;
  const series = legend.value.filter((s) => s.visible).map((s) => s.id);
  // Stacked traffic: the axis follows the summed peak (its rounded top).
  const stackedTop =
    view.value === "traffic" && trafficStacked.value && c
      ? trafficAxis(Math.max(c.y_max, stackedTrafficPeak())).max
      : view.value === "both"
        ? (overlayTrafficAxis()?.max ?? "")
        : "";
  const top = latencyLed.value && c ? latencyYMax() : c?.y_max;
  return [view.value, theme.current.value.dark, formatLocale.value, latinNumbers.value, top, stackedTop, c?.step, pointCount(), ...series].join("|");
}

// A hidden window paints nothing; catch up once it is visible again.
let staleWhileHidden = false;
function onVisibility() {
  if (!document.hidden && staleWhileHidden) {
    staleWhileHidden = false;
    render();
  }
}

function render() {
  if (!chartEl.value || !hasData.value) return;
  if (document.hidden) {
    staleWhileHidden = true;
    return;
  }
  if (!instance) {
    // Dirty-rect leaves the WebView canvas blank until the pointer moves.
    instance = quietChart(echarts.init(chartEl.value, null, { useDirtyRect: false }));
    resizeObserver = new ResizeObserver(() => instance?.resize());
    resizeObserver.observe(chartEl.value);
    layoutKey = "";
    const zr = instance.getZr();
    zr.on("mousemove", (e: { offsetX: number; offsetY: number }) => {
      hovered = true;
      const idx = instance?.convertFromPixel({ xAxisIndex: 0 }, [e.offsetX, e.offsetY]);
      const i = Array.isArray(idx) ? idx[0] : idx;
      emit("hover", typeof i === "number" && i >= 0 && i < pointCount() ? pointTime(Math.round(i)) : null);
    });
    zr.on("globalout", () => {
      hovered = false;
      emit("hover", null);
    });
  }
  const key = currentLayoutKey();
  if (key !== layoutKey) {
    layoutKey = key;
    instance.setOption(option(), { notMerge: true, lazyUpdate: false });
    showCursor();
    return;
  }
  // replaceMerge by id: overlays that emptied out are removed, not left stale.
  instance.setOption(
    { series: latencyLed.value ? [...(view.value === "both" ? trafficOverlay() : []), ...latencySeries()] : trafficSeries() },
    { replaceMerge: ["series"], lazyUpdate: false }
  );
  if (props.cursorAt != null) showCursor();
}
watch(() => props.cursorAt, showCursor);

const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | null = null;
watch(
  () => props.sessionStart > 0,
  (on) => {
    if (clock) clearInterval(clock);
    clock = on ? setInterval(() => (now.value = Date.now()), 1000) : null;
  },
  { immediate: true }
);
onBeforeUnmount(() => clock && clearInterval(clock));

const sessionElapsed = computed(() => {
  if (!props.sessionStart) return "";
  const s = Math.max(0, Math.floor((now.value - props.sessionStart) / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
});

function dispose() {
  resizeObserver?.disconnect();
  resizeObserver = null;
  instance?.dispose();
  instance = null;
}

watch([latency, traffic, view, hidden, shown, () => theme.current.value.dark], () => nextTick(render));
watch(hasData, (has) => !has && dispose());
onMounted(() => {
  document.addEventListener("visibilitychange", onVisibility);
  nextTick(render);
});
onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", onVisibility);
  dispose();
});
</script>

<template>
  <div>
    <div v-if="sessionDivider" class="live-chart__divider" :class="{ 'live-chart__divider--plain': sessionPlain }">
      <span v-if="sessionElapsed" class="live-chart__session text-body-small">
        {{ t("$vuetify.networkLatency.session") }} {{ localDigits(sessionElapsed) }}
      </span>
      <span v-else-if="noSessionText" class="live-chart__session text-body-small">{{ noSessionText }}</span>
      <!-- What the page adds after the session time (a game's loss and
           bursts), in the same text. -->
      <span v-if="$slots['session-end']" class="live-chart__session live-chart__session-end text-body-small">
        <slot name="session-end" />
      </span>
      <span v-if="!sessionPlain" class="live-chart__divider-line" />
    </div>
    <div v-if="!compact" class="live-chart__header mb-3">
      <div class="live-chart__controls">
        <slot name="controls-start" />
        <div v-if="!fixedView" class="chart-view-tabs" role="tablist">
          <button
            v-for="v in (['latency', 'traffic', 'both'] as const)"
            :key="v"
            type="button"
            role="tab"
            class="chart-view-tab"
            :class="{ 'chart-view-tab--active': view === v }"
            :aria-selected="view === v"
            @click="selectView(v)"
          >
            {{ v === "both" ? t("$vuetify.networkLatency.both") : t(`$vuetify.networkLatency.${v}`) }}
          </button>
        </div>
        <span v-if="sessionElapsed && !sessionDivider && !sessionRight" class="live-chart__session text-body-small">
          {{ t("$vuetify.networkLatency.session") }} {{ localDigits(sessionElapsed) }}
        </span>
        <button
          v-if="!hideStats && statsSummary !== ''"
          type="button"
          class="chart-header-legend__toggle live-chart__stats-toggle"
          :aria-expanded="statsOpen"
          @click="toggleStats"
        >
          <template v-if="statsSummary">{{ statsSummary }}</template>
          <template v-else-if="traffic">
            <!-- Live: the latest second, every internet added up. -->
            <v-icon icon="mdi-arrow-down" size="12" />{{ useHumanSpeed(traffic.stats.live_download) }}
            <span class="mx-1"></span>
            <v-icon icon="mdi-arrow-up" size="12" />{{ useHumanSpeed(traffic.stats.live_upload) }}
          </template>
          <v-icon :icon="statsOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
        </button>
      </div>

      <!-- What the page adds before the range pills (a profile's data
           used), then the pills. -->
      <div class="d-flex align-center ga-2">
        <span v-if="sessionElapsed && !sessionDivider && sessionRight" class="live-chart__session text-body-small">
          {{ t("$vuetify.networkLatency.session") }} {{ localDigits(sessionElapsed) }}
        </span>
        <slot name="range-start" />
        <RangeTabs
          v-if="!fixedView || rangeTabs"
          :model-value="range"
          :ranges="OVERVIEW_RANGES"
          @update:model-value="(r: string) => emit('update:range', r)"
        />
      </div>
    </div>

    <v-expand-transition>
    <div v-if="!hideStats && statsOpen && view !== 'traffic' && latency" class="live-chart__stats mb-3">
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.networkLatency.min") }}</div>
        <div class="text-body-medium font-weight-medium">{{ formatMs(latency.stats.min) }}</div>
      </div>
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.networkLatency.max") }}</div>
        <div class="text-body-medium font-weight-medium">{{ formatMs(latency.stats.max) }}</div>
      </div>
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.networkLatency.avg") }}</div>
        <div class="text-body-medium font-weight-medium">{{ formatMs(latency.stats.avg, "—", 1) }}</div>
      </div>
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.networkLatency.loss") }}</div>
        <div class="text-body-medium font-weight-medium">{{ localDigits(`${latency.stats.loss.toFixed(1)}%`) }}</div>
      </div>
    </div>

    <div v-else-if="!hideStats && statsOpen && view === 'traffic' && traffic" class="live-chart__stats mb-3">
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.network.download") }}   {{ t("$vuetify.networkLatency.avg") }}</div>
        <div class="text-body-medium font-weight-medium">{{ useHumanSpeed(traffic.stats.avg_download) }}</div>
      </div>
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.network.download") }}   {{ t("$vuetify.networkLatency.peak") }}</div>
        <div class="text-body-medium font-weight-medium">{{ useHumanSpeed(traffic.stats.peak_download) }}</div>
      </div>
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.network.upload") }}   {{ t("$vuetify.networkLatency.avg") }}</div>
        <div class="text-body-medium font-weight-medium">{{ useHumanSpeed(traffic.stats.avg_upload) }}</div>
      </div>
      <div>
        <div class="text-body-small text-grey">{{ t("$vuetify.network.upload") }}   {{ t("$vuetify.networkLatency.peak") }}</div>
        <div class="text-body-medium font-weight-medium">{{ useHumanSpeed(traffic.stats.peak_upload) }}</div>
      </div>
    </div>
    </v-expand-transition>

    <div v-if="hasData" class="live-chart__plot">
      <div ref="chartEl" :style="{ width: '100%', height: `${props.chartHeight}px` }" />
      <div v-if="pendingBand" class="live-chart__pending" :style="pendingBand" />
    </div>

    <!-- The legend sits under the chart, on the right; footer-start (the
         profile's speed and usage) on the left of its first row. -->
    <div v-if="!compact && hasData" class="live-chart__legend">
      <div class="live-chart__footer">
        <div class="live-chart__footer-start"><slot name="footer-start" /></div>
        <div v-if="legendFoldable" class="chart-header-legend chart-header-legend--bar">
          <button
            v-for="item in actualLegend"
            :key="item.id"
            type="button"
            class="chart-header-legend__item"
            :class="{ 'chart-header-legend__item--hidden': !item.visible }"
            @click="toggle(item.id)"
          >
            <span class="chart-header-legend__dot" :style="{ backgroundColor: item.color }" />
            <span class="chart-header-legend__label">{{ item.label }}</span>
          </button>
          <button type="button" class="chart-header-legend__toggle" :aria-expanded="legendOpen" @click="toggleLegend">
            {{ t("$vuetify.networkLatency.routesLegend", localDigits(routeLegendCount)) }}
            <v-icon :icon="legendOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
          </button>
        </div>
      </div>
        <v-expand-transition>
        <div v-show="!legendFoldable || legendOpen" class="chart-header-legend">
          <div v-for="group in legendGroups.filter((g) => !legendFoldable || g.items.some((i) => !i.actual))" :key="group.iface" class="chart-header-legend__group">
            <span v-if="group.iface" class="chart-header-legend__iface">{{ group.iface }}</span>
            <button
              v-for="item in group.items.filter((i) => !legendFoldable || !i.actual)"
              :key="item.id"
              type="button"
              class="chart-header-legend__item"
              :class="{ 'chart-header-legend__item--hidden': !item.visible }"
              @click="toggle(item.id)"
            >
              <span class="chart-header-legend__dot" :style="{ backgroundColor: item.color }" />
              <span class="chart-header-legend__label">{{ item.label }}</span>
              <span v-if="item.network" class="chart-header-legend__net" :style="{ color: networkColor(item.network) }">
                {{ item.network.toUpperCase() }}
              </span>
            </button>
          </div>
          <span v-if="view !== 'latency'" class="chart-header-legend__key">
            <span class="chart-header-legend__line" />{{ t("$vuetify.network.download") }}
            <span class="chart-header-legend__line chart-header-legend__line--dashed" />{{ t("$vuetify.network.upload") }}
          </span>
        </div>
        </v-expand-transition>
    </div>
  </div>
</template>

<style scoped>
.live-chart__plot {
  position: relative;
}

.live-chart__pending {
  position: absolute;
  pointer-events: none;
  background: rgba(var(--v-theme-on-surface), 0.045);
}

.live-chart__legend {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  margin-top: 8px;
}

/* First legend row: footer-start on the left, the legend bar on the right. */
.live-chart__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  align-self: stretch;
}

.live-chart__footer-start {
  min-width: 0;
}

.live-chart__footer-start:empty {
  display: none;
}

.live-chart__footer > .chart-header-legend--bar {
  margin-inline-start: auto;
}

.live-chart__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.live-chart__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.live-chart__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.live-chart__stats-toggle {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.live-chart__session {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.chart-range-select {
  flex: 0 0 auto;
  width: 64px;
  font-size: 0.75rem;
}

.chart-range-select :deep(.v-field) {
  --v-field-padding-start: 4px;
  --v-field-padding-end: 0;
  font-size: 0.75rem;
}

.chart-range-select :deep(.v-field__input) {
  opacity: 0.85;
  padding-top: 0;
  padding-bottom: 0;
  min-height: 28px;
}

.chart-range-select :deep(.v-field__append-inner) {
  opacity: 0.55;
  padding-top: 0;
}

.chart-view-tabs {
  display: inline-flex;
  gap: 6px;
}

.chart-view-tab {
  cursor: pointer;
  border: 2px solid rgba(var(--v-theme-on-surface), 0.22);
  border-radius: 999px;
  background: transparent;
  padding: 4px 14px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 0.75rem;
  line-height: 1.2;
  transition: background 100ms cubic-bezier(0.2, 0, 0, 1), border-color 100ms cubic-bezier(0.2, 0, 0, 1), color 100ms cubic-bezier(0.2, 0, 0, 1);
}

.live-chart__divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px 0;
}

/* A subtitle over the chart's controls. */
.live-chart__divider--plain {
  margin: 0 0 10px;
}

/* One line box the height of the text, so its middle is the line's. */
.live-chart__divider .live-chart__session {
  line-height: 1;
  display: inline-flex;
  align-items: center;
  position: relative;
  top: 1px;
}

.live-chart__session-end {
  min-width: 0;
}

.live-chart__divider-line {
  flex: 1;
  height: 1px;
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.chart-view-tab--active {
  border-color: rgba(var(--v-theme-on-surface), 0.38);
  background: rgba(var(--v-theme-on-surface), 0.12);
  color: rgba(var(--v-theme-on-surface), 0.92);
  font-weight: 600;
}

.chart-header-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px 14px;
}

.chart-header-legend--bar {
  align-items: center;
}

/* Text button that folds the route legend. */
.chart-header-legend__toggle {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  transition: color 150ms cubic-bezier(0.2, 0, 0, 1);
}

.chart-header-legend__toggle:hover,
.chart-header-legend__toggle:focus-visible {
  color: rgba(var(--v-theme-on-surface), 0.87);
}

.chart-header-legend__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  border: none;
  background: transparent;
  padding: 0;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.chart-header-legend__item--hidden {
  opacity: 0.4;
}

.chart-header-legend__dot {
  border-radius: 50%;
  width: 8px;
  height: 8px;
}

.chart-header-legend__label {
  font-size: 0.72rem;
  white-space: nowrap;
}

/* One adapter's routes together, its name first. */
.chart-header-legend__group {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}

.chart-header-legend__iface {
  font-size: 0.68rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.chart-header-legend__net {
  font-size: 0.6rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

/* Solid: download; dashed: upload (the traffic lines). */
.chart-header-legend__key {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.chart-header-legend__line {
  display: inline-block;
  width: 14px;
  border-top: 2px solid currentColor;
  margin-inline-start: 6px;
}

.chart-header-legend__line--dashed {
  border-top-style: dashed;
}
</style>
