<script setup lang="ts">
import { useLocale } from "vuetify";
import type { Profile } from "~/bindings/github.com/lagzap/zap/data";
import { usePlanAccess } from "~/composables/usePlanAccess";
import { useProfileMultipath } from "~/composables/useProfileMultipath";
import { useProfileRouteCounts } from "~/composables/useProfileRouteCounts";
import { useStore } from "@/stores";
import { formatMs } from "~/utils/localeFormat";

/** A game profile on one route: multipath is off. Says to use more routes,
 * or, when the plan has one, offers the plans that have more. Shown only
 * while it is off. dismissable: a tip on the profile card the user may
 * close (route settings always shows it). gainMs: how much lower the ping
 * measured with one more route; then it says so and adds that route. */
const props = defineProps<{ profile: Profile; dismissable?: boolean; gainMs?: number }>();

const { t } = useLocale();
const plan = usePlanAccess();
const store = useStore();
const { multipathOff, routesInPlan } = useProfileMultipath(() => props.profile);
const { hintShown, dismissHint } = useSettings();
const { resolvedCounts, tcpRoutes, udpRoutes, applySimpleRouteCap } = useProfileRouteCounts(() => props.profile.id);
const gain = computed(() => props.gainMs ?? 0);
// A measured gain is new news with its own action: shown again even when
// the plain tip was hidden.
const hintKey = computed(() => `${gain.value > 0 ? "extraRoute" : "multipathOff"}.${props.profile.id}`);
/** The transport the added route uses: the one in use; Smart picks its own. */
const transport = computed(() => {
  if (resolvedCounts.value.unified) return "";
  return resolvedCounts.value.udp > 0 ? "UDP" : "TCP";
});
const phrase = (key: string, ...args: string[]) => t(key, ...args).replace(/\s+/g, " ").trim();

async function addRoute() {
  const counts = resolvedCounts.value;
  if (counts.unified) applySimpleRouteCap(counts.total + 1);
  else if (counts.udp > 0) udpRoutes.value = counts.udp + 1;
  else tcpRoutes.value = counts.tcp + 1;
  await store.saveProfileState(props.profile.id);
}
const shown = computed(() => multipathOff.value && (!props.dismissable || hintShown(hintKey.value)));
</script>

<template>
  <v-scale-transition>
    <div v-if="shown" class="multipath-hint">
      <div class="multipath-hint__badge">
        <v-icon icon="mdi-routes" size="20" />
      </div>
      <div class="multipath-hint__text">
        <div class="d-flex align-center flex-wrap ga-2">
          <span class="text-body-medium font-weight-medium">
            {{
              gain > 0
                ? phrase("$vuetify.title.profile.extraRouteTitle", transport, formatMs(gain))
                : t("$vuetify.title.profile.multiPathDisabled")
            }}
          </span>
          <v-chip v-if="!routesInPlan" size="x-small" variant="tonal" color="amber">
            {{ t("$vuetify.title.multiInternetHint.premium") }}
          </v-chip>
        </div>
        <div class="text-body-small text-medium-emphasis">
          {{
            !routesInPlan
              ? t("$vuetify.title.profile.multiPathPremium")
              : gain > 0
                ? t("$vuetify.title.profile.extraRouteBody")
                : t("$vuetify.title.profile.multiPathWarning")
          }}
        </div>
      </div>
      <v-btn
        v-if="routesInPlan && gain > 0"
        size="small"
        variant="tonal"
        prepend-icon="mdi-plus"
        class="text-none flex-none"
        @click="addRoute"
      >
        {{ phrase("$vuetify.title.profile.extraRouteAdd", transport) }}
      </v-btn>
      <v-btn
        v-if="!routesInPlan"
        size="small"
        variant="tonal"
        color="amber"
        prepend-icon="mdi-cart-outline"
        class="text-none flex-none"
        @click="plan.openUpgrade({ option: 'routes', value: 2 })"
      >
        {{ t("$vuetify.title.multiInternetHint.viewPlans") }}
      </v-btn>
      <v-btn color="on-surface"
        v-if="dismissable"
        icon="mdi-close"
        size="small"
        variant="text"
        density="comfortable"
        class="flex-none"
        :aria-label="t('$vuetify.title.multiInternetHint.dismiss')"
        @click="dismissHint(hintKey)"
      />
    </div>
  </v-scale-transition>
</template>

<style scoped>
/* The same dashed card as the Multi Internet hint. */
.multipath-hint {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 10px 12px 14px;
  border: thin dashed rgba(var(--v-theme-on-surface), 0.35);
  border-radius: 24px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.multipath-hint__badge {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.15);
  color: rgb(var(--v-theme-on-surface));
}

.multipath-hint__text {
  flex: 1 1 auto;
  min-width: 0;
}
</style>
