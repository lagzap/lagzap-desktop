<script setup lang="ts">
import { useLocale } from "vuetify";
import { usePlanAccess } from "~/composables/usePlanAccess";
import { ROUTE_LEVELS, useRouteLevel } from "~/composables/useRouteLevel";
import { localDigits } from "~/utils/localeFormat";
import FlagImg from "~/components/common/FlagImg.vue";
import { pingColor } from "~/composables/useNetworkMonitor";
import { NodeFlag } from "~/bindings/github.com/lagzap/zap/data";
import type { RelayRoute } from "~/bindings/github.com/lagzap/zap/data";
import { recentMinPingMsForRelay } from "~/composables/relayPingDisplay";
import { nodeCityGroupKey, useNodeLocationLabel } from "~/composables/useNodeLocationLabel";

/** A full-window fireworks show when the plan goes up: a paid plan where
 * there was none (or a trial), or a higher route level or bigger limits.
 * Renewals, same-level changes and downgrades show nothing. The last plan
 * seen is kept in localStorage, so a first purchase (which restarts the
 * service through the splash) is still noticed, and it shows only once. */

type Seen = { paid: boolean; hops: number; internets: number; routes: number; titles: number };
const SEEN_KEY = "plan-seen";

const { t } = useLocale();
const store = useStore();
const route = useRoute();
const plan = usePlanAccess();
const { levelName } = useRouteLevel();

const open = ref(false);
const upgraded = ref(true);
const planName = ref("");
const level = ref(0);
const internets = ref(0);

function readSeen(): Seen | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}
function writeSeen(seen: Seen) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // storage blocked: shows at most once a run
  }
}

function changed(before: Seen, now: Seen): boolean {
  return (Object.keys(now) as (keyof Seen)[]).some((k) => now[k] !== before[k]);
}

/** Higher somewhere and lower nowhere. */
function raised(before: Seen, now: Seen): boolean {
  if (now.paid && !before.paid) return true;
  if (!now.paid) return false;
  if (now.hops !== before.hops) return now.hops > before.hops;
  const keys = ["internets", "routes", "titles"] as const;
  return keys.some((k) => now[k] > before[k]) && keys.every((k) => now[k] >= before[k]);
}

watch(
  () => [plan.access.value, route.path] as const,
  ([access, path]) => {
    const status = access?.status ?? "loading";
    if (!access || status === "loading" || status === "unavailable" || status === "admin") return;
    // Not over the splash: once the app is showing.
    if (path.startsWith("/start-service")) return;
    const limits = access.limits;
    const now: Seen = {
      paid: status === "active",
      hops: limits?.max_hops ?? 0,
      internets: limits?.max_internets ?? 0,
      routes: limits?.max_routes ?? 0,
      titles: limits?.max_active_titles ?? 0,
    };
    const before = readSeen();
    writeSeen(now);
    if (!before || !changed(before, now)) return;
    upgraded.value = raised(before, now);
    planName.value = access.name || levelName(now.paid ? now.hops : 0);
    level.value = now.paid ? now.hops : 0;
    internets.value = now.internets;
    open.value = true;
  },
  { immediate: true },
);

if (import.meta.dev) {
  const force = (e: KeyboardEvent) => {
    if (!(e.ctrlKey && e.altKey && e.code === "KeyP")) return;
    const limits = plan.access.value?.limits;
    upgraded.value = true;
    level.value = limits?.max_hops || 3;
    planName.value = plan.access.value?.name || levelName(level.value);
    internets.value = limits?.max_internets || 2;
    open.value = true;
  };
  onMounted(() => window.addEventListener("keydown", force));
  onBeforeUnmount(() => window.removeEventListener("keydown", force));
}

const buyable = (l: number) => l > level.value && plan.canUpgrade.value;
function buy(l: number) {
  if (!buyable(l)) return;
  open.value = false;
  plan.openUpgrade({ option: "max_hops", value: l });
}

/** Locations the plan opens now. */
const locations = computed(
  () => Object.values(store.nodes).filter((n) => !plan.nodeLocked(n.id) && plan.access.value?.nodes?.[n.id] !== "hidden").length,
);

/** The fastest cities open to the plan: one chip per city, with the ping the
 * location list shows (the lowest route of the city's relays, from the recent probes). */
