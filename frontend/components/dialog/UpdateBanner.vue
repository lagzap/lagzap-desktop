<script setup lang="ts">
import { computed, ref } from "vue";
import { useLocale } from "vuetify";
import { useUpdater } from "~/composables/useUpdater";
import { releaseNotesHtml } from "~/utils/releaseNotes";

/** A new version downloading, then ready: Restart & apply and the release
 * notes, in the main window (there is no separate update window). It can be
 * minimized to a small button (it starts minimized), or put off with Later for
 * this version. */
const { t } = useLocale();
const { status, progress, working, ready, restarting, restartError, dismissedVersion, startupUpdate, restart } = useUpdater();

const version = computed(() => status.value?.version ?? "");
const shownVersion = computed(() => `\u2066${version.value}\u2069`);
const notesHtml = computed(() => releaseNotesHtml(status.value?.notes));
const active = computed(
  () => (working.value || ready.value) && dismissedVersion.value !== version.value && !startupUpdate.value,
);
const minimized = ref(true);
const notesOpen = ref(false);
const percent = computed(() => Math.round(progress.value ?? 0));
</script>

<template>
  <Teleport to="body">
    <v-btn
      v-if="active && minimized"
      class="update-fab"
      theme="dark"
      rounded="xl"
      elevation="8"
      :prepend-icon="ready ? 'mdi-update' : 'mdi-download-outline'"
      @click="minimized = false"
    >
      {{ ready ? t("$vuetify.updater.readyShort") : t("$vuetify.updater.downloadingShort", percent) }}
    </v-btn>
  </Teleport>

  <v-snackbar
    :model-value="active && !minimized"
    :timeout="-1"
    location="bottom start"
    rounded="xl"
    theme="dark"
    class="update-banner"
    content-class="update-banner__content"
  >
    <div class="d-flex align-start ga-3">
      <v-icon :icon="ready ? 'mdi-update' : 'mdi-download-outline'" size="20" class="mt-1" />
      <div class="update-banner__body">
        <template v-if="ready">
          <div class="text-body-medium font-weight-medium">{{ t("$vuetify.updater.ready", shownVersion) }}</div>
          <div class="text-body-small text-medium-emphasis">{{ t("$vuetify.updater.readyHint") }}</div>
          <div v-if="restartError" class="text-body-small">{{ restartError }}</div>
        </template>
        <template v-else>
          <div class="text-body-medium">{{ t("$vuetify.updater.downloading", shownVersion) }}</div>
          <v-progress-linear
            :model-value="progress ?? 0"
            :indeterminate="progress === null || status?.state !== 'downloading'"
            color="on-surface"
            height="3"
            rounded="xl"
            class="mt-2"
          />
        </template>
      </div>
      <v-btn color="on-surface"
        icon="mdi-window-minimize"
        size="x-small"
        variant="text"
        :aria-label="t('$vuetify.updater.minimize')"
        @click="minimized = true"
      />
    </div>
    <div v-if="ready" class="d-flex justify-end flex-wrap ga-1 mt-2">
      <v-btn color="on-surface" size="small" variant="text" @click="notesOpen = true">{{ t("$vuetify.updater.whatsNew") }}</v-btn>
      <v-btn color="on-surface" size="small" variant="text" @click="dismissedVersion = version">{{ t("$vuetify.updater.later") }}</v-btn>
      <v-btn color="on-surface" size="small" variant="tonal" :loading="restarting" @click="restart">{{ t("$vuetify.updater.restart") }}</v-btn>
    </div>
  </v-snackbar>

  <v-dialog v-model="notesOpen" max-width="560" scrollable>
    <v-card :title="t('$vuetify.updater.notesTitle', shownVersion)">
      <v-card-text>
        <!-- releaseNotesHtml escapes HTML before formatting -->
        <div v-if="notesHtml" class="release-notes text-body-medium" v-html="notesHtml" />
        <div v-else class="text-body-medium text-medium-emphasis">{{ t("$vuetify.updater.noNotes") }}</div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn color="on-surface" variant="text" @click="notesOpen = false">{{ t("$vuetify.updater.close") }}</v-btn>
        <v-btn color="on-surface" variant="tonal" :loading="restarting" @click="restart">{{ t("$vuetify.updater.restart") }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style>
/* Unscoped: the snackbar is teleported, so a scoped selector can miss it. */
.v-snackbar__wrapper.update-banner__content {
  /* Dark glass in both themes: 75% black, blurred. */
  background: rgba(0, 0, 0, 0.75) !important;
  color: #fff !important;
  backdrop-filter: blur(10px);
}
</style>

<style scoped>
.update-banner__body {
  flex: 1;
  min-width: 220px;
  max-width: 340px;
}
.update-fab {
  position: fixed !important;
  inset-inline-start: 16px;
  bottom: 16px;
  z-index: 2400;
  background: rgba(0, 0, 0, 0.75) !important;
  color: #fff !important;
  backdrop-filter: blur(10px);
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
