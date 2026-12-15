<script setup lang="ts">
import { NuxtPage } from "#components";
import { useDisplay, useLocale } from "vuetify";
import NavigationDrawer from "~/components/layout/NavigationDrawer.vue";
import TicketChatPopup from "~/components/tickets/TicketChatPopup.vue";
import InterfaceOptimizePanel from "~/components/layout/InterfaceOptimizePanel.vue";
import OptimizeIfaceRow from "~/components/layout/OptimizeIfaceRow.vue";
import GamerTagGate from "~/components/account/GamerTagGate.vue";
import TeamInvitePopup from "~/components/team/TeamInvitePopup.vue";
import ActiveTitleLimit from "~/components/title/ActiveTitleLimit.vue";
import AccessOfferDialog from "~/components/plan/AccessOfferDialog.vue";
import CloudStatusCard from "~/components/layout/CloudStatusCard.vue";
import { localDigits } from "~/utils/localeFormat";

const { mobile } = useDisplay();
const { t } = useLocale();
const sidebar = ref(!mobile.value);
provide("sidebar", sidebar);

const store = useStore();

import { computed, onMounted } from "vue";
import { useStore } from "@/stores";
import { GetNodes, GetProfiles, GetProfileStates, GetRegions, GetRoutes, GetTitles, GetTitleStates } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { useMonitoringStore } from "~/stores/monitoring";
import { useJumpList } from "~/composables/useJumpList";
import { useDiscordPresence } from "~/composables/useDiscordPresence";
import { installBandwidthLimits } from "~/composables/useBandwidthControl";

// Ensure monitoring event listeners are active.
useMonitoringStore();
useJumpList();
useDiscordPresence();
installBandwidthLimits();

function isEmpty(obj: any) {
  return !obj || (typeof obj === "object" && Object.keys(obj).length === 0);
}

onMounted(async () => {
  if (isEmpty(store.regions)) {
    const data = await GetRegions();
    store.regions = data
  }

  if (isEmpty(store.titles)) {
    const data = await GetTitles();
    store.titles = Object.values(data)
  }

  if (isEmpty(store.profiles)) {
    const data = await GetProfiles();
    store.profiles = Object.values(data)
  }

  if (isEmpty(store.titleStates)) {
    const data = await GetTitleStates();
    store.titleStates = data
  }

  {
    const data = await GetProfileStates();
    if (data && typeof data === "object") {
      store.ownProfileStates = { ...store.ownProfileStates, ...data };
    }
  }

  if (isEmpty(store.nodes)) {
    const data = await GetNodes();
    store.nodes = data
  }

  if (isEmpty(store.routes)) {
    const data = await GetRoutes();
    store.routes = data
  }
});

const optimize = computed(() => store.optimizeProgress);
const optimizeRunning = computed(() => store.optimizing && !!optimize.value);
/** When the run ends the panel stays a moment at 100%, then closes. */
const OPTIMIZE_LINGER_MS = 1500;
const optimizeLinger = ref(false);
let optimizeLingerTimer: ReturnType<typeof setTimeout> | undefined;
watch(optimizeRunning, (on, was) => {
  clearTimeout(optimizeLingerTimer);
  optimizeLinger.value = false;
  if (was && !on) {
    optimizeLinger.value = true;
    optimizeLingerTimer = setTimeout(() => (optimizeLinger.value = false), OPTIMIZE_LINGER_MS);
  }
});
onBeforeUnmount(() => clearTimeout(optimizeLingerTimer));
const showOptimizePanel = computed(() => optimizeRunning.value || optimizeLinger.value);

/** The run has started but no analysis yet: the service first rechecks
 * the internets. */
const checkingInternet = computed(() => {
  const o = optimize.value as any;
  if (!o || o.is_complete) return false;
  const counts = [o.probe_total, o.probe_completed, o.verify_total, o.verify_completed, o.progress];
  return (o.phase || "probe") === "probe" && counts.every((n) => !Number(n ?? 0));
});

/** Probe + verify counts finished, but backend has not set is_complete yet. */
const findingBestPaths = computed(() => {
  const o = optimize.value as any;
  if (!o || o.is_complete || checkingInternet.value) return false;

  const measureTotal = Number(o.probe_total ?? o.probeTotal ?? 0);
  const measureDone = Number(o.probe_completed ?? o.probeCompleted ?? 0);
  const confirmTotal = Number(o.verify_total ?? o.verifyTotal ?? 0);
  const confirmDone = Number(o.verify_completed ?? o.verifyCompleted ?? 0);

  const probeDone = measureTotal > 0 && measureDone >= measureTotal;
  const verifyDone = confirmTotal > 0 && confirmDone >= confirmTotal;
  if (probeDone && verifyDone) return true;

  const rows = (o.interfaces ?? []) as Array<{ progress?: number; phase?: string }>;
  if (rows.length > 0) {
    const allIfacesDone = rows.every(
      (iface) =>
        iface.phase === "done" || Number(iface.progress ?? 0) >= 100,
    );
    if (allIfacesDone) return true;
  }

  return false;
});

