<script setup lang="ts">
import { useLocale } from "vuetify";
import RangeTabs from "~/components/network/RangeTabs.vue";
import { pingColor, qualityColor, useNetworkMonitor } from "~/composables/useNetworkMonitor";
import { useHumanSpeed } from "~/composables/helper";
import type { OverviewRange } from "~/composables/useOverviewChart";

/** Every internet together: score, ping, jitter, loss and speed, with the
 * chart range every card on the page uses. The action slot sits at the end. */
/** Waiting for the first numbers: placeholders in their shape. */
defineProps<{ loading?: boolean }>();
const { t } = useLocale();
const { monitor, range, ranges, setRange } = useNetworkMonitor();
const summary = computed(() => monitor.value?.summary);
const interfaces = computed(() => monitor.value?.interfaces ?? []);
const multi = computed(() => interfaces.value.length > 1);
const down = computed(() => summary.value?.quality === "down");
</script>

<template>
  <section class="network-summary">
    <div class="d-flex align-center mb-2">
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
      class="monitor-summary">
      <v-progress-circular
        :model-value="summary.score"
        :color="qualityColor(summary.quality)"
        size="56"
        width="5"
      >
        <span class="text-subtitle-1 font-weight-bold">
          {{ down ? "–" : summary.score }}
        </span>
      </v-progress-circular>

      <div class="monitor-summary__ping">
        <span class="lz-num"><span
                               class="text-h5 font-weight-bold"
                               :class="summary.best_ping > 0 ? `text-${pingColor(summary.best_ping, summary.quality)}` : 'text-medium-emphasis'"
                             >{{ summary.best_ping > 0 ? localDigits(summary.best_ping) : "—" }}</span>
          <span class="text-caption text-medium-emphasis ms-1">{{ msUnit() }}</span></span>
        <div class="text-caption text-medium-emphasis text-no-wrap">
          {{ t("$vuetify.networkLatency.monitor.internetPing") }}
        </div>
      </div>

      <div class="monitor-summary__stats text-caption">
        <span class="text-medium-emphasis">{{ t("$vuetify.networkLatency.jitter") }}</span>
        <b class="lz-num">{{ localDigits((summary.jitter ?? 0).toFixed(1)) }} {{ msUnit() }}</b>
        <span class="text-medium-emphasis">{{ t("$vuetify.networkLatency.loss") }}</span>
        <b class="lz-num">{{ localDigits((summary.loss ?? 0).toFixed(1)) }}{{ localDigits("%") }}</b>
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

      <div
        v-if="$slots.action"
        class="monitor-summary__action">
        <slot name="action" />
      </div>
    </div>
    <!-- Before the first numbers: their shapes. -->
    <div
      v-else-if="loading"
      class="monitor-summary"
      aria-busy="true">
      <span
        class="lz-skel lz-skel--round"
        style="width: 56px; height: 56px" />
      <div class="monitor-summary__ping d-flex flex-column ga-2">
        <span
          class="lz-skel"
          style="width: 64px; height: 24px" />
        <span
          class="lz-skel"
          style="width: 80px; height: 10px" />
      </div>
      <div class="d-flex flex-column ga-2">
        <span
          class="lz-skel"
          style="width: 88px; height: 10px" />
        <span
          class="lz-skel"
          style="width: 72px; height: 10px" />
      </div>
      <div class="monitor-summary__speeds">
        <span
          class="lz-skel"
          style="width: 96px; height: 12px" />
        <span
          class="lz-skel"
          style="width: 96px; height: 12px" />
      </div>
      <div
        v-if="$slots.action"
        class="monitor-summary__action">
        <slot name="action" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.monitor-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 28px;
  padding: 12px 16px 12px 20px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 12px;
  background: rgba(var(--v-theme-surface), 0.45);
}

.monitor-summary__ping {
  min-width: 80px;
  font-variant-numeric: tabular-nums;
}

.monitor-summary__stats {
  display: grid;
  grid-template-columns: auto auto;
  gap: 2px 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.monitor-summary__speeds {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-inline-start: 28px;
  border-inline-start: thin solid rgba(var(--v-theme-on-surface), 0.08);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.monitor-summary__action {
  margin-inline-start: auto;
}

</style>
