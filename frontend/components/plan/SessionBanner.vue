<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { useStore } from "~/stores";
import { sessionReason } from "~/utils/sessionReason";

/** Shown at the top of every page while the server has not given this app
 * a session: every relay refuses its connections meanwhile, so no game is
 * routed. Go keeps asking by itself; the banner says why it failed. */
const { t } = useLocale();
const store = useStore();

const show = computed(() => store.appReady && store.sessionProblem != null);
const reason = computed(() => {
  const error = store.sessionProblem ?? "";
  const kind = sessionReason(error);
  return kind === "refused" ? t("$vuetify.session.refused", error) : t(`$vuetify.session.${kind}`);
});
</script>

<template>
  <v-expand-transition>
    <v-banner
      v-if="show"
      color="warning"
      lines="two"
      class="session-banner"
    >
      <template #prepend>
        <v-avatar
          color="warning"
          variant="tonal"
          icon="mdi-account-alert-outline" />
      </template>
      <v-banner-text>
        <div class="font-weight-medium">
          {{ t("$vuetify.session.title") }}
        </div>
        <div>
          {{ reason }}
        </div>
      </v-banner-text>
    </v-banner>
  </v-expand-transition>
</template>

<style scoped>
.session-banner :deep(.v-banner-text) {
  padding-inline-end: 8px;
}
</style>