/** Overall 0–100: probe is first 50%, verify is second 50%. */
const globalProgress = computed(() => {
  const o = optimize.value as any;
  if (!o) return 0;
  if (o.is_complete) return 100;
  if (findingBestPaths.value) return 100;

  const measureTotal = Number(o.probe_total ?? o.probeTotal ?? 0);
  const measureDone = Number(o.probe_completed ?? o.probeCompleted ?? 0);
  const confirmTotal = Number(o.verify_total ?? o.verifyTotal ?? 0);
  const confirmDone = Number(o.verify_completed ?? o.verifyCompleted ?? 0);

  let measurePct = 0;
  if (measureTotal > 0) {
    measurePct = (measureDone * 50) / measureTotal;
    if (measureDone > 0 && measurePct < 1) measurePct = 1;
    measurePct = Math.min(50, measurePct);
  } else if (o.phase === "verify" || o.phase === "done") {
    measurePct = 50;
  }

  let confirmPct = 0;
  if (confirmTotal > 0) {
    confirmPct = (confirmDone * 50) / confirmTotal;
    if (confirmDone > 0 && confirmPct < 1) confirmPct = 1;
    confirmPct = Math.min(50, confirmPct);
  } else if (o.phase === "done") {
    confirmPct = 50;
  }

  if (measureTotal > 0 || confirmTotal > 0) {
    return Math.min(99, Math.max(0, Math.round(measurePct + confirmPct)));
  }

  const backend = Number(o.progress ?? 0);
  if (Number.isFinite(backend) && backend > 0) {
    return Math.min(99, Math.round(backend));
  }
  return 0;
});

/** What the popup shows: as on the start screen, it always inches forward
 * (real progress only raises it) and reaches 100 only when the run is done,
 * so it never spins without a number or sits still between updates. */
const realOptimizePct = computed(() => (optimize.value?.is_complete ? 100 : Math.min(99, globalProgress.value)));
const runningProgress = usePsychoProgress(realOptimizePct, optimizeRunning);
const shownProgress = computed(() => (optimizeRunning.value ? runningProgress.value : 100));

const phaseLabel = computed(() => {
  if (checkingInternet.value) {
    return t("$vuetify.routeAnalysis.checkingInternet");
  }
  if (findingBestPaths.value) {
    return t("$vuetify.routeAnalysis.findingBestPaths");
  }
  if (!optimizeRunning.value) return t("$vuetify.routeAnalysis.phaseComplete");
  const phase = optimize.value?.phase || "probe";
  if (phase === "verify") return t("$vuetify.routeAnalysis.phaseVerifying");
  if (phase === "done") return t("$vuetify.routeAnalysis.phaseComplete");
  return t("$vuetify.routeAnalysis.phaseAnalyzing");
});

const liveRows = computed(() => optimize.value?.interfaces ?? []);
const lastRows = ref<any[]>([]);
watch(liveRows, (rows) => {
  if (optimizeRunning.value && rows.length) lastRows.value = rows;
});
// Once the run ends, its rows stay at 100% until the panel closes.
const interfaceRows = computed(() =>
  optimizeRunning.value ? liveRows.value : lastRows.value.map((row) => ({ ...row, phase: "done", progress: 100 })),
);

/** The run's two steps, each pending, running or done. */
const optimizeSteps = computed(() => {
  const phase = optimize.value?.phase || "probe";
  const ended = !optimizeRunning.value;
  const verifyStarted = ended || phase === "verify" || phase === "done" || findingBestPaths.value;
  const allDone = ended || phase === "done" || !!optimize.value?.is_complete || findingBestPaths.value;
  return [
    { key: "check", label: t("$vuetify.routeAnalysis.checkingInternet"), state: checkingInternet.value ? "running" : "done" },
    { key: "probe", label: t("$vuetify.routeAnalysis.phaseAnalyzing"), state: checkingInternet.value ? "pending" : verifyStarted ? "done" : "running" },
    { key: "verify", label: t("$vuetify.routeAnalysis.phaseVerifying"), state: allDone ? "done" : verifyStarted ? "running" : "pending" },
  ];
});

function minimizeOptimize() {
  store.optimizeMinimized = true;
}

function expandOptimize() {
  store.optimizeMinimized = false;
}
</script>

