<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { useRouteLevel } from "~/composables/useRouteLevel";
import { useRouteLevels } from "~/composables/useRouteLevels";
import { usePlanAccess } from "~/composables/usePlanAccess";
import { formatMs } from "~/utils/localeFormat";

/** How much faster a higher route level measured on this user's games,
 * with a way to purchase it; there only when the measurement exists. */
const { t } = useLocale();
const { levelName } = useRouteLevel();
const { levels } = useRouteLevels();
const plan = usePlanAccess();

const show = computed(() => !!levels.value?.upgrade_level && (levels.value?.upgrade_ms ?? 0) > 0);
</script>

<template>
  <section v-if="show && levels" class="lz-panel upgrade-offer">
    <v-icon icon="mdi-rocket-launch-outline" size="22" color="amber" />
    <span class="text-body-medium flex-grow-1">
      {{ t("$vuetify.routeLevel.upgradeSummary", levelName(levels.upgrade_level), formatMs(levels.upgrade_ms)) }}
    </span>
    <v-btn
      v-if="plan.canUpgrade.value"
      size="small"
      variant="tonal"
      color="amber"
      class="text-none"
      prepend-icon="mdi-cart-outline"
      @click="plan.openUpgrade({ option: 'max_hops', value: levels.upgrade_level })"
    >
      {{ t("$vuetify.plan.unlock") }}
    </v-btn>
  </section>
</template>

<style scoped>
.upgrade-offer {
  flex-direction: row;
  align-items: center;
  gap: 12px;
  background: rgba(255, 193, 7, 0.1);
  border-color: rgba(255, 193, 7, 0.35);
}
</style>
