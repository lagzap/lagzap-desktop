<script lang="ts" setup>
import { onMounted } from "vue";
import { useLocale } from "vuetify";
import { GetCoreVersion, GetVersion } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { useStartup } from "~/composables/useStartup";
import { signOut } from "~/composables/useAuthSession";
import { useUpdater } from "~/composables/useUpdater";

const router = useRouter();
const route = useRoute();
const store = useStore();
const locale = useLocale();
const { t } = locale;
/** Open splash without ReloadService — use ?preview=1 from the app menu. */
const isPreview = computed(
  () => route.query.preview === "1" || route.query.preview === "true"
);
/** An update found at start: its download shows here, then LagZap restarts. */
const { startupUpdate, status: updateStatus, progress: updateProgress, restarting: updateRestarting } = useUpdater();
const updateVersion = computed(() => `\u2066${updateStatus.value?.version ?? ""}\u2069`);
const updateDownloading = computed(() => updateStatus.value?.state === "downloading");

/** The analysis finished: the app opens next, so it already reads as ready. */
const optimizeComplete = computed(() => store.optimizeProgress?.is_complete === true);

const showStartupOptimize = computed(
  () =>
    !isPreview.value &&
    !store.appReady &&
    !store.startupOptimizeDone &&
    store.optimizeProgress != null &&
    !optimizeComplete.value
);

const showStartupReady = computed(
  () =>
    !isPreview.value &&
    !store.appReady &&
    (store.startupOptimizeDone || optimizeComplete.value)
);

/** Spin/arcs only until optimize/analysis finishes — not through StartProxy. */
const logoLoading = computed(
  () =>
    !isPreview.value &&
    !store.appReady &&
    !store.startupOptimizeDone &&
    !store.error &&
    (!store.startupCanceled || startupUpdate.value)
);

const optimizeRealPct = computed(() => {
  const p = store.optimizeProgress;
  if (!p) return 0;
  const total = p.total_tests ?? 0;
  if (total > 0) {
    return Math.min(100, Math.max(0, ((p.completed_tests ?? 0) / total) * 100));
  }
  return Math.min(100, Math.max(0, p.progress ?? 0));
});
const optimizeDisplayPct = usePsychoProgress(
  optimizeRealPct,
  showStartupOptimize
);
definePageMeta({
  layout: "start",
  sanctum: {
    excluded: true,
  },
});

/** This build's version, small at the bottom of the splash. */
const appVersion = ref("");
const coreVersion = ref("");
onMounted(async () => {
  try {
    appVersion.value = (await GetVersion()) || "";
    coreVersion.value = (await GetCoreVersion()) || "";
  } catch {
    // unknown: nothing shown
  }
});

const { isAuthenticated } = useSanctumAuth();
const {
  errorStatusCode,
  errorStatusText,
  driverDialog,
  installDisclaimerDialog,
  installingDriver,
  installingDriverErrorDialog,
  retryingInstallDriver,
  redirecting,
  cachedLoading,
  launch,
  start,
  retryStartup,
  installDriver,
  retryInstallDriver,
} = useStartup();

onMounted(async () => {
  await nextTick();
  if (isPreview.value) {
    store.loading = false;
    return;
  }
  // A fresh snapshot opens the app at once; the startup goes on behind it.
  await launch();
});

async function leavePreview() {
  await router.replace({ name: "index" });
}

async function runStartupFromPreview() {
  await router.replace({ name: "start-service" });
  await start();
}

const showCancelStartup = computed(
  () =>
    !cachedLoading.value &&
    store.loading &&
    !store.error &&
    !showStartupOptimize.value &&
    !showStartupReady.value &&
    !startupUpdate.value &&
    !redirecting.value,
);

/** The status line changes with a fade through: the old one out, then the new one in. */
const statusKey = computed(() =>
  startupUpdate.value ? "update" : cachedLoading.value ? "cached" : showStartupOptimize.value ? "optimize" : showStartupReady.value ? "ready" : "other",
);

async function handleCancelStartup() {
  await store.cancelStartup();
}
</script>

