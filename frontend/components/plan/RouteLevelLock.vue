<script lang="ts" setup>
import { useLocale } from "vuetify";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** Under an option the Basic route level (or free routing) leaves out. */
const { t } = useLocale();
const plan = usePlanAccess();
</script>

<template>
  <div class="route-level-lock">
    <v-icon
      icon="mdi-lock"
      size="13" />
    <span class="route-level-lock__text">
      {{ t("$vuetify.settings.route.basicLimit") }}
    </span>
    <v-btn
      size="x-small"
      variant="tonal"
      color="amber"
      prepend-icon="mdi-cart-outline"
      class="route-level-lock__btn"
      @click="plan.openUpgrade({ option: 'max_hops', value: 2 })"
    >
      {{ t("$vuetify.plan.unlock") }}
    </v-btn>
  </div>
</template>

<style scoped>
.route-level-lock {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.route-level-lock__text {
  flex: 1 1 auto;
}

.route-level-lock__btn {
  letter-spacing: normal;
  text-transform: none;
}
</style>
