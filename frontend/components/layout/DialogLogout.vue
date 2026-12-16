<script setup lang="ts">
import { useLocale } from "vuetify";
import { signOut } from "~/composables/useAuthSession";

const { t } = useLocale();
const open = defineModel<boolean>({ required: false, default: false });
const busy = ref(false);
const cancelBtn = ref<{ $el?: HTMLElement } | null>(null);

async function confirmLogout() {
  busy.value = true;
  try {
    await signOut();
  } finally {
    busy.value = false;
    open.value = false;
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="400" @after-enter="cancelBtn?.$el?.focus()">
    <v-card rounded="xl">
      <v-card-item>
        <template #prepend>
          <v-avatar color="error" variant="tonal" icon="mdi-logout" />
        </template>
        <v-card-title class="text-wrap">{{ t("$vuetify.navigation.logoutConfirm.title") }}</v-card-title>
      </v-card-item>
      <v-card-text class="text-body-medium text-medium-emphasis">
        {{ t("$vuetify.navigation.logoutConfirm.text") }}
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn ref="cancelBtn" variant="tonal" :disabled="busy" @click="open = false">
          {{ t("$vuetify.navigation.logoutConfirm.cancel") }}
        </v-btn>
        <v-btn color="error" variant="text" :loading="busy" @click="confirmLogout">
          {{ t("$vuetify.navigation.logoutConfirm.confirm") }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
