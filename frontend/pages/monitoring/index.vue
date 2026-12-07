<script setup lang="ts">
import { useLocale } from "vuetify";
import { System } from "@wailsio/runtime";
import CountryFlag from "vue-country-flag-next";
import { GetDNSRelays, StartOptimizing, GetOptimizeProgress } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { DNSRelayChoice } from "~/bindings/github.com/lagzap/lagzap/adapter/models";
import Container from "~/components/layout/Container.vue";
import MultiInternetAdapterCard from "~/components/network/multi/MultiInternetAdapterCard.vue";
import NetworkSummaryCard from "~/components/network/monitor/NetworkSummaryCard.vue";
import ServerDirectory from "~/components/network/servers/ServerDirectory.vue";
import HelpTip from "~/components/settings/HelpTip.vue";
import PillToggle from "~/components/common/PillToggle.vue";
import { localDigits } from "~/utils/localeFormat";
import { MAX_ROUTES } from "~/composables/routeCountUtils";
import { useNetworkAdapterSettings } from "~/composables/useNetworkAdapterSettings";
import { qualityColor, useNetworkMonitor } from "~/composables/useNetworkMonitor";
import {
  INTERNET_PING_TARGET_BEST,
  INTERNET_PING_TARGETS,
  internetPingTargetLabel,
  type InternetPingTargetId,
} from "~/composables/internetPingTargets";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** The Internet page: how every internet is doing (summary, one card per
 * adapter, LagZap servers) and how LagZap uses them (the default one, the
 * ones joined together for Multi Internet, backups, routes and DNS). */
const locale = useLocale();
const { t } = locale;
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
} = useSettings();
/** What each adapter pings to check its internet; Best ping picks per adapter. */
const internetPingTargetItems = computed(() => [
  { value: INTERNET_PING_TARGET_BEST, title: internetPingTargetLabel(INTERNET_PING_TARGET_BEST, t) },
  ...INTERNET_PING_TARGETS.map((item) => ({ value: item.id, title: internetPingTargetLabel(item.id, t) })),
]);
/** Preferred Transport Protocol: Auto, TCP or UDP for prevent-disconnect apps. */
const transportChoices = computed(() =>
  (["auto", "tcp", "udp"] as const).map((v) => ({ value: v, title: t(`$vuetify.settings.route.transport.${v}`) })),
);
const { monitor, colorOf, scale } = useNetworkMonitor();
/** The moment any adapter's ping chart is hovered: every card shows it. */
const pingHoverAt = ref<number | null>(null);

const names = computed(() => interfaces.value.map((iface) => iface.Name).filter(Boolean));

function openInterface(name: string) {
  navigateTo({ name: "monitoring-iface", params: { iface: name } });
}

// The plan caps how many internets work together: Go uses the first ones in
// this page's order. Without an active plan none joins Multi Internet or
// backups, and route counts stop at the plan's.
const store = useStore();
const plan = usePlanAccess();
const maxInternets = computed(() => plan.limits.value?.max_internets ?? 0);
const planCapsInternets = computed(() => maxInternets.value > 0 && names.value.length > maxInternets.value);
const routeMax = computed(() => {
  const max = plan.limits.value?.max_routes ?? 0;
  return max > 0 ? Math.min(MAX_ROUTES, max) : MAX_ROUTES;
});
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
const trafficSummary = computed(() => {
  const all = names.value.length;
  const usable = maxInternets.value > 0 ? Math.min(all, maxInternets.value) : all;
  const spread = names.value.filter((name) => !isMetered(name)).length;
  const realtime =
    realtimeMode.value === "all"
      ? t("$vuetify.settings.multiInternetPage.summaryAll", localDigits(usable))
      : realtimeMode.value === "standby"
        ? mi("summaryStandby")
        : mi("summaryDefault");
  const download =
    downloadMode.value === "split"
      ? t("$vuetify.settings.multiInternetPage.summarySplit", localDigits(Math.min(spread, usable)))
      : mi("summaryDownloadDefault");
  return `${realtime} ${download}`;
});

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
function pingColor(ms: number) {
  if (ms <= 40) return qualityColor("excellent");
  if (ms <= 80) return qualityColor("good");
  if (ms <= 150) return qualityColor("fair");
  return qualityColor("poor");
}

