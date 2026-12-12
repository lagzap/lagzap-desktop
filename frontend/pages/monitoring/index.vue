<script setup lang="ts">
import { useLocale } from "vuetify";
import { System } from "@wailsio/runtime";
import FlagImg from "~/components/common/FlagImg.vue";
import { GetDNSRelays } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { useOptimize } from "~/composables/useOptimize";
import type { DNSRelayChoice } from "~/bindings/github.com/lagzap/lagzap/adapter/models";
import type { RouteAccuracySetting } from "~/composables/useSettings";
import Container from "~/components/layout/Container.vue";
import MultiInternetAdapterCard from "~/components/network/multi/MultiInternetAdapterCard.vue";
import NetworkSummaryCard from "~/components/network/monitor/NetworkSummaryCard.vue";
import Routing from "~/components/settings/Routing.vue";
import RouteLevelLock from "~/components/plan/RouteLevelLock.vue";
import ServerDirectory from "~/components/network/servers/ServerDirectory.vue";
import HelpTip from "~/components/settings/HelpTip.vue";
import ChipChoice from "~/components/common/ChipChoice.vue";
import OptionRow from "~/components/common/OptionRow.vue";
import { localDigits } from "~/utils/localeFormat";
import { useLocalStorage } from "@vueuse/core";
import { splitRouteCap, routeStepMax, roomFor } from "~/composables/routeCountUtils";
import { useNetworkAdapterSettings } from "~/composables/useNetworkAdapterSettings";
import { pingColor, useNetworkMonitor } from "~/composables/useNetworkMonitor";
import {
  INTERNET_PING_TARGET_BEST,
  INTERNET_PING_TARGET_CUSTOM,
  INTERNET_PING_TARGETS,
  customPingAddress,
  customPingTarget,
  internetPingTargetLabel,
  parseCustomPingAddress,
  type InternetPingTargetId,
} from "~/composables/internetPingTargets";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** The Internet page: how every internet is doing (summary, one card per
 * adapter, LagZap servers) and how LagZap uses them (the default one, the
 * ones joined together for Multi Internet, backups, routes and DNS). */
const { t } = useLocale();
const {
  defaultInterfaceOverride,
  defaultInterface,
  interfaces,
  multiInternet,
  backupInterfaces,
  loadBalance,
  isMetered,
  setMetered,
  globalTcpRoutes,
  globalUdpRoutes,
  resolvedGlobalTcp,
  resolvedGlobalUdp,
  getInterfaceRouteOverride,
  setGlobalTcp,
  setGlobalUdp,
  setInterfaceTcp,
  setInterfaceUdp,
} = useNetworkAdapterSettings();
const {
  settings,
  setRelayTransportFallback,
  setPreferredTransport,
  setVirtualAdapter,
  setAdapterOrder,
  setDnsRelay,
  setInternetPingTarget,
  setRouteAccuracy,
} = useSettings();
/** What each adapter pings to check its internet; Best ping picks per adapter. */
const internetPingTargetItems = computed(() => [
  { value: INTERNET_PING_TARGET_BEST, title: internetPingTargetLabel(INTERNET_PING_TARGET_BEST, t) },
  ...INTERNET_PING_TARGETS.map((item) => ({ value: item.id, title: internetPingTargetLabel(item.id, t) })),
  {
    value: INTERNET_PING_TARGET_CUSTOM,
    title: customPingAddress(settings.value.internetPingTarget)
      ? internetPingTargetLabel(settings.value.internetPingTarget!, t)
      : t("$vuetify.settings.route.internetPingTarget.presets.custom"),
  },
]);
/** Custom IP: the field shows while Custom is picked, and a valid address
 * becomes the target when the user presses Enter or leaves the field. */
const customPingPicked = ref(!!customPingAddress(settings.value.internetPingTarget));
const customPingInput = ref(customPingAddress(settings.value.internetPingTarget));
const customPingError = ref(false);
const internetPingSelectValue = computed(() =>
  customPingPicked.value ? INTERNET_PING_TARGET_CUSTOM : settings.value.internetPingTarget,
);
watch(
  () => settings.value.internetPingTarget,
  (id) => {
    const addr = customPingAddress(id);
    if (addr) {
      customPingPicked.value = true;
      customPingInput.value = addr;
    }
  },
);
function pickInternetPingTarget(v: string) {
  if (v === INTERNET_PING_TARGET_CUSTOM) {
    customPingPicked.value = true;
    customPingError.value = false;
    if (customPingInput.value) applyCustomPing();
    return;
  }
  customPingPicked.value = false;
  void setInternetPingTarget(v as InternetPingTargetId);
}
function applyCustomPing() {
  const addr = parseCustomPingAddress(customPingInput.value);
  customPingError.value = !addr && customPingInput.value.trim() !== "";
  if (!addr) return;
  customPingInput.value = addr;
  if (settings.value.internetPingTarget !== customPingTarget(addr)) {
    void setInternetPingTarget(customPingTarget(addr));
  }
}
/** Preferred Transport Protocol: Auto, TCP or UDP for prevent-disconnect apps. */
const transportChoices = computed(() =>
  (["auto", "tcp", "udp"] as const).map((v) => ({ value: v, title: t(`$vuetify.settings.route.transport.${v}`) })),
);
// How deep route analysis goes. The Basic route level stops at Medium (Go
// enforces it too); Advanced and up unlock High.
const ACCURACY_ORDER: RouteAccuracySetting[] = ["veryLow", "low", "medium", "high"];
const basicRouteLevel = computed(() => plan.basicRouteLevel.value);
const accuracyAllowed = (value: RouteAccuracySetting) =>
  !basicRouteLevel.value || ACCURACY_ORDER.indexOf(value) <= ACCURACY_ORDER.indexOf("medium");
