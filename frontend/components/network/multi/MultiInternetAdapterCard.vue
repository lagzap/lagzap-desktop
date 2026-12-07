<script setup lang="ts">
import { useLocale, useTheme } from "vuetify";
import Sparkline from "~/components/network/monitor/Sparkline.vue";
import { pingColor, qualityColor } from "~/composables/useNetworkMonitor";
import { MAX_ROUTES } from "~/composables/routeCountUtils";
import { useHumanSpeed } from "~/composables/helper";

import PlanLock from "~/components/plan/PlanLock.vue";
import OptionRow from "~/components/common/OptionRow.vue";
import type { NetworkInterfaceMonitor } from "~/bindings/github.com/lagzap/lagzap/adapter";

/** One adapter on the Internet page: its ping, score, traffic and the roles
 * it can take. Everything shown comes from the Monitoring snapshot. */
const props = defineProps<{
  name: string;
  monitor?: NetworkInterfaceMonitor;
  /** The ping chart's ceiling, shared by every adapter's card. */
  pingYMax?: number;
  trafficYMax?: number;
  /** The moment (Unix ms) any card's chart is hovered: every card shows its
   * ping then, with a cursor line. */
  hoverAt?: number | null;
  color: string;
  isDefault: boolean;
  /** The default was picked here, not by the operating system. */
  defaultPinned: boolean;
  inMulti: boolean;
  canLeaveMulti: boolean;
  inBackup: boolean;
  canLeaveBackup: boolean;
  /** Load balance: High traffic profiles (updates, downloads) spread their
   * connections over these. */
  inLoadBalance: boolean;
  canLeaveLoadBalance: boolean;
  /** Metered (mobile data, capped plan): load balancing never uses it. */
  metered?: boolean;
  /** Route counts over this adapter; null when it is not in Multi Internet.
   * tcp/udp are this adapter's own values, null = the page default. */
  routes?: { tcp: number | null; udp: number | null; tcpDefault: number; udpDefault: number } | null;
  /** Outside the plan: it cannot join Multi Internet or backups. */
  planLocked?: boolean;
  /** How many internets a plan must combine to unlock this one. */
  unlockInternets?: number;
  /** The plan's route limit for the inputs. */
  routeMax?: number;
  /** The only internet: no games slider, load balancing or more settings. */
  single?: boolean;
}>();
const emit = defineEmits<{
  setDefault: [on: boolean];
  setMulti: [on: boolean];
  setBackup: [on: boolean];
  setLoadBalance: [on: boolean];
  setMetered: [on: boolean];
  setTcp: [value: number | null];
  setUdp: [value: number | null];
  hover: [at: number | null];
  open: [];
}>();
const { t } = useLocale();
const theme = useTheme();
const uploadColor = computed(() => (theme.current.value.dark ? "#B39DDB" : "#7E57C2"));

/** The hovered point of this card's ping chart (null: none or outside it). */
const hoverIdx = computed(() => {
  const p = props.monitor?.ping;
  const n = p?.points?.length ?? 0;
  if (props.hoverAt == null || !p?.step || !n) return null;
  const idx = Math.round((props.hoverAt - p.end) / p.step) + n - 1;
  return idx >= 0 && idx < n ? idx : null;
});
function onChartHover(idx: number | null) {
  const p = props.monitor?.ping;
  const n = p?.points?.length ?? 0;
  emit("hover", idx == null || !p?.step ? null : p.end - (n - 1 - idx) * p.step);
}
/** The hovered point of this card's traffic chart. */
const trafficIdx = computed(() => {
  const tr = props.monitor?.traffic;
  const n = tr?.down?.length ?? 0;
  if (props.hoverAt == null || !tr?.step || !n) return null;
  const idx = Math.round((props.hoverAt - tr.end) / tr.step) + n - 1;
  return idx >= 0 && idx < n ? idx : null;
});
function onTrafficHover(idx: number | null) {
  const tr = props.monitor?.traffic;
  const n = tr?.down?.length ?? 0;
  emit("hover", idx == null || !tr?.step ? null : tr.end - (n - 1 - idx) * tr.step);
}
const shownSpeed = computed(() => {
  const tr = props.monitor?.traffic;
  if (!tr) return { down: 0, up: 0 };
  if (props.hoverAt == null) return { down: tr.download || 0, up: tr.upload || 0 };
  const i = trafficIdx.value;
  if (i == null) return { down: 0, up: 0 };
  return { down: Math.max(0, tr.down?.[i] ?? 0), up: Math.max(0, tr.up?.[i] ?? 0) };
});
const stats = computed(() => props.monitor?.ping?.stats);
const down = computed(() => props.monitor?.ping?.quality === "down");
/** Packet loss replaces the caption while any packet is lost and nothing is hovered. */
const showLoss = computed(() => props.hoverAt == null && (stats.value?.loss ?? 0) > 0);
const hoverTime = computed(() => (props.hoverAt == null ? "" : formatTimeOfDay(new Date(props.hoverAt))));

