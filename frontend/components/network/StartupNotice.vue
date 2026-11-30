<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { useStartup } from "~/composables/useStartup";

/** The app opened and routes from the core's saved data while the sign-in
 * and sync with the servers run behind it: a small notice says so, and when
 * that fails, why, with Retry (the app keeps working on the saved data). */
const { t } = useLocale();
const store = useStore();
const { backgroundSync } = useStartup();

const route = useRoute();
const failed = computed(() => !!store.backgroundError);
// Only inside the app: the start screen has its own single loading line.
const shown = computed(
  () => (store.backgroundStart || failed.value) && !route.path.startsWith("/start-service"),
);
const text = computed(() =>
  failed.value ? store.backgroundError : t("$vuetify.startService.backgroundSyncing"),
);
const progress = computed(() => {
  const p = store.optimizeProgress;
  if (!p || p.is_complete) return null;
  const total = p.total_tests ?? 0;
  const pct = total > 0 ? ((p.completed_tests ?? 0) / total) * 100 : (p.progress ?? 0);
  return Math.min(100, Math.max(0, pct));
});
</script>

<template>
  <v-snackbar
    :model-value="shown"
    :timeout="-1"
    location="bottom end"
    variant="tonal"
    rounded="lg"
    class="startup-notice"
  >
    <div class="d-flex align-center ga-3">
      <v-icon v-if="failed" icon="mdi-alert-circle-outline" size="20" />
      <v-progress-circular v-else indeterminate size="18" width="2" />
      <div class="startup-notice__body">
        <div v-if="failed" class="text-body-2 font-weight-medium">{{ t("$vuetify.startService.backgroundFailed") }}</div>
        <div class="text-body-2">{{ text }}</div>
        <v-progress-linear v-if="!failed && progress !== null" :model-value="progress" color="on-surface" height="3" rounded class="mt-1" />
      </div>
      <v-btn v-if="failed" size="small" variant="tonal" @click="backgroundSync">
        {{ t("$vuetify.startService.retry") }}
      </v-btn>
    </div>
  </v-snackbar>
</template>

<style scoped>
.startup-notice :deep(.v-snackbar__wrapper) {
  backdrop-filter: blur(8px);
  background: rgb(var(--v-theme-surface) / 0.92);
}
.startup-notice__body {
  min-width: 220px;
  max-width: 360px;
}
</style>