async function optimize() {
  store.optimizeMinimized = false;
  store.optimizeProgress = {
    total_tests: 100,
    completed_tests: 0,
    is_complete: false,
    progress: 0,
    phase: "probe",
    probe_total: 0,
    probe_completed: 0,
    verify_total: 0,
    verify_completed: 0,
    interfaces: [],
  } as any;

  await StartOptimizing();

  // Poll RPC — Wails may wrap event payloads; this keeps the bar moving.
  // Ignore a premature is_complete until we've seen real work from this run
  // (stale completed snapshot from the previous optimize used to flash the panel).
  // Do not touch optimizeMinimized here — progress events used to force-expand.
  let sawLiveWork = false;
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    try {
      const progress = await GetOptimizeProgress();
      if (progress) {
        const probeTotal =
          progress.probe_total ?? (progress as any).probeTotal ?? 0;
        const probeDone =
          progress.probe_completed ?? (progress as any).probeCompleted ?? 0;
        const verifyTotal =
          progress.verify_total ?? (progress as any).verifyTotal ?? 0;
        const verifyDone =
          progress.verify_completed ?? (progress as any).verifyCompleted ?? 0;
        const pct = progress.progress ?? 0;
        if (probeTotal > 0 || probeDone > 0 || verifyTotal > 0 || verifyDone > 0 || pct > 0) {
          sawLiveWork = true;
        }
        const isComplete = !!(
          progress.is_complete ?? (progress as any).isComplete
        );
        if (isComplete && !sawLiveWork) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        store.optimizeProgress = {
          total_tests:
            progress.total_tests ?? (progress as any).totalTests ?? 100,
          completed_tests:
            progress.completed_tests ?? (progress as any).completedTests ?? 0,
          is_complete: isComplete,
          progress: pct,
          phase: progress.phase || "probe",
          probe_total: probeTotal,
          probe_completed: probeDone,
          verify_total: verifyTotal,
          verify_completed: verifyDone,
          interfaces: progress.interfaces ?? [],
        } as any;
        if (isComplete) {
          break;
        }
      }
    } catch {
      // ignore transient RPC errors
    }
    if (
      !store.optimizing &&
      (store.optimizeProgress as any)?.probe_total > 0
    ) {
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

// Routes per adapter: a stepper per transport; empty means the default.
const routeSteppers = computed(() => [
  {
    key: "tcp",
    label: mi("tcp"),
    hint: mi("routesTcpHint"),
    custom: globalTcpRoutes.value,
    value: resolvedGlobalTcp.value,
    set: setGlobalTcp,
  },
  {
    key: "udp",
    label: mi("udp"),
    hint: mi("routesUdpHint"),
    custom: globalUdpRoutes.value,
    value: resolvedGlobalUdp.value,
    set: setGlobalUdp,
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

      <div class="multi-internet pa-4 pb-16">
        <NetworkSummaryCard
          class="mb-6"
          :note="names.length > 1 ? trafficSummary : ''" />
        <v-alert
          v-if="planCapsInternets"
          type="info"
          variant="tonal"
          density="compact"
          class="mb-4"
          :text="t('$vuetify.settings.multiInternetPage.planInternets', localDigits(maxInternets))"
        />

        <div v-if="names.length" class="multi-internet__grid">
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
            <v-tooltip location="top" :text="mi('orderTip')" open-delay="400">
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
              :route-max="routeMax"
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

        <section class="mi-section mt-8">
          <div class="mi-section__head">
            <span class="text-subtitle-2">{{ mi("trafficTitle") }}</span>
            <HelpTip :text="mi('trafficDescription')" />
          </div>
          <v-alert
            v-if="names.length === 1"
            type="info"
            variant="tonal"
            density="compact"
            :text="t('$vuetify.settings.multiInternetPage.singleNote')"
          />
          <div v-else class="lz-panel traffic-panel">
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
                    :class="{ 'traffic-tile--on': row.value === item.value }"
                    :aria-checked="row.value === item.value"
                    :disabled="poolsLocked"
                    @click="row.set(item.value)"
                  >
                    <v-icon :icon="item.icon" size="20" class="traffic-tile__icon" />
                    <span class="traffic-tile__text">
                      <span class="text-body-2 font-weight-medium">{{ item.title }}</span>
                      <span class="text-caption text-medium-emphasis">{{ item.hint }}</span>
                    </span>
                  </button>
                </div>
              </div>
            </template>
          </div>
        </section>

        <!-- Settings: the routes every Multi Internet card uses unless it
             sets its own, and whether every adapter is in each pool. -->
        <section class="mi-section mt-8">
          <div class="mi-section__head">
            <span class="text-subtitle-2">{{ mi("settingsTitle") }}</span>
            <HelpTip :text="mi('routesDescription')" />
          </div>
          <div class="lz-panel">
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
                  <v-btn
                    icon="mdi-minus"
                    size="small"
                    variant="text"
                    density="comfortable"
                    :disabled="store.planBlocked || step.value <= 0"
                    @click="step.set(step.value - 1)"
                  />
                  <span class="mi-stepper__value lz-num">{{ localDigits(step.value) }}</span>
                  <v-btn
                    icon="mdi-plus"
                    size="small"
                    variant="text"
                    density="comfortable"
                    :disabled="store.planBlocked || step.value >= routeMax"
                    @click="step.set(step.value + 1)"
                  />
                </div>
              </div>
            </div>
            <v-divider />
            <div class="mi-route">
              <div class="mi-route__text">
                <div class="text-body-2 font-weight-medium">{{ t("$vuetify.settings.route.transportFallback") }}</div>
                <div class="text-caption text-medium-emphasis">{{ t("$vuetify.settings.route.transportFallbackHint") }}</div>
              </div>
              <v-switch
                :model-value="settings.relayTransportFallback"
                color="primary"
                density="compact"
                hide-details
                inset
                class="flex-grow-0"
                @update:model-value="(on) => setRelayTransportFallback(!!on)"
              />
            </div>
            <v-divider />
            <div class="mi-route">
              <div class="mi-route__text">
                <div class="text-body-2 font-weight-medium">{{ t("$vuetify.settings.route.preferredTransport") }}</div>
                <div class="text-caption text-medium-emphasis">{{ t("$vuetify.settings.route.preferredTransportHint") }}</div>
              </div>
              <PillToggle
                :model-value="settings.preferredTransport ?? 'auto'"
                :items="transportChoices"
                @update:model-value="(v: 'auto' | 'tcp' | 'udp') => setPreferredTransport(v)"
              />
            </div>
            <v-divider />
            <div class="mi-route">
              <div class="mi-route__text">
                <div class="text-body-2 font-weight-medium">
                  {{ t("$vuetify.settings.route.internetPingTarget.selectLabel") }}
                </div>
                <div class="text-caption text-medium-emphasis">{{ mi("internetPingTargetHint") }}</div>
              </div>
              <v-select
                :model-value="settings.internetPingTarget"
                :items="internetPingTargetItems"
                item-value="value"
                item-title="title"
                density="compact"
                variant="solo-filled"
                flat
                hide-details
                class="mi-dns-relay flex-grow-0"
                :aria-label="t('$vuetify.settings.route.internetPingTarget.selectLabel')"
                @update:model-value="(v: string) => setInternetPingTarget(v as InternetPingTargetId)"
              />
            </div>
            <v-divider />
            <div class="mi-route">
              <div class="mi-route__text">
                <div class="text-body-2 font-weight-medium">{{ mi("dnsRelay") }}</div>
                <div class="text-caption text-medium-emphasis">{{ mi("dnsRelayHint") }}</div>
              </div>
              <v-select
                :model-value="settings.dnsRelay ?? ''"
                :items="dnsRelayItems"
                item-value="value"
                item-title="title"
                density="compact"
                variant="solo-filled"
                flat
                hide-details
                class="mi-dns-relay flex-grow-0"
                @update:menu="(open: boolean) => open && loadDnsRelays()"
                @update:model-value="(v: string | null) => setDnsRelay(v ?? '')"
              >
                <template #selection="{ item }">
                  <CountryFlag v-if="item.raw.country" :country="item.raw.country" size="small" />
                  <span class="ms-1 text-truncate">{{ item.raw.title }}</span>
                </template>
                <template #item="{ props: itemProps, item }">
                  <v-list-item v-bind="itemProps" :subtitle="item.raw.subtitle || undefined">
                    <template #prepend>
                      <CountryFlag v-if="item.raw.country" :country="item.raw.country" size="small" class="me-2" />
                      <v-icon v-else icon="mdi-auto-fix" size="18" class="me-2" />
                    </template>
                    <template v-if="item.raw.latency > 0" #append>
                      <span class="text-body-2 font-weight-medium lz-num ms-4" :class="`text-${pingColor(item.raw.latency)}`">
                        {{ localDigits(item.raw.latency) }} ms
                      </span>
                    </template>
                  </v-list-item>
                </template>
              </v-select>
            </div>
          </div>
        </section>

        <v-expansion-panels
          v-if="isWindows"
          flat
          class="mi-more mt-8">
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
                      color="primary"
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
                          <v-chip v-if="mode.badge" size="x-small" :color="mode.virtual ? undefined : 'primary'" variant="tonal">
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
        <v-fab
          v-if="!store.optimizing"
          prepend-icon="mdi-fire"
          appear
          size="large"
          color="primary"
          variant="elevated"
          :style="{
            position: 'fixed',
            bottom: '16px',
            [locale.isRtl.value ? 'left' : 'right']: '16px',
            zIndex: 10000,
          }"
          :text="t('$vuetify.networkLatency.servers.optimize')"
          @click="optimize()"
        />
      </div>
    </Container>
  </div>
</template>

<style scoped>
.mi-dns-relay {
  width: 240px;
  max-width: 50%;
}
.multi-internet {
  max-width: 1100px;
}

.mi-section__head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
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
  flex: none;
  padding: 2px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.mi-stepper--disabled {
  opacity: 0.6;
}

.mi-stepper__value {
  min-width: 32px;
  text-align: center;
  font-size: 1rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Adapter switching: two radio cards. */
.capture-mode:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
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
  background: rgba(var(--v-theme-primary), 0.15);
  color: rgb(var(--v-theme-primary));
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
  border-color: rgba(var(--v-theme-primary), 0.6);
  background: rgba(var(--v-theme-primary), 0.06);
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
  border-color: rgb(var(--v-theme-primary));
  box-shadow:
    inset 0 0 0 3px rgb(var(--v-theme-surface)),
    inset 0 0 0 10px rgb(var(--v-theme-primary));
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
  box-shadow: 0 0 0 2px rgb(var(--v-theme-primary));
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
  color: rgb(var(--v-theme-primary));
  border-color: rgba(var(--v-theme-primary), 0.5);
}

.adapter-slot__grip:active {
  cursor: grabbing;
}

.multi-internet__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
  /* Rows leave room for each card's grip (top) and chevron (bottom). */
  gap: 32px 12px;
  padding-top: 10px;
  padding-bottom: 10px;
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