/** The ping shown big: the hovered moment's while hovering, else the latest
 * (0: none or lost). */
const shownPing = computed(() => {
  const p = props.monitor?.ping;
  if (!p) return 0;
  if (props.hoverAt == null) return p.now > 0 ? p.now : 0;
  return hoverIdx.value == null ? 0 : Math.max(0, p.points?.[hoverIdx.value] ?? 0);
});

// More settings (route counts, traffic limit) fold behind the round chevron
// at the card's bottom.
// More settings: the page opens and closes every card together.
const expanded = defineModel<boolean>("expanded", { default: false });

const KIND_ICON: Record<string, string> = {
  ethernet: "mdi-ethernet",
  wifi: "mdi-wifi",
  cellular: "mdi-signal-cellular-3",
  ppp: "mdi-lan-connect",
};
const icon = computed(() => KIND_ICON[props.monitor?.kind ?? ""] ?? "mdi-lan");
const ping = computed(() => props.monitor?.ping);
const offline = computed(() => props.monitor?.status === "no_internet");
const ispTip = computed(() => {
  const m = props.monitor;
  return m?.isp ? (m.asn ? `${m.isp} · AS${m.asn}` : m.isp) : "";
});

const P = "$vuetify.settings.multiInternetPage";

/** Games and calls: 0 Off, 1 Standby (Backup), 2 Used (Multi Internet). */
const gamesStep = computed(() => (props.inMulti ? 2 : props.inBackup ? 1 : 0));
const canUseGames = computed(() => !(props.planLocked && !props.inMulti));
const canStandbyGames = computed(() => !(props.planLocked && !props.inBackup));
const canLeaveGames = computed(() => !(props.inMulti && !props.canLeaveMulti) && !(props.inBackup && !props.canLeaveBackup));
const gamesLocked = computed(() => props.planLocked && !props.inMulti && !props.inBackup);
const gamesDisabled = computed(() => gamesLocked.value || (!canLeaveGames.value && gamesStep.value !== 0));
const gamesTicks = computed(() => ({
  0: t(`${P}.cardOff`),
  1: t(`${P}.cardStandby`),
  2: t(`${P}.cardUsed`),
}));
function setGames(step: number) {
  if (step === gamesStep.value) return;
  if (step === 2 && !canUseGames.value) return;
  if (step === 1 && !canStandbyGames.value) return;
  if (gamesStep.value === 2 && !props.canLeaveMulti) return;
  if (gamesStep.value === 1 && !props.canLeaveBackup) return;
  if (step === 2) {
    if (props.inBackup) emit("setBackup", false);
    emit("setMulti", true);
  } else if (step === 1) {
    if (props.inMulti) emit("setMulti", false);
    emit("setBackup", true);
  } else {
    if (props.inMulti) emit("setMulti", false);
    if (props.inBackup) emit("setBackup", false);
  }
}

/** Downloads: spread (Load balance) or not. Metered adapters never spread. */
const canSpreadDownloads = computed(() => !props.metered && !(props.planLocked && !props.inLoadBalance));
const downloadsOn = computed(() => props.inLoadBalance && !props.metered);
const downloadsLocked = computed(() => !canSpreadDownloads.value || (downloadsOn.value && !props.canLeaveLoadBalance));
function setDownloads(on: boolean | null) {
  const next = !!on;
  if (next === downloadsOn.value) return;
  if (next && !canSpreadDownloads.value) return;
  if (!next && !props.canLeaveLoadBalance) return;
  emit("setLoadBalance", next);
}