const { getLocalizedCityName } = useNodeLocationLabel();
const { routeProbeHistory } = useMonitoringStore();
const ROUTE_VARIANTS = ["ipv4-udp", "ipv4-tcp", "ipv6-udp", "ipv6-tcp"];
function lowestRoute(nodeId: string): { route: RelayRoute; min: number } | null {
  let best: { route: RelayRoute; min: number } | null = null;
  for (const variant of ROUTE_VARIANTS) {
    const route: RelayRoute | undefined = (store.routes || {})[`${nodeId}-${variant}`];
    for (const r of route?.routes ?? []) {
      const l = r?.min_latency;
      if (typeof l === "number" && l > 0 && l < (best?.min ?? Infinity)) best = { route, min: l };
    }
  }
  return best;
}
const fastest = computed(() => {
  const found = new Map<string, { city: string; country: string; min: number; route: RelayRoute }>();
  for (const n of Object.values(store.nodes)) {
    if (!(n.flags & NodeFlag.NodeFlag_NODE_FLAG_RELAY)) continue;
    if (plan.nodeLocked(n.id) || plan.access.value?.nodes?.[n.id] === "hidden") continue;
    const lowest = lowestRoute(n.id);
    const key = nodeCityGroupKey(n);
    const city = getLocalizedCityName(n);
    if (lowest && city && lowest.min < (found.get(key)?.min ?? Infinity)) {
      found.set(key, { city, country: n.country, min: lowest.min, route: lowest.route });
    }
  }
  return [...found.values()]
    .map(({ city, country, route }) => ({
      city,
      country,
      ms: recentMinPingMsForRelay(route.tag, route, routeProbeHistory.value) ?? 0,
    }))
    .filter((item) => item.ms > 0)
    .sort((a, b) => a.ms - b.ms)
    .slice(0, 4);
});

// Fireworks: rockets rise and burst into falling sparks, then fade out.
const canvas = ref<HTMLCanvasElement | null>(null);
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string; rocket?: number };
const COLORS = ["#f3d77a", "#ffb347", "#ffffff", "#7fd1ff", "#ff7a9c"];
let sparks: Spark[] = [];
let frame = 0;
let timers: ReturnType<typeof setTimeout>[] = [];

