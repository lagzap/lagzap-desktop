<script setup lang="ts">
import { useLocale } from "vuetify";
import { usePlanAccess } from "~/composables/usePlanAccess";
import { useNetworkAdapterSettings } from "~/composables/useNetworkAdapterSettings";
import { useOverviewChart } from "~/composables/useOverviewChart";
import { displayAlert } from "~/composables/alert";
import { pickTips, type Depth, type Tip, type TipId } from "~/utils/dashboardTips";

/** Home, under "What do you want to play?": one tip at a time that would
 * improve ping or packet loss, from the settings the user has off (and the
 * plan allows), what their network shows, or a higher plan. ✕ hides a tip
 * for good (Settings brings it back); Not now skips it until the app opens
 * again. */
const { t } = useLocale();
const plan = usePlanAccess();
const store = useStore();
const { chart } = useOverviewChart();
const { multiInternet } = useNetworkAdapterSettings();
const {
  settings, hintShown, dismissHint,
  setRealtimeOptimization, setRouteAccuracy, setGamingPriority, setAllowLocalRoutes,
} = useSettings();

const usable = computed(() => store.availableInterfaceNames.filter((n) => !store.internetDownNames.includes(n)));
const tips = computed(() => {
  const s = settings.value;
  const quality = chart.value?.quality;
  return pickTips({
    active: plan.active.value,
    admin: plan.admin.value,
    basic: plan.basicRouteLevel.value,
    maxInternets: plan.limits.value?.max_internets ?? 0,
    usableInternets: usable.value.length,
    usedInternets: multiInternet.selection.value.filter((n) => usable.value.includes(n)).length,
    loss: quality?.loss ?? 0,
    jitter: quality?.jitter ?? 0,
    realtime: s.realtimeOptimization !== false,
    depth: (s.routeAccuracy ?? "low") as Depth,
    gaming: s.gamingPriority !== false,
    domestic: s.allowLocalRoutes !== false,
  });
});

const skipped = ref<TipId[]>([]);
const list = computed(() => tips.value.filter((tip) => hintShown(`tip.${tip.id}`) && !skipped.value.includes(tip.id)));
const index = ref(0);
const current = computed<Tip | undefined>(() => list.value[Math.min(index.value, list.value.length - 1)]);
function step(by: number) {
  const n = list.value.length;
  if (n) index.value = (index.value + by + n) % n;
}

const shown = computed(() => (current.value ? tipView(current.value.id) : null));

const ICONS: Record<TipId, string> = {
  realtime: "mdi-flash-outline",
  depth: "mdi-radar",
  multi: "mdi-plus-network-outline",
  multiPlan: "mdi-plus-network-outline",
  gaming: "mdi-gamepad-variant-outline",
  domestic: "mdi-map-marker-radius-outline",
  routeLevel: "mdi-routes",
};
const NEEDS: Partial<Record<TipId, string>> = { multiPlan: "multiPlan", routeLevel: "advanced" };
const tx = (key: string, ...p: unknown[]) => t(`$vuetify.overview.tips.${key}`, ...p);

function tipView(id: TipId) {
  const tip = list.value.find((x) => x.id === id) ?? current.value;
  const loss = chart.value?.quality?.loss ?? 0;
  const depth = t(`$vuetify.settings.route.accuracy.${tip?.depth ?? "high"}`);
  const text = id === "multi" && loss >= 1 ? tx("multiLoss.text", localDigits(loss.toFixed(1))) : tx(`${id}.text`);
  return {
    id,
    icon: ICONS[id],
    title: tx(`${id}.title`),
    text,
    action: id === "depth" ? tx("depth.action", depth) : tx(`${id}.action`),
    chip: NEEDS[id] ? tx(`needs.${NEEDS[id]}`) : id === "gaming" || id === "domestic" || id === "depth" && plan.basicRouteLevel.value ? tx("free") : tx("included"),
  };
}

async function apply(id: TipId) {
  const depth = current.value?.depth ?? "high";
  switch (id) {
    case "realtime":
      await setRealtimeOptimization(true);
      break;
    case "depth":
      await setRouteAccuracy(depth);
      break;
    case "gaming":
      await setGamingPriority(true);
      break;
    case "domestic":
      await setAllowLocalRoutes(true);
      break;
    case "multi":
      await navigateTo({ name: "multi-internet" });
      return;
    default:
      plan.openUpgrade(id === "multiPlan" ? { option: "max_internets", value: 2 } : undefined);
      return;
  }
  displayAlert(tx(`applied.${id}`, t(`$vuetify.settings.route.accuracy.${depth}`)), "success");
}
function later() {
  if (current.value) skipped.value.push(current.value.id);
}
function hide() {
  if (current.value) void dismissHint(`tip.${current.value.id}`);
}
</script>

<template>
  <v-expand-transition>
    <div v-if="shown" class="px-4 mt-3">
      <v-card variant="flat" rounded="xl" class="title-outlined overview-tip">
        <div class="d-flex align-center ps-4 pe-2 pt-2">
          <span class="text-body-small text-medium-emphasis">{{ tx("label") }}</span>
          <v-spacer />
          <template v-if="list.length > 1">
            <v-btn icon="mdi-chevron-left" variant="text" density="comfortable" size="small" :aria-label="tx('previous')" @click="step(-1)" />
            <span class="text-body-small text-medium-emphasis overview-tip__count">{{ tx("count", localDigits(Math.min(index, list.length - 1) + 1), localDigits(list.length)) }}</span>
            <v-btn icon="mdi-chevron-right" variant="text" density="comfortable" size="small" :aria-label="tx('next')" @click="step(1)" />
          </template>
          <v-btn icon="mdi-close" variant="text" density="comfortable" size="small" :aria-label="tx('hide')" @click="hide" />
        </div>
        <div class="d-flex ga-4 px-4 pb-4 pt-1">
          <div class="overview-tip__icon d-flex align-center justify-center flex-shrink-0">
            <v-icon :icon="shown.icon" size="22" />
          </div>
          <div class="flex-grow-1" style="min-width: 0">
            <div class="d-flex align-center flex-wrap ga-2">
              <span class="font-weight-medium">{{ shown.title }}</span>
              <v-chip size="x-small" variant="tonal" label>{{ shown.chip }}</v-chip>
            </div>
            <div class="text-body-medium text-medium-emphasis mt-1">{{ shown.text }}</div>
            <div class="d-flex align-center ga-2 mt-3">
              <v-btn variant="tonal" color="success" size="small" class="text-none" :disabled="!store.appReady" @click="apply(shown.id)">
                {{ shown.action }}
              </v-btn>
              <v-btn variant="text" color="on-surface" size="small" class="text-none" @click="later">{{ tx("later") }}</v-btn>
            </div>
          </div>
        </div>
      </v-card>
    </div>
  </v-expand-transition>
</template>

<style scoped>
.overview-tip__icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.overview-tip__count {
  min-width: 52px;
  text-align: center;
}
</style>
