<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { ROUTE_LEVELS, useRouteLevel } from "~/composables/useRouteLevel";
import { useRouteLevels } from "~/composables/useRouteLevels";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** The plan's route level as three steps (Basic, Advanced, Ultimate), what
 * each does, and how much faster a higher level measured on this user's
 * games. */
const { t } = useLocale();
const { levelName, levelHint } = useRouteLevel();
const { levels, planLevel } = useRouteLevels();
const plan = usePlanAccess();

const upgradeLevel = computed(() => levels.value?.upgrade_level ?? 0);
const upgradeMs = computed(() => levels.value?.upgrade_ms ?? 0);
const buyable = (level: number) => level > planLevel.value && plan.canUpgrade.value;
const buy = (level: number) => {
  if (buyable(level)) plan.openUpgrade({ option: "max_hops", value: level });
};
const nextLevel = computed(() => (levels.value && planLevel.value < 3 ? planLevel.value + 1 : 0));
</script>

<template>
  <div v-if="levels" class="route-level">
    <div class="d-flex align-center ga-2">
      <span class="lz-label">{{ t("$vuetify.routeLevel.title") }}</span>
      <v-spacer />
      <span class="text-body-medium font-weight-medium">{{ levelName(planLevel) }}</span>
    </div>

    <div class="route-level__steps">
      <div
        v-for="level in ROUTE_LEVELS"
        :key="level"
        class="route-level__step"
        :class="[`route-level__step--l${level}`, { 'route-level__step--on': level <= planLevel, 'route-level__step--next': level === nextLevel, 'route-level__step--buy': buyable(level) }]"
        :role="buyable(level) ? 'button' : undefined"
        :tabindex="buyable(level) ? 0 : undefined"
        @click="buy(level)"
        @keydown.enter="buy(level)"
      >
        <div class="route-level__bar" />
        <span class="route-level__name">{{ levelName(level) }}</span>
      </div>
    </div>

    <div class="text-body-small text-medium-emphasis">{{ levelHint(planLevel) }}</div>

    <div v-if="nextLevel && !(upgradeLevel && upgradeMs > 0)" class="text-body-small text-medium-emphasis">
      {{ t("$vuetify.routeLevel.nextHint", levelName(nextLevel), levelHint(nextLevel)) }}
    </div>
  </div>
</template>

<style scoped>
.route-level {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.route-level__steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.route-level__step {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.route-level__bar {
  height: 6px;
  border-radius: 3px;
  background: rgba(var(--route-level-color), 0.25);
}

/* Each level its own colour (never the primary): Basic green, Advanced
   cyan, Ultimate violet. The next level shows its colour faintly. */
.route-level__step--l1 {
  --route-level-color: var(--v-theme-success);
}

.route-level__step--l2 {
  --route-level-color: var(--v-theme-info);
}

.route-level__step--l3 {
  --route-level-color: 179, 136, 255;
}

.route-level__step--on .route-level__bar {
  background: rgb(var(--route-level-color));
}

.route-level__step--next .route-level__bar {
  background: rgba(var(--route-level-color), 0.35);
}

.route-level__step--buy {
  cursor: pointer;
}

.route-level__step--buy:hover .route-level__bar,
.route-level__step--buy:focus-visible .route-level__bar {
  background: rgba(var(--route-level-color), 0.5);
}

.route-level__name {
  font-size: 0.7rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
  text-align: center;
}

.route-level__step--on .route-level__name {
  color: rgb(var(--v-theme-on-surface));
}
</style>
