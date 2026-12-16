<script setup lang="ts">
import { useLocale } from "vuetify";
import { ProbeProfileRoutes } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { getLatencyColorClass } from "~/composables/useLatencyMetrics";
import { useProfileEstimate } from "~/composables/useProfileChart";
import { BEST_INTERFACE, useProfileViewInterface } from "~/composables/useProfileViewInterface";

/** "Estimated Ping 101ms" in the profile card subtitle (Go's loss or lag
 * note shows in the card's notice row). Click measures now; right-click
 * holds Try fix lag and the route view. */
const props = defineProps<{
  profileId: string;
  /** "Show routes on" choices; empty when there is nothing to pick. */
  views?: { title: string; value: string }[];
  canFixLag?: boolean;
  fixingLag?: boolean;
  /** Nothing follows the ping: no trailing separator. */
  last?: boolean;
  /** In a status pill after "On": no label, no separator, a "·" before. */
  bare?: boolean;
  /** Coloured by its ping: only while the profile has connections. */
  colored?: boolean;
}>();
const emit = defineEmits<{ fixLag: []; showLatency: [] }>();
const { t } = useLocale();
const estimate = useProfileEstimate(props.profileId);
const { selectedInterfaceKey } = useProfileViewInterface(props.profileId);

const ping = computed(() => estimate.value?.ping ?? 0);
/** The ping's colour, on the same ms steps as every ping in the app. */
const colorClass = computed(() => {
  if (!props.colored || !(ping.value > 0)) return "";
  const name = getLatencyColorClass(ping.value);
  return name === "grey" ? "text-grey" : `text-${name}`;
});

const probing = ref(false);
async function probe() {
  if (probing.value) return;
  probing.value = true;
  try {
    const iface = selectedInterfaceKey.value === BEST_INTERFACE ? "" : selectedInterfaceKey.value;
    await ProbeProfileRoutes(props.profileId, iface);
  } catch {
    // service not running
  } finally {
    probing.value = false;
  }
}

const menuOpen = ref(false);
const menuAt = ref<[number, number]>([0, 0]);
function openMenu(event: MouseEvent) {
  menuAt.value = [event.clientX, event.clientY];
  menuOpen.value = true;
}
const views = computed(() => props.views ?? []);
</script>

<template>
  <span v-if="estimate" class="est-ping" :class="{ 'est-ping--bare': bare }" @contextmenu.prevent="openMenu">
    <span v-if="bare" class="est-ping__dot ms-1"></span>
    <span v-else class="est-ping__label">{{ t("$vuetify.title.profile.estimatedPing") }}</span>
    <!-- Gone while the right-click menu is open. -->
    <v-tooltip location="bottom" max-width="320" open-delay="1500" :disabled="menuOpen">
      <template #activator="{ props: tip }">
        <button
          v-bind="tip"
          type="button"
          class="est-ping__value"
          :class="colorClass"
          @click.stop="emit('showLatency'); probe()"
        >
          {{ probing ? t("$vuetify.title.profile.probingPing") : formatMs(ping) }}
        </button>
      </template>
      <div>{{ t("$vuetify.title.profile.estimatedPingTip") }}</div>
      <div class="est-ping__hint">{{ t("$vuetify.title.profile.estimatedPingActions") }}</div>
    </v-tooltip>
    <!-- Right after the value: e.g. the route quality chevron. -->
    <slot name="after-value" />
    <span v-if="!last && !bare" class="est-ping__sep"></span>

    <v-menu v-model="menuOpen" :target="menuAt" location="bottom start" :close-on-content-click="true">
      <v-list density="compact" min-width="170" class="est-menu py-1">
        <v-list-item
          prepend-icon="mdi-refresh"
          :title="t('$vuetify.title.profile.measurePing')"
          :disabled="probing"
          @click="probe"
        />
        <v-list-item
          v-if="canFixLag"
          prepend-icon="mdi-auto-fix"
          :title="t('$vuetify.networkLatency.tryFixLag')"
          :disabled="fixingLag"
          @click="emit('fixLag')"
        />
        <template v-if="views.length">
          <v-divider v-if="canFixLag" class="my-1" />
          <v-list-subheader>{{ t("$vuetify.title.profile.showRoutesOn") }}</v-list-subheader>
          <v-list-item
            v-for="view in views"
            :key="view.value"
            :title="view.title"
            :active="selectedInterfaceKey === view.value"
            color="primary"
            @click="selectedInterfaceKey = view.value"
          >
            <template #prepend>
              <v-icon :icon="selectedInterfaceKey === view.value ? 'mdi-radiobox-marked' : 'mdi-radiobox-blank'" />
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-menu>
  </span>
</template>

<style scoped>
.est-ping {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.est-ping__label {
  color: rgb(var(--v-theme-on-surface));
}

.est-ping__value {
  font: inherit;
  font-weight: 600;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-decoration: underline dashed;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}

/* Plain text colour unless a ping colour class (text-*) is on it: the utility
   classes sit in a layer, so a colour set here would beat them. */
.est-ping__value:not([class*="text-"]) {
  color: inherit;
}

.est-ping--bare .est-ping__value {
  font-weight: 500;
  text-decoration: none;
}

.est-ping__value:disabled {
  cursor: progress;
  opacity: 0.7;
}

.est-ping__hint {
  margin-top: 6px;
  opacity: 0.7;
}

/* Right-click menu: small rows, small text, small icons. */
.est-menu :deep(.v-list-item) {
  min-height: 30px;
  padding-inline: 10px;
}

.est-menu :deep(.v-list-item-title) {
  font-size: 0.8125rem;
}

.est-menu :deep(.v-list-item__prepend > .v-icon) {
  font-size: 16px;
}

.est-menu :deep(.v-list-item__spacer) {
  width: 10px !important;
}

.est-menu :deep(.v-list-subheader) {
  min-height: 26px;
  padding-inline: 10px !important;
  font-size: 0.6875rem;
}

.est-menu :deep(.v-divider) {
  margin-block: 2px !important;
}

.est-ping__sep {
  margin-inline: 6px;
  opacity: 0.5;
}
</style>
