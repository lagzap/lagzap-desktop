<script setup lang="ts">
import { computed, ref } from "vue";
import { useLocale } from "vuetify";
import { useUpdater } from "~/composables/useUpdater";
import { releaseNotesHtml } from "~/utils/releaseNotes";

/** A new version downloading, then ready: Restart & apply and the release
 * notes, in the main window (there is no separate update window). */
const { t } = useLocale();
const { status, progress, working, ready, restarting, restartError, dismissedVersion, restart } = useUpdater();

const version = computed(() => status.value?.version ?? "");
const notesHtml = computed(() => releaseNotesHtml(status.value?.notes));
const shown = computed(() => (working.value || ready.value) && dismissedVersion.value !== version.value);
const notesOpen = ref(false);
</script>

<template>
  <v-snackbar :model-value="shown" :timeout="-1" location="bottom start" variant="tonal" rounded="lg" class="update-banner">
    <div class="d-flex align-center ga-3">
      <v-icon :icon="ready ? 'mdi-update' : 'mdi-download-outline'" size="20" />
      <div class="update-banner__body">
        <template v-if="ready">
          <div class="text-body-2 font-weight-medium">{{ t("$vuetify.updater.ready", version) }}</div>
          <div class="text-caption text-medium-emphasis">{{ t("$vuetify.updater.readyHint") }}</div>
          <div v-if="restartError" class="text-caption">{{ restartError }}</div>
        </template>
        <template v-else>
          <div class="text-body-2">{{ t("$vuetify.updater.downloading", version) }}</div>
          <v-progress-linear
            :model-value="progress ?? 0"
            :indeterminate="progress === null || status?.state !== 'downloading'"
            color="on-surface"
            height="3"
            rounded
            class="mt-1"
          />
        </template>
      </div>
      <template v-if="ready">
        <v-btn size="small" variant="text" @click="notesOpen = true">{{ t("$vuetify.updater.whatsNew") }}</v-btn>
        <v-btn size="small" variant="text" @click="dismissedVersion = version">{{ t("$vuetify.updater.later") }}</v-btn>
        <v-btn size="small" variant="tonal" :loading="restarting" @click="restart">{{ t("$vuetify.updater.restart") }}</v-btn>
      </template>
    </div>
  </v-snackbar>

  <v-dialog v-model="notesOpen" max-width="560" scrollable>
    <v-card :title="t('$vuetify.updater.notesTitle', version)">
      <v-card-text>
        <!-- releaseNotesHtml escapes HTML before formatting -->
        <div v-if="notesHtml" class="release-notes text-body-2" v-html="notesHtml" />
        <div v-else class="text-body-2 text-medium-emphasis">{{ t("$vuetify.updater.noNotes") }}</div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="notesOpen = false">{{ t("$vuetify.updater.close") }}</v-btn>
        <v-btn variant="tonal" :loading="restarting" @click="restart">{{ t("$vuetify.updater.restart") }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.update-banner :deep(.v-snackbar__wrapper) {
  backdrop-filter: blur(8px);
  background: rgb(var(--v-theme-surface) / 0.92);
}
.update-banner__body {
  min-width: 200px;
  max-width: 320px;
}
.release-notes :deep(h1),
.release-notes :deep(h2),
.release-notes :deep(h3) {
  font-size: 0.95rem;
  font-weight: 600;
  margin: 12px 0 4px;
}
.release-notes :deep(ul) {
  padding-inline-start: 20px;
  margin: 0 0 8px;
}
.release-notes :deep(p) {
  margin: 0 0 8px;
}
.release-notes :deep(code) {
  font-size: 0.85em;
}
</style>
