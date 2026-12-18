<script setup lang="ts">
import { useLocale } from "vuetify";
import LiveChart from "~/components/network/LiveChart.vue";
import QuickRating from "~/components/title/QuickRating.vue";
import ProfileActivityChip from "~/components/title/ProfileActivityChip.vue";
import { useProfileChart } from "~/composables/useProfileChart";
import type { OverviewRange } from "~/composables/useOverviewChart";
import { ProfileFlag } from "~/constants/profile";

const props = defineProps<{
  profileId: string;
  /** Shown before any data too (a title's only profile): the chart's frame
   * and its "No data", so the card is never empty. */
  always?: boolean;
  /** The usage popup, for profiles without a card chart: no rating, and a
   * message while nothing has been measured yet. */
  popup?: boolean;
  /** A divider above the chart, shown and animated with it. */
  divided?: boolean;
  /** The title's main card: the chart's own fixed height (the card is its
   * top, the diagram and this, so its size is known ahead). */
  fill?: boolean;
}>();

/** The plot's height: fixed, a size up on the main card. */
const MAIN_PLOT = 170;
const chartHeight = computed(() => (props.fill ? MAIN_PLOT : 180));


const { chart, view, latency, traffic, range, setRange, latencyColor, trafficColor } = useProfileChart(props.profileId);

const { t } = useLocale();
const store = useStore();
// Only game profiles (multi-path or game packets) chart latency; downloads,
// chat and the like show their traffic alone.
const profile = computed(() => store.profiles.find((p) => p.id === props.profileId));
const isGame = computed(() => {
  const flags = profile.value?.flags ?? 0;
  return (flags & (ProfileFlag.MULTIPATH | ProfileFlag.GAME_PACKET)) !== 0;
});
// Game profiles carry game packets; the rating asks how a game plays and
// anything else how it works.
const isGamePacket = computed(() => ((profile.value?.flags ?? 0) & ProfileFlag.GAME_PACKET) !== 0);
const hasData = computed(() => !!latency.value?.series?.length || !!traffic.value?.series?.length);
</script>

<template>
  <div>
  <!-- The chart is a session's own: it grows in when one starts, and nothing
       shows while only the route preview is there. -->
  <Transition name="chart-grow">
    <!-- With a session, its chart; on the main card before one, the same
         chart, all of it, with no data in it yet. -->
    <div v-if="hasData || fill || always" class="ping-usage">
      <LiveChart
        :id="popup ? undefined : `profile-chart-${profileId}`"
        v-model:view="view"
        :fixed-view="isGame ? undefined : 'traffic'"
        range-tabs
        :latency="latency"
        :traffic="traffic"
        :range="range"
        :latency-color="latencyColor"
        :traffic-color="trafficColor"
        :chart-height="chartHeight"
        :session-start="hasData ? chart?.session_start ?? 0 : 0"
        :session-divider="divided || (fill && !hasData)"
        :session-plain="fill"
        :session-right="fill"
        :no-session-text="t('$vuetify.title.playFrom.noConnection')"
        @update:range="(r) => setRange(r as OverviewRange)"
      >
        <!-- A game's live speeds, under the chart on the left (its data
             used follows the ping above). -->
        <!-- After them, whatever the card adds (its connections toggle). -->
        <!-- Before the left-hand text: whatever the card adds (its link quality). -->
        <template v-if="!popup && $slots['controls-start']" #controls-start>
          <slot name="controls-start" />
        </template>
        <template v-if="!popup && $slots.range" #range-start>
          <slot name="range" />
        </template>
        <!-- After the session time: whatever the card adds (loss and bursts). -->
        <template v-if="!popup && $slots.session" #session-end>
          <slot name="session" />
        </template>
        <template v-if="!popup" #footer-start>
          <div class="ping-usage__footer">
            <ProfileActivityChip v-if="profile && isGame" :profile="profile" part="speed" />
            <slot name="footer" />
          </div>
        </template>
      </LiveChart>
      <QuickRating v-if="!popup && hasData" :profile-id="profileId" :game="isGamePacket" />
    </div>
    <div v-else-if="popup" class="text-center text-medium-emphasis py-8 text-body-medium">
      {{ t("$vuetify.title.profile.noTrafficYet") }}
    </div>
  </Transition>
  </div>
</template>

<style scoped>
.ping-usage {
  position: relative;
}


.chart-grow-enter-active,
.chart-grow-leave-active {
  overflow: hidden;
  transition:
    max-height 450ms cubic-bezier(0.2, 0, 0, 1), opacity 350ms cubic-bezier(0.2, 0, 0, 1);
}

.chart-grow-enter-from,
.chart-grow-leave-to {
  max-height: 0;
  opacity: 0;
}

.chart-grow-enter-to,
.chart-grow-leave-from {
  max-height: 640px;
  opacity: 1;
}

.ping-usage__footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 16px;
}

.ping-usage__footer:empty {
  display: none;
}
</style>