/** Main: the default internet. Windows' own pick can't be clicked off. */
const mainLocked = computed(() => props.isDefault && !props.defaultPinned);
</script>

<template>
  <div class="adapter-card-wrap">
    <v-card
      class="adapter-card"
      rounded="lg"
      variant="flat">
      <div
        class="adapter-card__accent"
        :style="{ background: color }" />
      <v-card-text class="adapter-card__body pa-4">
        <div class="d-flex align-center ga-2 mb-2">
          <v-icon
            :icon="icon"
            :color="color"
            size="20" />
          <span class="text-subtitle-1 font-weight-medium text-truncate flex-shrink-0 adapter-card__name">
            {{ name }}
          </span>
          <span
            v-if="monitor?.isp"
            v-tooltip="ispTip"
            class="text-caption text-medium-emphasis text-truncate">
            {{ monitor.isp }}
          </span>
          <v-chip
            v-if="metered"
            color="warning"
            size="x-small"
            variant="tonal"
            prepend-icon="mdi-cash-clock">
            {{ t("$vuetify.settings.multiInternetPage.metered") }}
          </v-chip>
          <v-chip
            v-if="offline"
            color="error"
            size="x-small"
            variant="tonal">
            {{ t("$vuetify.networkLatency.monitor.statusNoInternet") }}
          </v-chip>
          <v-chip
            v-if="isDefault"
            size="x-small"
            variant="tonal"
            prepend-icon="mdi-star"
            :disabled="mainLocked"
            :class="{ 'adapter-card__main--locked': mainLocked }"
            @click="!mainLocked && emit('setDefault', false)">
            {{ t(`${P}.cardMain`) }}
          </v-chip>
          <v-chip
            v-else
            size="x-small"
            variant="tonal"
            prepend-icon="mdi-star-outline"
            @click="emit('setDefault', true)">
            {{ t(`${P}.cardSetMain`) }}
          </v-chip>
          <v-spacer />
          <PlanLock
            v-if="planLocked"
            :need="unlockInternets ? { option: 'max_internets', value: unlockInternets } : undefined" />
          <v-progress-circular
            v-if="ping"
            :model-value="ping.score"
            :color="qualityColor(ping.quality)"
            size="34"
            width="3"
            class="flex-shrink-0"
          >
            <span class="text-caption font-weight-bold">
              {{ down ? "–" : localDigits(ping.score) }}
            </span>
          </v-progress-circular>
          <v-btn
            v-tooltip="t('$vuetify.networkLatency.monitor.details')"
            icon="mdi-chevron-right"
            color="on-surface"
            size="small"
            variant="text"
            density="comfortable"
            class="adapter-card__open"
            :aria-label="t('$vuetify.networkLatency.monitor.details')"
            @click="emit('open')" />
        </div>

        <div class="d-flex align-end ga-4 mb-1">
          <div class="adapter-card__ping">
            <span class="lz-num"><span
                                   class="text-h5 font-weight-bold"
                                   :class="ping && shownPing > 0 ? `text-${pingColor(shownPing, ping.quality)}` : 'text-medium-emphasis'"
                                 >{{ shownPing > 0 ? localDigits(shownPing) : "—" }}</span>
              <span class="text-caption text-medium-emphasis ms-1">{{ msUnit() }}</span></span>
            <div
              class="text-caption text-no-wrap lz-num"
              :class="showLoss ? (stats!.loss >= 1 ? 'text-error' : 'text-warning') : 'text-medium-emphasis'">
              {{ showLoss ? `${t("$vuetify.networkLatency.monitor.packetLoss")} ${localDigits(stats!.loss.toFixed(1))}%` : hoverTime || t("$vuetify.networkLatency.monitor.internetPing") }}
            </div>
          </div>
          <div
            v-if="stats"
            class="adapter-card__jitter text-caption">
            <span class="text-medium-emphasis">{{ t("$vuetify.networkLatency.jitter") }}</span>
            <b class="lz-num">{{ localDigits(stats.jitter.toFixed(1)) }} {{ msUnit() }}</b>
          </div>
        </div>

        <Sparkline
          v-if="ping?.points?.length"
          :series="[{ points: ping.points, color, fill: true }]"
          :y-max="pingYMax || ping.y_max"
          :height="40"
          :cursor="hoverIdx"
          mark-lost
          @hover="onChartHover"
        />
        <div
          v-else
          class="adapter-card__empty text-caption text-medium-emphasis">
          {{ t("$vuetify.settings.multiInternetPage.noPing") }}
        </div>

        <template v-if="monitor?.traffic">
          <div class="d-flex align-center ga-4 mt-2 mb-1 text-body-2 lz-num">
            <span class="d-flex align-center ga-1">
              <v-icon
                icon="mdi-arrow-down"
                size="16"
                :color="color" />
              {{ useHumanSpeed(shownSpeed.down) }}
            </span>
            <span class="d-flex align-center ga-1">
              <v-icon
                icon="mdi-arrow-up"
                size="16"
                :color="uploadColor" />
              {{ useHumanSpeed(shownSpeed.up) }}
            </span>
          </div>
          <Sparkline
            :series="[
              { points: monitor.traffic.down ?? [], color, fill: true },
              { points: monitor.traffic.up ?? [], color: uploadColor },
            ]"
            :y-max="trafficYMax || monitor.traffic.y_max"
            :height="24"
            :cursor="trafficIdx"
            @hover="onTrafficHover"
          />
        </template>

        <div
          v-if="!single"
          class="adapter-card__modes mt-3">
          <div class="adapter-card__mode">
            <span class="adapter-card__mode-label">
              {{ t(`${P}.cardGames`) }}
            </span>
            <v-tooltip
              :text="t(`${P}.cardMainLocked`)"
              :disabled="!(gamesDisabled && isDefault)"
              location="top"
              open-delay="200">
              <template #activator="{ props: tip }">
                <div v-bind="tip">
                  <v-slider
                    :model-value="gamesStep"
                    :min="0"
                    :max="2"
                    :step="1"
                    :disabled="gamesDisabled"
                    :ticks="gamesTicks"
                    show-ticks="always"
                    tick-size="3"
                    track-size="2"
                    color="on-surface"
                    thumb-size="14"
                    hide-details
                    density="compact"
                    class="adapter-card__slider"
                    @update:model-value="setGames(Number($event))" />
                </div>
              </template>
            </v-tooltip>
          </div>
          <div
            v-if="!single"
            class="adapter-card__option mt-2">
            <OptionRow
              :label="t(`${P}.cardLoadBalance`)"
              :hint="t(`${P}.cardDownloads`)">
              <v-switch
                :model-value="downloadsOn"
                :disabled="downloadsLocked"
                :aria-label="t(`${P}.cardLoadBalance`)"
                density="compact"
                hide-details
                inset
                @update:model-value="setDownloads" />
            </OptionRow>
          </div>
        </div>

        <v-expand-transition>
          <div
            v-if="expanded && !single"
            class="adapter-card__more">
            <div
              v-if="routes"
              class="adapter-card__routes">
              <v-number-input
                :model-value="routes.tcp"
                :label="t('$vuetify.settings.multiInternetPage.tcp')"
                :placeholder="String(routes.tcpDefault)"
                :min="0"
                :max="routeMax ?? MAX_ROUTES"
                persistent-placeholder
                control-variant="split"
                variant="outlined"
                density="compact"
                hide-details
                clearable
                inset
                @update:model-value="emit('setTcp', $event)"
              />
              <v-number-input
                :model-value="routes.udp"
                :label="t('$vuetify.settings.multiInternetPage.udp')"
                :placeholder="String(routes.udpDefault)"
                :min="0"
                :max="routeMax ?? MAX_ROUTES"
                persistent-placeholder
                control-variant="split"
                variant="outlined"
                density="compact"
                hide-details
                clearable
                inset
                @update:model-value="emit('setUdp', $event)"
              />
            </div>
            <div
              class="adapter-card__option mt-3"
              :class="{ 'adapter-card__option--on': metered }">
              <OptionRow
                :label="t('$vuetify.settings.multiInternetPage.markMetered')"
                :hint="t('$vuetify.settings.multiInternetPage.meteredHint')">
                <v-switch
                  :model-value="!!metered"
                  :aria-label="t('$vuetify.settings.multiInternetPage.markMetered')"
                  density="compact"
                  hide-details
                  inset
                  @update:model-value="emit('setMetered', !!$event)" />
              </OptionRow>
            </div>
          </div>
        </v-expand-transition>
      </v-card-text>
    </v-card>
    <!-- On the bottom border, styled like the drag grip on the top one. -->
    <button
      v-if="!single"
      v-tooltip="expanded ? t('$vuetify.settings.multiInternetPage.lessSettings') : t('$vuetify.settings.multiInternetPage.moreSettings')"
      type="button"
      class="adapter-card__toggle"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <v-icon
        size="16"
        class="adapter-card__chevron"
        :class="{ 'adapter-card__chevron--up': expanded }">
        mdi-chevron-down
      </v-icon>
    </button>
  </div>
