<script setup lang="ts">
import { useLocale } from "vuetify";
import InterfaceMonitorCard from "~/components/network/monitor/InterfaceMonitorCard.vue";
import RangeTabs from "~/components/network/RangeTabs.vue";
import { qualityColor, useNetworkMonitor } from "~/composables/useNetworkMonitor";
import { useHumanSpeed } from "~/composables/helper";
import type { OverviewRange } from "~/composables/useOverviewChart";

/** Per-connection network monitor: one summary card + one card per internet
 * connection. Renders the Go snapshot only. */
const { t } = useLocale();
const { monitor, range, ranges, setRange, colorOf, scale } = useNetworkMonitor();
const summary = computed(() => monitor.value?.summary);
const interfaces = computed(() => monitor.value?.interfaces ?? []);
// With one internet there is nothing to compare or pick between.
const multi = computed(() => interfaces.value.length > 1);
const down = computed(() => summary.value?.quality === "down");

function openInterface(name: string) {
  navigateTo({ name: "monitoring-iface", params: { iface: name } });
}
</script>

<template>
  <section class="network-monitor">
    <div class="d-flex align-center mb-3">
      <span class="text-subtitle-1 font-weight-medium">
        {{ multi ? t("$vuetify.networkLatency.monitor.title") : t("$vuetify.networkLatency.monitor.titleSingle") }}
      </span>
      <v-spacer />
      <RangeTabs
        :model-value="range"
        :ranges="ranges"
        @update:model-value="(r: string) => setRange(r as OverviewRange)"
      />
    </div>

    <div
      v-if="summary && interfaces.length"
      class="monitor-summary mb-4">
      <div class="monitor-summary__head">
        <div class="monitor-summary__ping">
          <span class="monitor-summary__label">
            {{ t("$vuetify.networkLatency.monitor.internetPing") }}
          </span>
          <span class="monitor-summary__ping-value lz-num">
            {{ summary.best_ping > 0 ? localDigits(summary.best_ping) : "—" }}<small>
              {{ msUnit() }}
            </small>
          </span>
          <span class="text-caption text-medium-emphasis lz-num">
            {{ t("$vuetify.networkLatency.jitter") }} {{ localDigits((summary.jitter ?? 0).toFixed(1)) }} {{ msUnit() }}
            · {{ t("$vuetify.networkLatency.loss") }} {{ localDigits((summary.loss ?? 0).toFixed(1)) }}{{ localDigits("%") }}
          </span>
        </div>

        <div class="monitor-summary__score">
          <v-progress-circular
            :model-value="summary.score"
            :color="qualityColor(summary.quality)"
            size="72"
            width="6"
          >
            <span class="text-h6 font-weight-bold">
              {{ down ? "–" : summary.score }}
            </span>
          </v-progress-circular>
        </div>
      </div>

      <div class="monitor-summary__speeds text-body-2">
        <span class="d-flex align-center ga-1">
          <v-icon
            icon="mdi-arrow-down"
            size="16" />
          {{ useHumanSpeed(summary.download || 0) }}
        </span>
        <span class="d-flex align-center ga-1">
          <v-icon
            icon="mdi-arrow-up"
            size="16" />
          {{ useHumanSpeed(summary.upload || 0) }}
        </span>
      </div>
    </div>

    <div
      v-if="interfaces.length"
      class="network-monitor__grid">
      <InterfaceMonitorCard
        v-for="iface in interfaces"
        :key="iface.name"
        :iface="iface"
        :color="colorOf(iface.name)"
        :scale="scale"
        :single="!multi"
        @open="openInterface(iface.name)"
      />
    </div>
    <div
      v-else
      class="text-body-2 text-medium-emphasis py-6 text-center">
      {{ t("$vuetify.networkLatency.monitor.noInterfaces") }}
    </div>
  </section>
</template>

<style scoped>
.network-monitor {
  container-type: inline-size;
}

.monitor-summary {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 20px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 12px;
  background: rgba(var(--v-theme-surface), 0.45);
}

.monitor-summary__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 32px;
}

.monitor-summary__score {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.monitor-summary__ping {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
}

.monitor-summary__ping-value {
  font-size: 2rem;
  font-weight: 500;
  line-height: 1.1;
  white-space: nowrap;
}

.monitor-summary__ping-value small {
  font-size: 0.9rem;
  opacity: 0.6;
}

.monitor-summary__speeds {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
  padding-top: 12px;
  border-top: thin solid rgba(var(--v-theme-on-surface), 0.08);
  font-variant-numeric: tabular-nums;
}

.monitor-summary__label {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 0.7rem;
  white-space: nowrap;
}

.monitor-summary__value {
  font-size: 1rem;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.monitor-summary__value small {
  font-size: 0.7rem;
  opacity: 0.6;
}

.network-monitor__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr));
  gap: 12px;
}

.min-w-0 {
  min-width: 0;
}

</style>