const accuracyStep = computed(() => {
  const value = settings.value.routeAccuracy ?? "low";
  return ACCURACY_ORDER.indexOf(accuracyAllowed(value) ? value : "medium");
});
const accuracyTicks = computed(() =>
  Object.fromEntries(ACCURACY_ORDER.map((value, step) => [step, t(`$vuetify.settings.route.accuracy.${value}`)])),
);
/** A step the route level doesn't allow snaps back and offers the upgrade. */
const accuracyResets = ref(0);
function setAccuracyStep(step: number) {
  const value = ACCURACY_ORDER[step];
  if (!value || step === accuracyStep.value) return;
  if (!accuracyAllowed(value)) {
    accuracyResets.value++;
    plan.openUpgrade({ option: "max_hops", value: 2 });
    return;
  }
  void setRouteAccuracy(value);
}
const { monitor, colorOf, scale } = useNetworkMonitor();
/** The moment any adapter's ping chart is hovered: every card shows it. */
const pingHoverAt = ref<number | null>(null);

const names = computed(() => interfaces.value.map((iface) => iface.Name).filter(Boolean));
/** Until the first numbers come: placeholders in the cards' shapes. If none
 * come for a while (the service stopped), the page shows what it has. */
const waited = ref(false);
onMounted(() => setTimeout(() => (waited.value = true), 4000));
const loading = computed(() => !monitor.value && !waited.value);

function openInterface(name: string) {
  navigateTo({ name: "monitoring-iface", params: { iface: name } });
}

// The plan caps how many internets work together: Go uses the first ones in
// this page's order. Without an active plan none joins Multi Internet or
// backups, and route counts stop at the plan's.
const store = useStore();
const contentReady = useDeferredRender();
const plan = usePlanAccess();
const maxInternets = computed(() => plan.limits.value?.max_internets ?? 0);
const planCapsInternets = computed(() => maxInternets.value > 0 && names.value.length > maxInternets.value);
/** The adapter at this place in the order is outside the plan. */
const planLocked = (index: number) =>
  store.planBlocked || (maxInternets.value > 0 && index >= maxInternets.value);
const monitorOf = (name: string) => monitor.value?.interfaces?.find((iface) => iface.name === name);
const effectiveDefault = computed(() => defaultInterfaceOverride.value ?? defaultInterface.value);

// Each adapter's route counts live on its card; empty means the page default.
function routesOf(name: string) {
  if (!multiInternet.has(name)) return null;
  const own = getInterfaceRouteOverride(name);
  return { ...own, tcpDefault: resolvedGlobalTcp.value, udpDefault: resolvedGlobalUdp.value };
}

// Card order is the failover order: Default first, then the order the user
// dragged the cards into (backups take over in it). Adapters not ordered yet
// keep the system order at the end.
const orderedNames = computed(() => {
  const rank = new Map((settings.value.adapterOrder ?? []).map((name, i) => [name, i]));
  const pos = (name: string) => rank.get(name) ?? rank.size;
  const list = [...names.value].sort((a, b) => pos(a) - pos(b));
  const def = effectiveDefault.value;
  return def && list.includes(def) ? [def, ...list.filter((n) => n !== def)] : list;
});

function commitOrder(next: string[]) {
  // Whatever lands first is the Default.
  if (next[0] && next[0] !== effectiveDefault.value) {
    defaultInterfaceOverride.value = next[0];
  }
  void setAdapterOrder(next);
}

function setDefault(name: string, on: boolean) {
  defaultInterfaceOverride.value = on ? name : null;
  if (on) commitOrder([name, ...orderedNames.value.filter((n) => n !== name)]);
}

// Drag from the grip only, so chips and route inputs keep working. Pointer
// events, not HTML drag and drop: the app's WebView does not deliver the
// latter reliably. The card follows the pointer; on drop the cards slide
// into their new places (FLIP), the dropped one from where it was let go.
// More settings open on every card at once, so cards in a row stay level.
const cardsExpanded = ref(false);

const dragging = ref<string | null>(null);
const dropTarget = ref<string | null>(null);
let dragEl: HTMLElement | null = null;
let dragStart = { x: 0, y: 0 };

