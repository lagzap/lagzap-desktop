<script setup lang="ts">
import { useLocale } from "vuetify";
import { System } from "@wailsio/runtime";
import CountryFlag from "vue-country-flag-next";
import { GetDNSRelays } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { DNSRelayChoice } from "~/bindings/github.com/lagzap/lagzap/adapter/models";
import Container from "~/components/layout/Container.vue";
import MultiInternetAdapterCard from "~/components/network/multi/MultiInternetAdapterCard.vue";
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

/** Which adapters LagZap uses: the default one, the ones joined together for
 * Multi Internet and the backups for prevent-disconnect. Only what matters
 * for choosing: each adapter's ping and a small chart. */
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
const captureCollapsed = ref(true);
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
const realtimeItems = computed<{ value: RealtimeMode; title: string }[]>(() => [
  { value: "all", title: mi("realtimeAll") },
  { value: "standby", title: mi("realtimeStandby") },
  { value: "default", title: mi("realtimeDefault") },
]);
const downloadItems = computed<{ value: DownloadMode; title: string }[]>(() => [
  { value: "split", title: mi("downloadSplit") },
  { value: "default", title: mi("downloadDefault") },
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
          {{ t("$vuetify.navigation.multiInternet") }}
          <HelpTip class="ms-1" :text="mi('description')" />
        </v-app-bar-title>
      </template>

      <div class="multi-internet pa-4">
        <v-alert
          v-if="names.length === 1"
          type="info"
          variant="tonal"
          density="compact"
          class="mb-4"
          :text="t('$vuetify.settings.multiInternetPage.singleNote')"
        />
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
          <div class="lz-panel">
            <div class="mi-route">
              <div class="mi-route__text">
                <div class="text-body-2 font-weight-medium">{{ mi("realtimeTitle") }}</div>
                <div class="text-caption text-medium-emphasis">{{ mi("realtimeHint") }}</div>
              </div>
              <PillToggle
                :model-value="realtimeMode"
                :items="realtimeItems"
                :disabled="poolsLocked"
                @update:model-value="(v: RealtimeMode) => setRealtimeMode(v)"
              />
            </div>
            <v-divider />
            <div class="mi-route">
              <div class="mi-route__text">
                <div class="text-body-2 font-weight-medium">{{ mi("downloadTitle") }}</div>
                <div class="text-caption text-medium-emphasis">{{ mi("downloadHint") }}</div>
              </div>
              <PillToggle
                :model-value="downloadMode"
                :items="downloadItems"
                :disabled="poolsLocked"
                @update:model-value="(v: DownloadMode) => setDownloadMode(v)"
              />
            </div>
            <v-divider />
            <div class="text-caption text-medium-emphasis mi-traffic__summary">{{ trafficSummary }}</div>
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

        <section v-if="isWindows" class="mi-section mt-8">
          <div class="mi-section__head">
            <button
              type="button"
              class="capture-toggle"
              :aria-expanded="!captureCollapsed"
              @click="captureCollapsed = !captureCollapsed"
            >
              <span class="text-subtitle-2">{{ mi("virtualAdapterTitle") }}</span>
              <v-icon :icon="captureCollapsed ? 'mdi-chevron-down' : 'mdi-chevron-up'" size="18" />
            </button>
            <HelpTip :text="mi('virtualAdapterDescription')" />
          </div>
          <v-expand-transition>
            <div v-show="!captureCollapsed">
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
            </div>
          </v-expand-transition>
        </section>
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

.mi-traffic__summary {
  padding: 10px 16px;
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

.capture-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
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