<template>
  <div>
    <LagZapAnimatedLogo :loading="logoLoading" />
    <div class="status-container text-center">
      <v-card-title>
        <LogoName />
      </v-card-title>

      <Transition name="lz-fade" mode="out-in">
      <div :key="statusKey">
      <!-- An update found at start: downloads here, then restarts to apply it. -->
      <template v-if="startupUpdate">
        <v-card-subtitle class="text-body-large text-center text-medium-emphasis">
          {{ updateRestarting || updateStatus?.state === "ready"
            ? t("$vuetify.updater.restarting")
            : t("$vuetify.updater.downloading", updateVersion) }}
        </v-card-subtitle>
        <v-progress-linear
          color="primary"
          :model-value="updateProgress ?? 0"
          :indeterminate="!updateDownloading || updateProgress === null"
          rounded
          height="4"
          class="mt-2"
        />
      </template>
      <!-- A start from saved data: one loading line, then the app. -->
      <template v-else-if="cachedLoading">
        <v-card-subtitle class="text-body-large text-center text-medium-emphasis">
          {{ t("$vuetify.startService.loadingData") }}
        </v-card-subtitle>
      </template>
      <!-- Optimizing state content -->
      <template v-else-if="showStartupOptimize">
        <v-card-subtitle class="text-body-large text-accent text-center">
          {{ t("$vuetify.startService.advancedRoutingAnalysisInProgress") }}
        </v-card-subtitle>
        <v-progress-linear color="primary" :model-value="optimizeDisplayPct" rounded height="4" class="mt-2" />
      </template>
      <template v-else-if="showStartupReady">
        <v-card-subtitle class="text-body-large text-success text-center">
          {{ t("$vuetify.service.ready") }}
        </v-card-subtitle>
      </template>
      <!-- Non-optimizing state content -->
      <template v-else>
        <template v-if="isPreview">
          <v-card-subtitle class="text-body-large text-center text-medium-emphasis">
            {{ t('$vuetify.startService.previewMode') }}
          </v-card-subtitle>
          <div class="d-flex justify-center mt-3" style="gap: 0.75rem">
            <v-btn color="on-surface" density="comfortable" variant="tonal" @click="leavePreview">
              {{ t('$vuetify.startService.backToApp') }}
            </v-btn>
            <v-btn color="primary" density="comfortable" variant="tonal" @click="runStartupFromPreview">
              {{ t('$vuetify.startService.runStartup') }}
            </v-btn>
          </div>
        </template>
        <template v-else>
        <v-card-subtitle
          v-if="store.error && errorStatusText"
          class="text-body-large text-center"
          :class="isAuthenticated ? 'text-error' : 'text-warning'"
        >
          <template v-if="errorStatusCode">{{ errorStatusCode }}   </template>{{ errorStatusText }}
        </v-card-subtitle>
        <v-card-subtitle
          v-else-if="store.serviceReady && store.error"
          class="text-body-large text-error text-center"
        >
          {{ t("$vuetify.status.coordinationFailed") }}
        </v-card-subtitle>
        <v-card-subtitle v-else class="text-body-large text-center" :class="{
          'text-error': store.error,
          'text-warning': store.startupCanceled,
          'text-success': !store.error && !store.startupCanceled && store.serviceReady,
        }">
          {{ store.statusMessage }}
        </v-card-subtitle>

        <div v-if="showCancelStartup" class="d-flex justify-center mt-3">
          <v-btn color="on-surface" density="comfortable" variant="tonal" @click="handleCancelStartup">
            {{ t("$vuetify.startService.cancelStartup") }}
          </v-btn>
        </div>
        <div v-else-if="store.error || store.startupCanceled" class="d-flex justify-center mt-3" style="gap: 1rem">
          <v-btn v-if="store.error && isAuthenticated" color="warning" density="comfortable" variant="tonal"
            @click="signOut">
            {{ t("$vuetify.startService.logout") }}
          </v-btn>
          <v-btn color="info" density="comfortable" variant="tonal" :loading="store.loading"
            @click="retryStartup">
            {{ t("$vuetify.startService.retry") }}
          </v-btn>
        </div>
        </template>
      </template>
      </div>
      </Transition>
    </div>
    <div v-if="appVersion" class="splash-version">v{{ appVersion }}<template v-if="coreVersion">   {{ coreVersion }}</template></div>
    <v-dialog v-model="driverDialog" width="500" persistent>
      <v-card :title="t('$vuetify.startService.installLagZapDriver')">
        <v-card-text>
          {{ t('$vuetify.service.driverMustBeInstalled') }}
          <br />
          <v-alert size="dense" variant="tonal" color="info" class="mt-5">
            {{ t('$vuetify.startService.driverInfo') }}
          </v-alert>
        </v-card-text>
        <template #actions>
          <v-dialog v-model="installDisclaimerDialog" max-width="550">
            <template #activator="{ props: activatorProps }">
              <v-btn size="x-large" color="success" block variant="elevated" :disabled="installDisclaimerDialog"
                v-bind="activatorProps" :loading="installingDriver">
                {{ t('$vuetify.startService.installDriver') }}
              </v-btn>
            </template>

            <v-card :title="t('$vuetify.startService.installDriverDisclaimer')">
              <v-card-text class="pt-4">
                <p class="text-body-large">
                  {{ t('$vuetify.startService.installDriverWarning') }}
                </p>
              </v-card-text>

              <v-card-actions class="justify-end">
                <v-btn color="green" variant="elevated" size="large" block :loading="installingDriver"
                  @click="installDriver">
                  {{ t('$vuetify.startService.installDriverConfirm') }}
                </v-btn>
              </v-card-actions>
            </v-card>
          </v-dialog>
        </template>
      </v-card>
    </v-dialog>

    <v-dialog v-model="installingDriverErrorDialog" width="500" persistent>
      <v-card :title="t('$vuetify.startService.failedToInstallDriver')">
        <v-card-text>
          {{ t('$vuetify.startService.failedToInstallDriverDescription') }}
        </v-card-text>
        <template #actions>
          <v-btn color="error" variant="elevated" size="large" block @click="retryInstallDriver">
            {{ t('$vuetify.startService.retry') }}
          </v-btn>
        </template>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.status-container {
  position: fixed;
  top: calc(50% + 110px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 1002;
}

.splash-version {
  position: fixed;
  bottom: 12px;
  left: 0;
  right: 0;
  text-align: center;
  z-index: 1002;
  font-size: 0.6875rem;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.38);
  pointer-events: none;
  user-select: none;
}

.status-container :deep(.v-card-title) {
  margin-top: 0.75rem;
  padding-top: 0;
  padding-bottom: 0.5rem;
}

.lagzap-name {
  font-weight: 600;
  font-size: 1.5rem;
}

.lagzap-name {
  font-weight: 600;
  font-size: 1.5rem;
}
</style>