<template>
  <v-app>
    <NavigationDrawer v-model="sidebar" />

    <NuxtPage
      :page-key="(route) => route.path"
      :transition="{ name: 'page', mode: 'out-in' }"
    />

    <TicketChatPopup />
    <InterfaceOptimizePanel />
    <GamerTagGate />
    <TeamInvitePopup />
    <ActiveTitleLimit />
    <AccessOfferDialog />
    <CloudStatusCard />

    <Teleport to="body">
      <Transition name="lz-pop">
      <v-btn
        v-if="showOptimizePanel && store.optimizeMinimized"
        class="optimize-fab"
        color="on-surface"
        variant="outlined"
        rounded="xl"
        @click="expandOptimize"
      >
        <v-progress-circular
          class="me-2"
          size="18"
          width="2"
          color="on-surface"
          :model-value="shownProgress"
        />
        {{
          t(
            "$vuetify.routeAnalysis.fabProgress",
            localDigits(Math.floor(shownProgress)),
            phaseLabel
          )
        }}
      </v-btn>
      </Transition>

      <Transition name="lz-pop">
      <v-card
        v-if="showOptimizePanel && !store.optimizeMinimized"
        class="optimize-panel"
        color="surface"
        variant="elevated"
        density="compact"
        elevation="16"
        border
        max-width="420"
        style="--wails-draggable: drag"
      >
        <div class="optimize-panel__head">
          <v-avatar size="28">
            <LagzapLogo />
          </v-avatar>
          <div class="optimize-panel__title">
            <div class="text-subtitle-2 font-weight-bold">
              {{ t("$vuetify.routeAnalysis.title") }}
            </div>
            <div class="text-caption text-medium-emphasis">
              {{ phaseLabel }}
            </div>
          </div>
          <span class="optimize-panel__pct lz-num">
            {{ localDigits(Math.floor(shownProgress)) }}%
          </span>
          <v-btn
            icon="mdi-window-minimize"
            size="small"
            variant="text"
            density="comfortable"
            :aria-label="t('$vuetify.routeAnalysis.minimize')"
            @click="minimizeOptimize"
          />
        </div>

        <div class="px-4 pb-4">
          <v-progress-linear
            color="on-surface"
            bg-opacity="0.12"
            height="4"
            rounded="xl"
            :model-value="shownProgress"
          />

          <div class="optimize-steps">
            <div
              v-for="step in optimizeSteps"
              :key="step.key"
              class="optimize-steps__item"
              :class="`optimize-steps__item--${step.state}`">
              <v-icon
                v-if="step.state === 'done'"
                icon="mdi-check-circle"
                color="success"
                size="16" />
              <v-progress-circular
                v-else-if="step.state === 'running'"
                indeterminate
                color="on-surface"
                size="14"
                width="2" />
              <v-icon
                v-else
                icon="mdi-circle-outline"
                size="16" />
              <span class="text-caption">
                {{ step.label }}
              </span>
            </div>
          </div>

          <Transition name="lz-collapse">
            <div
              v-if="interfaceRows.length"
              class="lz-collapse">
              <div class="lz-collapse__inner">
                <div class="optimize-ifaces">
                  <OptimizeIfaceRow
                    v-for="iface in interfaceRows"
                    :key="iface.name"
                    :iface="iface"
                    :running="showOptimizePanel"
                  />
                </div>
              </div>
            </div>
          </Transition>
        </div>
      </v-card>
      </Transition>
    </Teleport>
  </v-app>
</template>

<style>
.optimize-panel {
  position: fixed !important;
  right: 24px;
  bottom: 24px;
  z-index: 20000 !important;
  width: min(420px, calc(100vw - 32px));
  background-color: rgb(var(--v-theme-surface)) !important;
  backdrop-filter: none !important;
  box-shadow:
    0 12px 40px rgba(0, 0, 0, 0.55),
    0 0 0 1px rgba(255, 255, 255, 0.06) !important;
}

.optimize-panel__head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 12px 12px 16px;
}

.optimize-panel__title {
  flex: 1 1 auto;
  min-width: 0;
}

.optimize-panel__pct {
  font-size: 1.25rem;
  font-weight: 600;
}

.optimize-steps {
  display: flex;
  gap: 16px;
  margin-top: 12px;
}

.optimize-steps__item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.optimize-steps__item--pending {
  opacity: 0.5;
}

.optimize-ifaces {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.optimize-ifaces__icon {
  opacity: 0.7;
}

.optimize-fab {
  position: fixed !important;
  right: 24px;
  bottom: 24px;
  z-index: 20000 !important;
  text-transform: none;
  background-color: rgb(var(--v-theme-surface)) !important;
}
</style>
