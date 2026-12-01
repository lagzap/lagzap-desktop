<script setup lang="ts">
import { useLocale } from "vuetify";
import { useAppClosing } from "~/composables/useAppClosing";

const { t } = useLocale();
const { closing } = useAppClosing();
</script>

<template>
  <v-dialog :model-value="closing" persistent no-click-animation max-width="360" class="app-closing">
    <v-card rounded="lg">
      <v-card-text class="d-flex align-center ga-4 py-6">
        <v-progress-circular indeterminate size="28" width="3" />
        <div>
          <div class="text-body-1 font-weight-medium">{{ t("$vuetify.navigation.closing.title") }}</div>
          <div class="text-body-2 text-medium-emphasis">{{ t("$vuetify.navigation.closing.text") }}</div>
        </div>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.app-closing {
  z-index: 3000 !important;
}
</style>
