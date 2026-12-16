<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { PLAN_STATUS_COLOR, useAccountPlan } from "~/composables/useAccountPlan";
import { localDigits } from "~/utils/localeFormat";
import RouteLevelMeter from "~/components/plan/RouteLevelMeter.vue";
import TeamPlanBadge from "~/components/team/TeamPlanBadge.vue";

/** The subscription: plan, status, when it ends, and what it includes. */
const { t } = useLocale();
const plan = useAccountPlan();

const statusColor = computed(() => PLAN_STATUS_COLOR[plan.status.value] ?? "grey");
const endingSoon = computed(() => plan.daysLeft.value != null && plan.daysLeft.value <= 7);
const limit = (n: number | undefined) => (n && n > 0 ? localDigits(n) : t("$vuetify.profile.unlimited"));
const upgradeLabel = computed(() =>
  plan.active.value && plan.status.value !== "trial" && plan.status.value !== "free"
    ? t("$vuetify.profile.managePlan")
    : t("$vuetify.profile.upgrade"),
);
</script>

<template>
  <section class="lz-panel subscription">
    <div class="lz-panel__head">
      <v-icon icon="mdi-card-account-details-star-outline" size="20" />
      <span class="text-body-large font-weight-medium">{{ t("$vuetify.profile.subscription") }}</span>
      <v-spacer />
      <TeamPlanBadge />
      <v-chip v-if="plan.status.value" size="small" variant="tonal" rounded="pill" :color="statusColor">
        {{ t(`$vuetify.profile.status.${plan.status.value}`) }}
      </v-chip>
    </div>

    <template v-if="plan.active.value">
      <div class="subscription__plan">
        <div class="min-w-0">
          <div class="lz-label">{{ t("$vuetify.profile.plan") }}</div>
          <div class="text-headline-small font-weight-bold text-truncate">{{ plan.name.value || t(`$vuetify.profile.status.${plan.status.value}`) }}</div>
        </div>
        <div v-if="plan.expiresAt.value" class="text-end">
          <div class="lz-label">{{ t("$vuetify.profile.endsOn") }}</div>
          <div class="text-body-large font-weight-medium">{{ plan.expiresText.value }}</div>
          <div class="text-body-small" :class="endingSoon ? 'text-warning' : 'text-medium-emphasis'">
            {{ t("$vuetify.profile.daysLeft", localDigits(plan.daysLeft.value ?? 0)) }}
          </div>
        </div>
      </div>

      <div class="lz-metrics my-4">
        <div class="lz-metric">
          <span class="lz-label">{{ t("$vuetify.profile.internets") }}</span>
          <span class="lz-metric__value">{{ limit(plan.limits.value?.max_internets) }}</span>
        </div>
        <div class="lz-metric">
          <span class="lz-label">{{ t("$vuetify.profile.routes") }}</span>
          <span class="lz-metric__value">{{ limit(plan.limits.value?.max_routes) }}</span>
        </div>
        <div class="lz-metric">
          <span class="lz-label">{{ t("$vuetify.profile.activeApps") }}</span>
          <span class="lz-metric__value">{{ limit(plan.limits.value?.max_active_titles) }}</span>
        </div>
      </div>
      <RouteLevelMeter />
    </template>

    <div v-else-if="plan.status.value === 'loading'" class="text-body-medium text-medium-emphasis">
      {{ t("$vuetify.profile.planPending") }}
    </div>
    <div v-else class="text-body-medium">{{ t(`$vuetify.profile.inactive.${plan.status.value}`) }}</div>

    <div class="subscription__actions mt-1">
      <v-btn
        v-if="plan.canUpgrade.value"
        variant="tonal"
        color="on-surface"
        rounded="xl"
        prepend-icon="mdi-rocket-launch-outline"
        @click="plan.openUpgrade"
      >
        {{ upgradeLabel }}
      </v-btn>
    </div>
  </section>
</template>

<style scoped>
.subscription__plan {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}
.subscription__actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.subscription__actions > .v-btn:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
</style>