function slotEl(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.adapter-slot[data-adapter="${CSS.escape(name)}"]`);
}

/** The card under the pointer, the dragged one left out. */
function slotUnder(x: number, y: number): string | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const slot = el.closest<HTMLElement>("[data-adapter]");
    if (slot && slot.dataset.adapter !== dragging.value) return slot.dataset.adapter ?? null;
  }
  return null;
}

function onGripDown(name: string, event: PointerEvent) {
  if (event.button !== 0) return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  dragging.value = name;
  dropTarget.value = null;
  dragEl = slotEl(name);
  dragStart = { x: event.clientX, y: event.clientY };
  document.body.classList.add("adapter-dragging");
}

function onGripMove(event: PointerEvent) {
  if (!dragging.value || !dragEl) return;
  const dx = event.clientX - dragStart.x;
  const dy = event.clientY - dragStart.y;
  dragEl.style.transform = `translate(${dx}px, ${dy}px) scale(1.02)`;
  dropTarget.value = slotUnder(event.clientX, event.clientY);
}

async function onGripUp() {
  const el = dragEl;
  const from = orderedNames.value.indexOf(dragging.value ?? "");
  const to = orderedNames.value.indexOf(dropTarget.value ?? "");
  // Where every card is drawn now, the dragged one where it was let go.
  const before = new Map(orderedNames.value.map((n) => [n, slotEl(n)?.getBoundingClientRect()]));
  onDragEnd();
  if (el) el.style.transform = "";
  if (from >= 0 && to >= 0 && from !== to) {
    const next = [...orderedNames.value];
    next.splice(to, 0, ...next.splice(from, 1));
    commitOrder(next);
    await nextTick();
  }
  slideFrom(before);
}

/** Moves each card from its old rect to where it is now. */
function slideFrom(before: Map<string, DOMRect | undefined>) {
  for (const [name, old] of before) {
    const el = slotEl(name);
    if (!el || !old) continue;
    const now = el.getBoundingClientRect();
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    if (!dx && !dy) continue;
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    void el.offsetWidth;
    el.style.transition = "transform 0.22s cubic-bezier(0.2, 0, 0, 1)";
    el.style.transform = "";
    el.addEventListener("transitionend", () => (el.style.transition = ""), { once: true });
  }
}

function onDragEnd() {
  dragging.value = dropTarget.value = null;
  dragEl = null;
  document.body.classList.remove("adapter-dragging");
}
onUnmounted(onDragEnd);

// Capture mode is a Windows choice: NDIS by default, the virtual adapter
// (TUN) on request. Elsewhere the TUN is the only mode.
const isWindows = System.IsWindows();
const virtualAdapterBusy = ref(false);
const virtualAdapterError = ref("");
// The virtual adapter is paused for now: it can be turned off, not on.
const virtualAdapterPaused = true;
const modeDisabled = (virtual: boolean) => virtualAdapterPaused && virtual;
async function toggleVirtualAdapter(on: boolean) {
  if (virtualAdapterBusy.value || (settings.value.virtualAdapter === true) === on || modeDisabled(on)) return;
  virtualAdapterBusy.value = true;
  virtualAdapterError.value = "";
  try {
    await setVirtualAdapter(on);
  } catch {
    virtualAdapterError.value = t("$vuetify.settings.multiInternetPage.virtualAdapterFailed");
  } finally {
    virtualAdapterBusy.value = false;
  }
}

const mi = (key: string) => t(`$vuetify.settings.multiInternetPage.${key}`);
const captureModes = computed(() => [
  {
    virtual: false,
    icon: "mdi-ethernet",
    title: mi("captureStandard"),
    badge: mi("captureRecommended"),
    summary: mi("captureStandardSummary"),
    pros: [mi("captureStandardPro1"), mi("captureStandardPro2"), mi("captureStandardPro3"), mi("captureStandardPro4")],
    cons: [mi("captureStandardCon1")],
  },
  {
    virtual: true,
    icon: "mdi-lan-connect",
    title: mi("captureVirtual"),
    badge: virtualAdapterPaused ? mi("captureVirtualPaused") : "",
    summary: mi("captureVirtualSummary"),
    pros: [mi("captureVirtualPro1"), mi("captureVirtualPro2")],
    cons: [mi("captureVirtualCon4"), mi("captureVirtualCon1"), mi("captureVirtualCon2"), mi("captureVirtualCon3")],
  },
]);
const virtualOn = computed(() => settings.value.virtualAdapter === true);

// How each kind of traffic uses the internets: one choice per row, set on the
// shared pools (every adapter for Multi Internet, the backups, load balancing).
const poolsLocked = computed(() => store.planBlocked || planCapsInternets.value);
type RealtimeMode = "all" | "standby" | "default";
type DownloadMode = "split" | "default";
const realtimeMode = computed<RealtimeMode>(() =>
  multiInternet.auto.value ? "all" : backupInterfaces.auto.value ? "standby" : "default",
);
const downloadMode = computed<DownloadMode>(() => (loadBalance.auto.value ? "split" : "default"));
function setRealtimeMode(mode: RealtimeMode) {
  if (poolsLocked.value) return;
  multiInternet.auto.value = mode === "all";
  backupInterfaces.auto.value = mode === "standby";
}
function setDownloadMode(mode: DownloadMode) {
  if (poolsLocked.value) return;
  loadBalance.auto.value = mode === "split";
}
type TrafficOption = { value: string; title: string; hint: string; icon: string };
const realtimeItems = computed<TrafficOption[]>(() => [
  { value: "all", title: mi("realtimeAll"), hint: mi("realtimeAllHint"), icon: "mdi-call-split" },
  { value: "standby", title: mi("realtimeStandby"), hint: mi("realtimeStandbyHint"), icon: "mdi-swap-horizontal" },
  { value: "default", title: mi("realtimeDefault"), hint: mi("realtimeDefaultHint"), icon: "mdi-circle-small" },
]);
const downloadItems = computed<TrafficOption[]>(() => [
  { value: "split", title: mi("downloadSplit"), hint: mi("downloadSplitHint"), icon: "mdi-arrow-split-vertical" },
  { value: "default", title: mi("downloadDefault"), hint: mi("downloadDefaultHint"), icon: "mdi-circle-small" },
]);
/** One row per kind of traffic, each choice a tile with what it does. */
/** With one internet (one adapter, or a plan that allows one) every row is
 * its Main internet only option, locked. */
const oneInternet = computed(() => names.value.length === 1 || maxInternets.value === 1);
function shownTraffic(value: string) {
  return oneInternet.value ? "default" : value;
}
/** A choice the plan keeps from the user (not merely one adapter): a lock
 * that opens the plans. */
const trafficPlanLocked = computed(() => poolsLocked.value || maxInternets.value === 1);
function pickTraffic(row: { value: string; set: (v: string) => void }, value: string) {
  if (shownTraffic(row.value) === value) return;
  if (trafficPlanLocked.value) {
    plan.openUpgrade({ option: "max_internets", value: 2 });
    return;
  }
  row.set(value);
}
const trafficRows = computed(() => [
  {
    key: "realtime",
    title: mi("realtimeTitle"),
    hint: mi("realtimeHint"),
    value: realtimeMode.value as string,
    items: realtimeItems.value,
    set: (v: string) => setRealtimeMode(v as RealtimeMode),
  },
  {
    key: "download",
    title: mi("downloadTitle"),
    hint: mi("downloadHint"),
    value: downloadMode.value as string,
    items: downloadItems.value,
    set: (v: string) => setDownloadMode(v as DownloadMode),
  },
]);
// The LagZap server DNS lookups go through: Automatic or one the user picks.
// The list is read again each time it opens, so its pings stay current.
const { getNodeLabel } = useNodeLocationLabel();
const dnsRelays = ref<DNSRelayChoice[]>([]);
async function loadDnsRelays() {
  try {
    dnsRelays.value = (await GetDNSRelays()) ?? [];
  } catch {
    dnsRelays.value = [];
  }
}
onMounted(loadDnsRelays);
const dnsRelayItems = computed(() => {
  const chosen = settings.value.dnsRelay ?? "";
  const items = dnsRelays.value.map((relay) => ({
    value: relay.id,
    title: getNodeLabel(relay.id) || relay.name,
    country: relay.country,
    subtitle: relay.available ? "" : mi("dnsRelayNoRoute"),
    latency: relay.available ? Math.round(relay.latency) : 0,
  }));
  if (chosen && !items.some((item) => item.value === chosen)) {
    items.push({
      value: chosen,
      title: getNodeLabel(chosen) || chosen,
      country: "",
      subtitle: mi("dnsRelayNoRoute"),
      latency: 0,
    });
  }
  return [{ value: "", title: mi("dnsRelayAuto"), country: "", subtitle: mi("dnsRelayAutoHint"), latency: 0 }, ...items];
});
/** Ping colour by the same bands Go grades internet pings with. */

/** Optimize, its one-minute cooldown and label (shared with the sidebar). */
const { optimize, cooldownLeft, optimizeLabel } = useOptimize();

// The traffic and settings panels: Settings starts open, traffic closed; the
// choice is kept.
const sectionOpen = useLocalStorage("lz.internetRouting.sections", { traffic: false, settings: true }, { mergeDefaults: true });

// Routes per adapter: a stepper per transport; empty means the default.
/** TCP and UDP share the plan's route limit (0: none). */
const planRouteCap = computed(() => plan.limits.value?.max_routes ?? 0);
const globalSplit = computed(() => splitRouteCap(resolvedGlobalTcp.value, resolvedGlobalUdp.value, planRouteCap.value));
const routeSteppers = computed(() => [
  {
    key: "tcp",
    label: mi("tcp"),
    hint: mi("routesTcpHint"),
    custom: globalTcpRoutes.value,
    value: globalSplit.value.tcp,
    max: routeStepMax(planRouteCap.value),
    set: (v: number | null) => {
      const udp = roomFor(v, globalSplit.value.udp, planRouteCap.value);
      if (udp !== null) setGlobalUdp(udp);
      setGlobalTcp(v);
    },
  },
  {
    key: "udp",
    label: mi("udp"),
    hint: mi("routesUdpHint"),
    custom: globalUdpRoutes.value,
    value: globalSplit.value.udp,
    max: routeStepMax(planRouteCap.value),
    set: (v: number | null) => {
      const tcp = roomFor(v, globalSplit.value.tcp, planRouteCap.value);
      if (tcp !== null) setGlobalTcp(tcp);
      setGlobalUdp(v);
    },
  },
]);
</script>

<template>
  <div>
    <Container>
      <template #header>
        <v-app-bar-title class="text-subtitle-1">
          {{ t("$vuetify.navigation.monitoring") }}
          <HelpTip class="ms-1" :text="mi('description')" />
        </v-app-bar-title>
      </template>

      <template #toolbar>
        <v-btn
          variant="text"
          prepend-icon="mdi-speedometer"
          class="text-none me-1"
          :to="{ name: 'bandwidth-control' }"
        >
          {{ t("$vuetify.navigation.bandwidthControl") }}
        </v-btn>
      </template>

      <!-- The page renders a frame later: its place holds a skeleton meanwhile. -->
      <div v-if="!contentReady" class="pa-4">
        <v-skeleton-loader type="heading, card, list-item-two-line@3" class="monitoring-skeleton" />
      </div>
      <div v-else class="multi-internet pa-4 pb-16">
        <NetworkSummaryCard
          class="mb-6"
          :loading="loading">
          <template #action>
            <v-btn
              prepend-icon="mdi-fire"
              size="large"
              color="on-surface"
              variant="tonal"
              :loading="store.optimizing"
              :disabled="cooldownLeft > 0 && !store.optimizing"
              :text="optimizeLabel"
              @click="optimize()"
            />
          </template>
        </NetworkSummaryCard>
        <v-alert
          v-if="planCapsInternets"
          type="info"
          variant="tonal"
          density="compact"
          class="mb-4"
          :text="maxInternets === 1
            ? t('$vuetify.settings.multiInternetPage.planOneInternet')
            : t('$vuetify.settings.multiInternetPage.planInternets', localDigits(maxInternets))"
        />

        <div
          v-if="loading"
          class="multi-internet__grid"
          :class="{ 'multi-internet__grid--single': names.length === 1 }"
          aria-busy="true">
          <div
            v-for="i in names.length || 2"
            :key="i"
            class="adapter-skel">
            <div class="d-flex align-center ga-2">
              <span
                class="lz-skel"
                style="width: 20px; height: 20px" />
              <span
                class="lz-skel"
                style="width: 90px; height: 16px" />
              <v-spacer />
              <span
                class="lz-skel lz-skel--round"
                style="width: 34px; height: 34px" />
            </div>
            <div class="d-flex align-end justify-space-between">
              <div class="d-flex flex-column ga-2">
                <span
                  class="lz-skel"
                  style="width: 64px; height: 24px" />
                <span
                  class="lz-skel"
                  style="width: 80px; height: 10px" />
              </div>
              <span
                class="lz-skel"
                style="width: 48px; height: 10px" />
            </div>
            <span
              class="lz-skel"
              style="height: 36px" />
            <div class="d-flex ga-6">
              <span
                class="lz-skel"
                style="width: 80px; height: 12px" />
              <span
                class="lz-skel"
                style="width: 80px; height: 12px" />
            </div>
            <span
              class="lz-skel"
              style="height: 20px" />
          </div>
        </div>
        <div
          v-else-if="names.length"
          class="multi-internet__grid"
          :class="{ 'multi-internet__grid--single': names.length === 1 }">
          <div
            v-for="(name, index) in orderedNames"
            :key="name"
            class="adapter-slot"
            :class="{
              'adapter-slot--dragging': dragging === name,
              'adapter-slot--drop': dropTarget === name && dragging !== name,
            }"
            :data-adapter="name"
          >
            <v-tooltip
              v-if="orderedNames.length > 1"
              location="top"
              :text="mi('orderTip')"
              open-delay="400">
              <template #activator="{ props: tip }">
                <div
                  v-bind="tip"
                  class="adapter-slot__grip"
                  role="button"
                  :aria-label="mi('orderTip')"
                  @pointerdown="onGripDown(name, $event)"
                  @pointermove="onGripMove"
                  @pointerup="onGripUp"
                  @pointercancel="onDragEnd"
                >
                  <v-icon icon="mdi-drag" size="16" />
                  <span class="adapter-slot__rank">{{ localDigits(index + 1) }}</span>
                </div>
              </template>
            </v-tooltip>
            <MultiInternetAdapterCard
              v-model:expanded="cardsExpanded"
              :name="name"
              :monitor="monitorOf(name)"
              :ping-y-max="scale.ping"
              :traffic-y-max="scale.traffic"
              :hover-at="pingHoverAt"
              @hover="pingHoverAt = $event"
              :color="colorOf(name)"
              :is-default="name === effectiveDefault"
              :default-pinned="defaultInterfaceOverride === name"
              :in-multi="multiInternet.has(name)"
              :can-leave-multi="multiInternet.canRemove(name)"
              :in-backup="backupInterfaces.has(name)"
              :can-leave-backup="backupInterfaces.canRemove(name)"
              :in-load-balance="loadBalance.has(name)"
              :can-leave-load-balance="loadBalance.canRemove(name)"
              :metered="isMetered(name)"
              :routes="routesOf(name)"
              :plan-locked="planLocked(index)"
              :unlock-internets="index + 1"
              :route-cap="planRouteCap"
              :single="orderedNames.length === 1"
              @set-default="setDefault(name, $event)"
              @set-multi="multiInternet.toggle(name, $event)"
              @set-backup="backupInterfaces.toggle(name, $event)"
              @set-load-balance="loadBalance.toggle(name, $event)"
              @set-metered="setMetered(name, $event)"
              @set-tcp="setInterfaceTcp(name, $event)"
              @set-udp="setInterfaceUdp(name, $event)"
              @open="openInterface(name)"
            />
          </div>
        </div>
        <div v-else class="text-body-2 text-medium-emphasis py-6 text-center">
          {{ t("$vuetify.networkLatency.monitor.noInterfaces") }}
        </div>

        <v-expansion-panels
          :model-value="sectionOpen.traffic ? 0 : null"
          flat
          class="mi-more mt-8"
          @update:model-value="sectionOpen.traffic = $event === 0">
          <v-expansion-panel>
            <v-expansion-panel-title>
              <span class="text-subtitle-2 me-2">
                {{ mi("trafficTitle") }}
              </span>
              <HelpTip
                :text="mi('trafficDescription')"
                @click.stop />
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <div class="mi-panel-body traffic-panel">
                <v-alert
                  v-if="names.length === 1"
                  type="info"
                  variant="tonal"
                  density="compact"
                  :text="t('$vuetify.settings.multiInternetPage.singleNote')"
                />
                <template v-for="(row, i) in trafficRows" :key="row.key">
                  <v-divider v-if="i" />
                  <div>
                    <div class="text-body-2 font-weight-medium">{{ row.title }}</div>
                    <div class="text-caption text-medium-emphasis">{{ row.hint }}</div>
                    <div
                      class="traffic-tiles"
                      role="radiogroup"
                      :aria-label="row.title"
                      :style="{ '--cols': row.items.length }">
                      <button
                        v-for="item in row.items"
                        :key="item.value"
                        type="button"
                        role="radio"
                        class="traffic-tile"
                        :class="{
                          'traffic-tile--on': shownTraffic(row.value) === item.value,
                          'traffic-tile--locked': trafficPlanLocked && shownTraffic(row.value) !== item.value,
                        }"
                        :aria-checked="shownTraffic(row.value) === item.value"
                        :disabled="!trafficPlanLocked && oneInternet"
                        @click="pickTraffic(row, item.value)"
                      >
                        <v-icon
                          :icon="trafficPlanLocked && shownTraffic(row.value) !== item.value ? 'mdi-lock' : item.icon"
                          size="20"
                          class="traffic-tile__icon" />
                        <span class="traffic-tile__text">
                          <span class="text-body-2 font-weight-medium">{{ item.title }}</span>
                          <span class="text-caption text-medium-emphasis">{{ item.hint }}</span>
                        </span>
                      </button>
                    </div>
                  </div>
                </template>
              </div>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <!-- Settings: the routes every Multi Internet card uses unless it
             sets its own, and whether every adapter is in each pool. -->
        <v-expansion-panels
          :model-value="sectionOpen.settings ? 0 : null"
          flat
          class="mi-more mt-3"
          @update:model-value="sectionOpen.settings = $event === 0">
          <v-expansion-panel>
            <v-expansion-panel-title>
              <span class="text-subtitle-2 me-2">
                {{ mi("settingsTitle") }}
              </span>
              <HelpTip
                :text="mi('routesDescription')"
                @click.stop />
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <div class="mi-panel-body">
                <div class="mi-routes">
                  <div v-for="step in routeSteppers" :key="step.key" class="mi-route">
                    <div class="mi-route__text">
                      <div class="d-flex align-center ga-2">
                        <span class="text-body-2 font-weight-medium">{{ step.label }}</span>
                        <v-chip v-if="step.custom === null" size="x-small" variant="tonal">
                          {{ mi("routesAuto") }}
                        </v-chip>
                        <v-btn
                          v-else
                          v-tooltip="mi('routesReset')"
                          icon="mdi-restore"
                          size="x-small"
                          variant="text"
                          density="comfortable"
                          :aria-label="mi('routesReset')"
                          :disabled="store.planBlocked"
                          @click="step.set(null)"
                        />
                      </div>
                      <div class="text-caption text-medium-emphasis">{{ step.hint }}</div>
                    </div>
                    <div class="mi-stepper" :class="{ 'mi-stepper--disabled': store.planBlocked }">
                      <span class="mi-stepper__value lz-num">{{ localDigits(step.value) }}</span>
                      <v-number-input
                        :model-value="step.value"
                        :min="0"
                        :max="step.max"
                        :disabled="store.planBlocked"
                        :aria-label="step.label"
                        variant="outlined"
                        hide-details
                        hide-input
                        @update:model-value="(v: number | null) => v != null && v !== step.value && step.set(v)"
                      />
                    </div>
                  </div>
                </div>
                <v-divider />
                <OptionRow
                  :label="t('$vuetify.settings.route.routeOptimizationAccuracy')"
                  :hint="t('$vuetify.settings.route.routeOptimizationAccuracyHint')">
                  <v-slider
                    :key="accuracyResets"
                    :model-value="accuracyStep"
                    :min="0"
                    :max="3"
                    :step="1"
                    :ticks="accuracyTicks"
                    show-ticks="always"
                    tick-size="3"
                    track-size="2"
                    thumb-size="14"
                    color="on-surface"
                    hide-details
                    density="compact"
                    class="depth-slider"
                    :aria-label="t('$vuetify.settings.route.accuracy.label')"
                    @update:model-value="(v: number) => setAccuracyStep(Math.round(v))"
                  >
                    <template #tick-label="{ tick }">
                      <span class="d-inline-flex align-center ga-1">
                        {{ tick.label }}
                        <v-icon
                          v-if="!accuracyAllowed(ACCURACY_ORDER[tick.value]!)"
                          icon="mdi-lock"
                          size="11" />
                      </span>
                    </template>
                  </v-slider>
                </OptionRow>
                <v-divider />
                <OptionRow
                  :label="t('$vuetify.settings.route.transportFallback')"
                  :hint="t('$vuetify.settings.route.transportFallbackHint')">
                  <v-switch
                    :model-value="basicRouteLevel ? false : settings.relayTransportFallback"
                    :disabled="basicRouteLevel"
                    density="compact"
                    hide-details
                    inset
                    @update:model-value="(on) => setRelayTransportFallback(!!on)"
                  />
                  <template
                    v-if="basicRouteLevel"
                    #below>
                    <RouteLevelLock />
                  </template>
                </OptionRow>
                <v-divider />
                <OptionRow
                  :label="t('$vuetify.settings.route.preferredTransport')"
                  :hint="t('$vuetify.settings.route.preferredTransportHint')">
                  <ChipChoice
                    :model-value="settings.preferredTransport ?? 'auto'"
                    :items="transportChoices"
                    @update:model-value="(v: 'auto' | 'tcp' | 'udp') => setPreferredTransport(v)"
                  />
                </OptionRow>
                <v-divider />
                <OptionRow
                  :label="t('$vuetify.settings.route.internetPingTarget.selectLabel')"
                  :hint="mi('internetPingTargetHint')">
                  <v-select
                    :model-value="internetPingSelectValue"
                    :items="internetPingTargetItems"
                    item-value="value"
                    item-title="title"
                    density="compact"
                    variant="solo-filled"
                    flat
                    hide-details
                    class="option-select"
                    :aria-label="t('$vuetify.settings.route.internetPingTarget.selectLabel')"
                    @update:model-value="pickInternetPingTarget"
                  />
                  <template #below>
                    <div
                      v-if="customPingPicked"
                      class="d-flex justify-end mt-2">
                      <v-text-field
                        v-model="customPingInput"
                        :label="t('$vuetify.settings.route.internetPingTarget.customLabel')"
                        :error-messages="customPingError ? t('$vuetify.settings.route.internetPingTarget.customInvalid') : undefined"
                        :hide-details="!customPingError"
                        placeholder="203.0.113.10"
                        density="compact"
                        variant="solo-filled"
                        flat
                        dir="ltr"
                        autocomplete="off"
                        spellcheck="false"
                        class="option-select"
                        @keydown.enter="applyCustomPing"
                        @blur="applyCustomPing"
                      />
                    </div>
                  </template>
                </OptionRow>
                <v-divider />
                <OptionRow
                  :label="mi('dnsRelay')"
                  :hint="mi('dnsRelayHint')">
                  <v-select
                    :model-value="settings.dnsRelay ?? ''"
                    :items="dnsRelayItems"
                    item-value="value"
                    item-title="title"
                    density="compact"
                    variant="solo-filled"
                    flat
                    hide-details
                    class="option-select"
                    @update:menu="(open: boolean) => open && loadDnsRelays()"
                    @update:model-value="(v: string | null) => setDnsRelay(v ?? '')"
                  >
                    <template #selection="{ item }">
                      <span class="d-inline-flex align-center ga-2 min-w-0">
                        <FlagImg
                          v-if="item.raw.country"
                          :country="item.raw.country"
                          :height="14" />
                        <v-icon
                          v-else
                          icon="mdi-auto-fix"
                          size="18" />
                        <span class="text-truncate">{{ item.raw.title }}</span>
                      </span>
                    </template>
                    <template #item="{ props: itemProps, item }">
                      <v-list-item v-bind="itemProps" :subtitle="item.raw.subtitle || undefined">
                        <template #prepend>
                          <span class="dns-relay__lead me-3">
                            <FlagImg
                              v-if="item.raw.country"
                              :country="item.raw.country"
                              :height="14" />
                            <v-icon
                              v-else
                              icon="mdi-auto-fix"
                              size="18" />
                          </span>
                        </template>
                        <template v-if="item.raw.latency > 0" #append>
                          <span class="text-body-2 font-weight-medium lz-num ms-4" :class="`text-${pingColor(item.raw.latency)}`">
                            {{ localDigits(item.raw.latency) }} ms
                          </span>
                        </template>
                      </v-list-item>
                    </template>
                  </v-select>
                </OptionRow>
              </div>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <v-expansion-panels
          flat
          class="mi-more mt-3">
          <v-expansion-panel>
            <v-expansion-panel-title>
              <span class="text-subtitle-2">
                {{ t("$vuetify.settings.route.routeSettings") }}
              </span>
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <Routing />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
        <v-expansion-panels
          flat
          class="mi-more mt-3">
          <v-expansion-panel>
            <v-expansion-panel-title>
              <span class="text-subtitle-2 me-2">{{ t("$vuetify.networkLatency.servers.title") }}</span>
              <HelpTip
                :text="t('$vuetify.networkLatency.servers.subtitle')"
                @click.stop />
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <ServerDirectory hide-title />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
        <v-expansion-panels
          v-if="isWindows"
          flat
          class="mi-more mt-3">
          <v-expansion-panel>
            <v-expansion-panel-title>
              <span class="text-subtitle-2 me-2">{{ mi("virtualAdapterTitle") }}</span>
              <HelpTip
                :text="mi('virtualAdapterDescription')"
                @click.stop />
            </v-expansion-panel-title>
            <v-expansion-panel-text>
                <div class="capture-modes" role="radiogroup" :aria-label="mi('virtualAdapterTitle')">
                  <div
                    v-for="mode in captureModes"
                    :key="String(mode.virtual)"
                    class="capture-mode"
                    :class="{
                      'capture-mode--active': virtualOn === mode.virtual,
                      'capture-mode--busy': virtualAdapterBusy,
                      'capture-mode--disabled': modeDisabled(mode.virtual),
                    }"
                    role="radio"
                    :aria-checked="virtualOn === mode.virtual"
                    :aria-disabled="modeDisabled(mode.virtual)"
                    :tabindex="virtualAdapterBusy || modeDisabled(mode.virtual) ? -1 : 0"
                    @click="toggleVirtualAdapter(mode.virtual)"
                    @keydown.space.prevent="toggleVirtualAdapter(mode.virtual)"
                  >
                    <v-progress-linear
                      v-if="virtualAdapterBusy && virtualOn !== mode.virtual"
                      indeterminate
                      height="2"
                      absolute
                    />
                    <div class="capture-mode__head">
                      <div class="capture-mode__icon">
                        <v-icon :icon="mode.icon" size="22" />
                      </div>
                      <div class="capture-mode__title">
                        <div class="d-flex align-center flex-wrap ga-2">
                          <span class="text-subtitle-2">{{ mode.title }}</span>
                          <v-chip v-if="mode.badge" size="x-small" variant="tonal">
                            {{ mode.badge }}
                          </v-chip>
                        </div>
                        <div class="text-caption text-medium-emphasis">{{ mode.summary }}</div>
                      </div>
                      <span class="capture-mode__radio" />
                    </div>
                    <ul class="capture-mode__list">
                      <li v-for="pro in mode.pros" :key="pro">
                        <v-icon icon="mdi-check-circle" size="16" color="success" />
                        <span>{{ pro }}</span>
                      </li>
                      <li v-for="con in mode.cons" :key="con" class="capture-mode__con">
                        <v-icon icon="mdi-minus-circle" size="16" color="error" />
                        <span>{{ con }}</span>
                      </li>
                    </ul>
                  </div>
                </div>
                <v-alert
                  v-if="virtualAdapterError"
                  type="error"
                  variant="tonal"
                  density="compact"
                  class="mt-3"
                  :text="virtualAdapterError"
                />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </div>
    </Container>
  </div>
</template>

<style scoped>
/* The page's placeholder: cards' size and corners. */
.monitoring-skeleton {
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.multi-internet {
  max-width: 1100px;
}

/* Flags and the Automatic icon share one width so names line up. */
.dns-relay__lead {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
}

.depth-slider {
  width: 280px;
  max-width: 50vw;
  flex: none;
  padding-inline: 12px;
}

.depth-slider :deep(.v-slider-track__tick-label) {
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.8);
}

.depth-slider :deep(.v-slider-thumb) {
  color: rgb(var(--v-theme-on-surface));
}

.depth-slider :deep(.v-slider-track__fill) {
  background: rgb(var(--v-theme-on-surface));
  opacity: 1;
}

.depth-slider :deep(.v-slider-track__background) {
  background: rgba(var(--v-theme-on-surface), 0.3);
  opacity: 1;
}

.depth-slider :deep(.v-slider-track__tick) {
  background: rgba(var(--v-theme-on-surface), 0.6);
}


/* Use every adapter: one tile per pool; the whole tile toggles. */

/* Routes per adapter: a row per transport with a stepper. */
.mi-routes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: 14px 32px;
}

.mi-route {
  display: flex;
  align-items: center;
  gap: 16px;
}

.mi-route__text {
  flex: 1 1 auto;
  min-width: 0;
}


.traffic-panel {
  container-type: inline-size;
}

.traffic-tiles {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

@container (max-width: 560px) {
  .traffic-tiles {
    grid-template-columns: 1fr;
  }
}

.traffic-tile {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.traffic-tile:hover:not(:disabled) {
  border-color: rgba(var(--v-theme-on-surface), 0.3);
}

.traffic-tile--on {
  border-color: rgba(var(--v-theme-on-surface), 0.7);
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.traffic-tile:disabled {
  cursor: default;
  opacity: 0.5;
}

/* Kept by the plan: dimmed, with a lock; a click opens the plans. */
.traffic-tile--locked {
  border-style: dashed;
}

.traffic-tile--locked .traffic-tile__text {
  opacity: 0.5;
}

.traffic-tile--on:disabled {
  opacity: 0.85;
}

.traffic-tile__icon {
  margin-top: 1px;
  opacity: 0.6;
}

.traffic-tile--on .traffic-tile__icon {
  opacity: 1;
}

.traffic-tile__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  line-height: 1.35;
}

.mi-stepper {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex: none;
}

.mi-stepper--disabled {
  opacity: 0.6;
}

.mi-stepper__value {
  min-width: 24px;
  text-align: end;
  font-size: 1.25rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.mi-stepper :deep(.v-number-input) {
  flex: none;
}

/* Adapter switching: two radio cards. */
.capture-mode:focus-visible {
  outline: 2px solid rgba(var(--v-theme-on-surface), 0.87);
  outline-offset: 2px;
}

.capture-mode__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.7);
  transition: background-color 0.15s, color 0.15s;
}

.capture-mode--active .capture-mode__icon {
  background: rgba(var(--v-theme-on-surface), 0.15);
  color: rgba(var(--v-theme-on-surface), 0.87);
}

.capture-modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: 12px;
}

.capture-mode {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 12px;
  background: rgba(var(--v-theme-surface), 0.45);
  cursor: pointer;
  user-select: none;
  transition: border-color 0.15s, background-color 0.15s;
}

.capture-mode:hover {
  border-color: rgba(var(--v-theme-on-surface), 0.25);
}

.capture-mode--active {
  border-color: rgba(var(--v-theme-on-surface), 0.6);
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.capture-mode--busy {
  cursor: progress;
}

.capture-mode--disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.mi-more :deep(.v-expansion-panel.v-expansion-panel) {
  border: thin solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 12px;
  background: rgba(var(--v-theme-surface), 0.45);
}

.mi-more :deep(.v-expansion-panel::after) {
  display: none;
}

.mi-more :deep(.v-expansion-panel-title) {
  min-height: 48px;
  padding: 10px 20px;
}

/* A section's content in its panel: the rows of a settings panel, with no
 * second border. */
.mi-panel-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.mi-more :deep(.v-expansion-panel-text__wrapper) {
  padding: 4px 20px 16px;
}

.capture-mode__head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.capture-mode__title {
  flex: 1 1 auto;
  min-width: 0;
}

/* The radio: a ring, with a dot when picked. */
.capture-mode__radio {
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 2px;
  border-radius: 50%;
  border: 2px solid rgba(var(--v-theme-on-surface), 0.35);
  transition: border-color 0.15s, box-shadow 0.15s;
}

.capture-mode--active .capture-mode__radio {
  border-color: rgba(var(--v-theme-on-surface), 0.87);
  box-shadow:
    inset 0 0 0 3px rgb(var(--v-theme-surface)),
    inset 0 0 0 10px rgba(var(--v-theme-on-surface), 0.87);
}

.capture-mode__list {
  list-style: none;
  padding: 12px 0 0;
  margin: 0;
  display: grid;
  gap: 8px;
  border-top: thin solid rgba(var(--v-theme-on-surface), 0.08);
}

.capture-mode__list li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.capture-mode__con {
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.capture-mode__list .v-icon {
  margin-top: 1px;
  flex-shrink: 0;
}

.adapter-slot {
  position: relative;
  border-radius: 8px;
  transition: box-shadow 0.15s;
}

/* The dragged card follows the pointer, above the others. */
.adapter-slot--dragging {
  z-index: 5;
  transition: none;
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.45);
}

.adapter-slot--drop {
  box-shadow: 0 0 0 2px rgba(var(--v-theme-on-surface), 0.87);
}

/* Grip at the top centre: a drag handle and the order number. Always
   visible, big enough to grab. */
.adapter-slot__grip {
  position: absolute;
  top: -10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 22px;
  padding: 0 10px 0 6px;
  border-radius: 999px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  background: rgb(var(--v-theme-surface));
  color: rgba(var(--v-theme-on-surface), 0.7);
  cursor: grab;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  touch-action: none;
  user-select: none;
  transition: color 0.15s, border-color 0.15s, background-color 0.15s;
}

.adapter-slot:hover .adapter-slot__grip,
.adapter-slot--dragging .adapter-slot__grip {
  color: rgba(var(--v-theme-on-surface), 0.87);
  border-color: rgba(var(--v-theme-on-surface), 0.5);
}

.adapter-slot__grip:active {
  cursor: grabbing;
}

.multi-internet__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  /* Rows leave room for each card's grip (top) and chevron (bottom). */
  gap: 32px 12px;
  padding-top: 10px;
  padding-bottom: 10px;
}

/* One internet takes the full width. */
/* A card's placeholder: the same box, its parts' shapes. */
.adapter-skel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.multi-internet__grid--single {
  grid-template-columns: minmax(0, 1fr);
}

/* Vuetify's xs breakpoint: one card per row. */
@media (max-width: 599.98px) {
  .multi-internet__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<style>
/* While a card is dragged: the grab cursor everywhere, no text selection. */
body.adapter-dragging,
body.adapter-dragging * {
  cursor: grabbing !important;
  user-select: none !important;
}
</style>