</template>

<style scoped>
/* The name keeps its room; the ISP after it truncates first. */
.adapter-card__name {
  max-width: 60%;
}

.adapter-card {
  position: relative;
  overflow: hidden;
  height: 100%;
  background: rgba(var(--v-theme-on-surface), 0.04);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}

/* Route inputs sit at the bottom (margin-top: auto), level across cards
 * whose chips wrap differently. */
.adapter-card__body {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.adapter-card__accent {
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
}

.adapter-card__ping {
  min-width: 96px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.adapter-card__jitter {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  margin-inline-start: auto;
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.adapter-card__open {
  margin-inline-end: -8px;
}

.v-locale--is-rtl .adapter-card__open {
  transform: scaleX(-1);
}

.adapter-card__empty {
  height: 40px;
  display: flex;
  align-items: center;
}

.adapter-card__modes {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.adapter-card__mode {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.adapter-card__mode-label {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.adapter-card__switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.adapter-card__option {
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: transparent;
  transition: border-color 0.15s, background 0.15s;
}

.adapter-card__option--on {
  border-color: rgba(var(--v-theme-on-surface), 0.7);
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.adapter-card__slider {
  margin-top: -4px;
  padding-top: 0;
  padding-inline: 12px;
}

/* The bright colours below would hide a locked slider; dim it instead. */
.adapter-card__slider.v-input--disabled {
  opacity: 0.5;
}

.adapter-card__slider :deep(.v-slider-track__tick-label) {
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.8);
}

.adapter-card__slider :deep(.v-slider-thumb) {
  color: rgb(var(--v-theme-on-surface));
}

.adapter-card__slider :deep(.v-slider-track__fill) {
  background: rgb(var(--v-theme-on-surface));
  opacity: 1;
}

.adapter-card__slider :deep(.v-slider-track__background) {
  background: rgba(var(--v-theme-on-surface), 0.3);
  opacity: 1;
}

.adapter-card__slider :deep(.v-slider-track__tick) {
  background: rgba(var(--v-theme-on-surface), 0.6);
}

.adapter-card__main--locked {
  cursor: default;
}

/* TCP and UDP side by side. */
.adapter-card__routes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 8px;
  padding-top: 20px;
  min-width: 0;
}

/* Folded settings sit at the bottom, level across cards. */
.adapter-card__more {
  margin-top: auto;
}

.adapter-card-wrap {
  position: relative;
  height: 100%;
}

/* Same look as the drag grip (multi-internet.vue .adapter-slot__grip), on
 * the bottom border. */
.adapter-card__toggle {
  position: absolute;
  bottom: -10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  background: rgb(var(--v-theme-surface));
  color: rgba(var(--v-theme-on-surface), 0.7);
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}

.adapter-card-wrap:hover .adapter-card__toggle,
.adapter-card__toggle:focus-visible {
  color: rgba(var(--v-theme-on-surface), 0.87);
  border-color: rgba(var(--v-theme-on-surface), 0.5);
}

.adapter-card__chevron {
  transition: transform 200ms ease;
}

.adapter-card__chevron--up {
  transform: rotate(180deg);
}

</style>
