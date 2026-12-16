<script setup lang="ts">
import { Events } from "@wailsio/runtime";
import { useLocale } from "vuetify";
import { useStore } from "@/stores";
import { RetryInterfaceCheck } from "~/bindings/github.com/lagzap/lagzap-desktop/service";

/** Progress popup for a network interface that connected mid-session: the
 * backend checks its internet, then tests every LagZap server over it alone
 * (no path analysis). Same corner as the full Optimize panel, which wins
 * while it runs. */
type IfaceState = "checking" | "probing" | "done" | "unavailable";
interface IfaceStatus {
  name: string;
  state: IfaceState;
  reason?: "no_internet" | "no_servers";
  completed: number;
  total: number;
  progress: number;
  reachable: number;
  best_ms?: number;
  recovered?: boolean;
  /** Its public IP changed (the ISP moved the route): a background re-check. */
  ip_changed?: boolean;
  seq: number;
}

const store = useStore();
const { t } = useLocale();
const rows = ref<Record<string, IfaceStatus>>({});
const minimized = ref(false);
const fab = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
useBottomReserve("end", () => panel.value ?? fab.value, 24);
const hideTimers = new Map<string, ReturnType<typeof setTimeout>>();

const DONE_HIDE_MS = 8000;
const UNAVAILABLE_HIDE_MS = 15000;

function asObject(data: unknown): Record<string, any> | null {
  if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, any>;
  if (Array.isArray(data) && data.length === 1 && data[0] && typeof data[0] === "object") {
    return data[0] as Record<string, any>;
  }
  return null;
}

function scheduleHide(name: string, ms: number) {
  clearTimeout(hideTimers.get(name));
  hideTimers.set(
    name,
    setTimeout(() => {
      hideTimers.delete(name);
      const next = { ...rows.value };
      delete next[name];
      rows.value = next;
    }, ms)
  );
}

let off: (() => void) | undefined;
onMounted(() => {
  off = Events.On("iface-optimize", ({ data }: any) => {
    const raw = asObject(data);
    if (!raw?.name) return;
    const status = raw as IfaceStatus;
    const prev = rows.value[status.name];
    // Events arrive asynchronously; never let an older one overwrite a newer.
    if (prev && Number(status.seq) <= Number(prev.seq)) return;
    // A re-check after a public IP change runs in the background: alone, it
    // shows only the small button; it never opens the panel by itself.
    if (!prev) {
      if (!status.ip_changed) minimized.value = false;
      else if (!Object.keys(rows.value).length) minimized.value = true;
    }
    rows.value = { ...rows.value, [status.name]: status };
    if (status.state === "done") scheduleHide(status.name, DONE_HIDE_MS);
    else if (status.state === "unavailable") scheduleHide(status.name, UNAVAILABLE_HIDE_MS);
    else clearTimeout(hideTimers.get(status.name));
  });
});
onUnmounted(() => {
  off?.();
  hideTimers.forEach((timer) => clearTimeout(timer));
});

const list = computed(() => Object.values(rows.value));
// Every row is a known connection whose internet came back after an outage,
// or whose route changed.
const title = computed(() => {
  if (list.value.length && list.value.every((row) => row.recovered))
    return t("$vuetify.routeAnalysis.recoveredInterfaceTitle");
  if (list.value.length && list.value.every((row) => row.ip_changed))
    return t("$vuetify.routeAnalysis.ipChangedInterfaceTitle");
  return t("$vuetify.routeAnalysis.newInterfaceTitle");
});
const visible = computed(() => list.value.length > 0 && !store.optimizing);
const active = computed(() =>
  list.value.some((row) => row.state === "checking" || row.state === "probing")
);
const overall = computed(() => {
  if (!list.value.length) return 0;
  return Math.round(
    list.value.reduce((sum, row) => sum + (row.state === "checking" ? 0 : row.progress ?? 0), 0) /
      list.value.length
  );
});

function statusText(row: IfaceStatus): string {
  switch (row.state) {
    case "checking":
      return t("$vuetify.routeAnalysis.ifaceChecking");
    case "probing":
      return t("$vuetify.routeAnalysis.ifaceProbing", row.completed ?? 0, row.total ?? 0);
    case "done":
      return t("$vuetify.routeAnalysis.ifaceReady", formatMs(row.best_ms), localDigits(row.reachable ?? 0));
    default:
      return row.reason === "no_internet"
        ? t("$vuetify.routeAnalysis.ifaceNoInternet")
        : t("$vuetify.routeAnalysis.ifaceNoServers");
  }
}