function burst(x: number, y: number) {
  const color = COLORS[Math.floor(Math.random() * COLORS.length)]!;
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 1.2 + Math.random() * 3.6;
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
  }
}
function launch() {
  const c = canvas.value;
  if (!c) return;
  const x = c.width * (0.12 + Math.random() * 0.76);
  sparks.push({ x, y: c.height, vx: (Math.random() - 0.5) * 0.8, vy: -(7 + Math.random() * 3), life: 1, color: "#fff", rocket: c.height * (0.15 + Math.random() * 0.3) });
}
function draw() {
  const c = canvas.value;
  const ctx = c?.getContext("2d");
  if (!c || !ctx) return;
  ctx.clearRect(0, 0, c.width, c.height);
  sparks = sparks.filter((s) => s.life > 0);
  for (const s of sparks) {
    s.x += s.vx;
    s.y += s.vy;
    if (s.rocket !== undefined) {
      if (s.y <= s.rocket) {
        s.life = 0;
        burst(s.x, s.y);
      }
      ctx.fillStyle = "#fff";
      ctx.fillRect(s.x, s.y, 2, 7);
      continue;
    }
    s.vy += 0.05;
    s.vx *= 0.985;
    s.vy *= 0.985;
    s.life -= 0.011;
    ctx.globalAlpha = Math.max(s.life, 0);
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  frame = requestAnimationFrame(draw);
}
function startShow() {
  const c = canvas.value;
  if (!c) return;
  c.width = c.clientWidth;
  c.height = c.clientHeight;
  sparks = [];
  for (let i = 0; i < 14; i++) timers.push(setTimeout(launch, i * 280));
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
}
function stopShow() {
  timers.forEach(clearTimeout);
  timers = [];
  cancelAnimationFrame(frame);
  sparks = [];
}
watch(open, (isOpen) => (isOpen && upgraded.value ? nextTick(startShow) : stopShow()));
onBeforeUnmount(stopShow);
</script>

<template>
  <Transition name="plan-upgrade">
    <div v-if="open" class="plan-upgrade" role="dialog" aria-modal="true" @click.self="open = false">
      <canvas ref="canvas" class="plan-upgrade__fx" />
      <div class="plan-upgrade__body">
        <div class="plan-upgrade__title">{{ t("$vuetify.plan.upgraded.title", planName) }}</div>
        <div class="plan-upgrade__sub">{{ t(upgraded ? "$vuetify.plan.upgraded.subtitle" : "$vuetify.plan.upgraded.changed") }}</div>
        <div class="plan-upgrade__card">
          <div v-if="locations > 0" class="plan-upgrade__hero">
            <div class="plan-upgrade__big" :style="level > 0 ? { color: `rgb(var(--level-${level}))` } : undefined">{{ localDigits(locations) }}</div>
            <div class="plan-upgrade__caption">{{ level > 0 ? t("$vuetify.plan.upgraded.locationsWith", levelName(level)) : t("$vuetify.plan.upgraded.locationsFree") }}</div>
            <div v-if="fastest.length" class="plan-upgrade__chips">
              <span v-for="f in fastest" :key="f.city" class="plan-upgrade__pill">
                <FlagImg v-if="f.country" :country="f.country" :height="14" />
                <b>{{ f.city }}</b>
                <span class="plan-upgrade__ping" :style="{ color: `rgb(var(--v-theme-${pingColor(f.ms)}))` }">{{ localDigits(Math.round(f.ms)) }}ms</span>
              </span>
              <span class="plan-upgrade__pill plan-upgrade__more">{{ t("$vuetify.plan.upgraded.andMore") }}</span>
            </div>
          </div>
          <div v-if="internets > 1" class="plan-upgrade__caption plan-upgrade__internets">
            {{ t("$vuetify.plan.upgraded.internets", localDigits(internets)) }}
          </div>
          <div class="plan-upgrade__levels">
            <div class="plan-upgrade__caption">{{ level > 0 ? t("$vuetify.plan.upgraded.routeLevel", levelName(level)) : levelName(0) }}</div>
            <div class="plan-upgrade__steps">
              <div
                v-for="l in ROUTE_LEVELS"
                :key="l"
                :class="[`l${l}`, { on: l <= level, cur: l === level, buy: buyable(l) }]"
                :role="buyable(l) ? 'button' : undefined"
                :tabindex="buyable(l) ? 0 : undefined"
                @click="buy(l)"
                @keydown.enter="buy(l)"
              >
                <span class="plan-upgrade__bar" />
                <span class="plan-upgrade__name">{{ levelName(l) }}</span>
              </div>
            </div>
          </div>
          <v-btn class="mt-3" color="green" variant="flat" rounded="pill" block @click="open = false">
            {{ t("$vuetify.plan.upgraded.start") }}
          </v-btn>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.plan-upgrade {
  --level-1: var(--v-theme-success);
  --level-2: var(--v-theme-info);
  --level-3: 179, 136, 255;
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.62);
}
.plan-upgrade__fx {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.plan-upgrade__body {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: plan-upgrade-rise 500ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
}
.plan-upgrade__title {
  font-size: 40px;
  font-weight: 600;
  color: #fff;
  text-align: center;
}
.plan-upgrade__sub {
  margin: 4px 0 20px;
  font-size: 15px;
  color: #f3d77a;
}
.plan-upgrade__card {
  width: 340px;
  padding: 14px 18px 16px;
  border-radius: 24px;
  background: rgb(var(--v-theme-surface));
  animation: plan-upgrade-rise 500ms 350ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
}
.plan-upgrade__caption {
  font-size: 13px;
  opacity: 0.7;
}
.plan-upgrade__steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 8px;
}
.plan-upgrade__steps > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.plan-upgrade__steps .l1 {
  --c: var(--v-theme-success);
}
.plan-upgrade__steps .l2 {
  --c: var(--v-theme-info);
}
.plan-upgrade__steps .l3 {
  --c: 179, 136, 255;
}
.plan-upgrade__bar {
  height: 6px;
  border-radius: 3px;
  background: rgba(var(--c), 0.25);
}
.plan-upgrade__steps .on .plan-upgrade__bar {
  background: rgb(var(--c));
}
.plan-upgrade__name {
  font-size: 12px;
  text-align: center;
  opacity: 0.6;
}
.plan-upgrade__steps .cur .plan-upgrade__name {
  opacity: 1;
  font-weight: 500;
}
.plan-upgrade__steps .buy {
  cursor: pointer;
}
.plan-upgrade__steps .buy:hover .plan-upgrade__bar,
.plan-upgrade__steps .buy:focus-visible .plan-upgrade__bar {
  background: rgba(var(--c), 0.5);
}
.plan-upgrade__hero {
  text-align: center;
}
.plan-upgrade__levels {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.plan-upgrade__pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 13px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.plan-upgrade__more {
  opacity: 0.6;
}
.plan-upgrade__ping {
  font-weight: 500;
}
.plan-upgrade__big {
  font-size: 44px;
  font-weight: 500;
  line-height: 1;
}
.plan-upgrade__chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 12px;
}
.plan-upgrade__internets {
  margin-top: 10px;
  text-align: center;
}
@keyframes plan-upgrade-rise {
  from {
    opacity: 0;
    transform: translateY(28px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.plan-upgrade-enter-active,
.plan-upgrade-leave-active {
  transition: opacity 350ms cubic-bezier(0.2, 0, 0, 1);
}
.plan-upgrade-enter-from,
.plan-upgrade-leave-to {
  opacity: 0;
}
</style>