/** Retry on a connection with no internet or no server: checked again now. */
const retrying = ref<Record<string, boolean>>({});
async function retry(row: IfaceStatus) {
  clearTimeout(hideTimers.get(row.name));
  retrying.value = { ...retrying.value, [row.name]: true };
  try {
    await RetryInterfaceCheck(row.name);
  } catch {
    // service without it yet
  } finally {
    retrying.value = { ...retrying.value, [row.name]: false };
    // Still unavailable when nothing new arrives: hide later as before.
    if (rows.value[row.name]?.state === "unavailable") scheduleHide(row.name, UNAVAILABLE_HIDE_MS);
  }
}

function barColor(row: IfaceStatus): string {
  if (row.state === "unavailable") return "warning";
  if (row.state === "done") return "success";
  return "primary";
}
</script>

<template>
  <Teleport to="body">
    <Transition name="lz-pop">
    <v-btn
      v-if="visible && minimized"
      ref="fab"
      class="iface-optimize-fab"
      color="on-surface"
      variant="outlined"
      rounded="xl"
      @click="minimized = false"
    >
      <v-progress-circular
        class="me-2"
        color="on-surface"
        size="18"
        width="2"
        :model-value="overall"
        :indeterminate="active && overall === 0"
      />
      {{ title }}
    </v-btn>
    </Transition>

    <Transition name="lz-pop">
    <v-card
      v-if="visible && !minimized"
      ref="panel"
      class="iface-optimize-panel"
      color="surface"
      variant="elevated"
      density="compact"
      elevation="16"
      border
      max-width="420"
    >
      <v-card-item class="pb-1">
        <template #prepend>
          <v-avatar size="32">
            <LagzapLogo />
          </v-avatar>
        </template>
        <v-card-title class="text-body-large">
          {{ title }}
        </v-card-title>
        <template #append>
          <v-btn
            icon="mdi-window-minimize"
            size="small"
            variant="text"
            :aria-label="t('$vuetify.routeAnalysis.minimize')"
            @click="minimized = true"
          />
        </template>
      </v-card-item>

      <v-divider />

      <v-card-text class="pt-3">
        <div v-for="row in list" :key="row.name" class="mb-3">
          <div class="d-flex align-center justify-space-between mb-1 ga-2">
            <span class="text-body-medium d-flex align-center ga-1">
              <v-icon
                v-if="row.state === 'unavailable'"
                icon="mdi-alert-outline"
                color="warning"
                size="16"
              />
              <v-icon
                v-else-if="row.state === 'done'"
                icon="mdi-check-circle-outline"
                color="success"
                size="16"
              />
              {{ row.name }}
            </span>
            <span
              class="text-body-small text-end"
              :class="row.state === 'unavailable' ? 'text-warning' : 'text-medium-emphasis'"
              >{{ statusText(row) }}</span
            >
          </div>
          <div v-if="row.state === 'unavailable'" class="d-flex justify-end mb-1">
            <v-btn
              size="x-small"
              variant="tonal"
              prepend-icon="mdi-refresh"
              :loading="retrying[row.name]"
              @click="retry(row)"
            >
              {{ t("$vuetify.routeAnalysis.ifaceRetry") }}
            </v-btn>
          </div>
          <v-progress-linear
            :color="barColor(row)"
            height="6"
            rounded="xl"
            :indeterminate="row.state === 'checking'"
            :model-value="row.state === 'unavailable' ? 100 : row.progress ?? 0"
          />
        </div>
      </v-card-text>
    </v-card>
    </Transition>
  </Teleport>
</template>

<style>
.iface-optimize-panel {
  position: fixed !important;
  right: 24px;
  bottom: 24px;
  z-index: 20000 !important;
  width: min(420px, calc(100vw - 32px));
  background-color: rgb(var(--v-theme-surface)) !important;
  box-shadow:
    0 12px 40px rgba(0, 0, 0, 0.55),
    0 0 0 1px rgba(255, 255, 255, 0.06) !important;
}

.iface-optimize-fab {
  position: fixed !important;
  right: 24px;
  bottom: 24px;
  z-index: 20000 !important;
  text-transform: none;
  background-color: rgb(var(--v-theme-surface)) !important;
}
</style>
