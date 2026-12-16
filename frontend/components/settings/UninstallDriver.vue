<script lang="ts" setup>
import { useLocale } from 'vuetify'
import { UninstallDriver } from '~/bindings/github.com/lagzap/lagzap-desktop/service';
import SettingRow from '~/components/settings/SettingRow.vue'

const locale = useLocale()
const { t } = locale

const uninstallingDriver = ref(false);
const showDisclaimer = ref(false);

async function uninstallDriver() {
  uninstallingDriver.value = true;
  await UninstallDriver();
  uninstallingDriver.value = false;
  showDisclaimer.value = false;
}

function confirmUninstall() {
  showDisclaimer.value = true;
}
</script>

<template>
  <SettingRow
    :label="t('$vuetify.settings.uninstallDriver')"
    :hint="t('$vuetify.settings.uninstallDriverDescription')"
  >
    <v-btn
      variant="tonal"
      size="small"
      color="error"
      :loading="uninstallingDriver"
      @click="confirmUninstall"
    >{{ t('$vuetify.settings.uninstallDriverButton') }}</v-btn>

    <v-dialog v-model="showDisclaimer" max-width="500" persistent>
      <v-card>
        <v-card-title class="text-title-large text-error">
          <v-icon icon="mdi-alert-circle" class="me-2" />
          {{ t('$vuetify.settings.uninstallDriverDisclaimer') }}
        </v-card-title>

        <v-card-text class="pt-4">
          <p class="text-body-large">
            {{ t('$vuetify.settings.uninstallDriverWarning') }}
          </p>
        </v-card-text>

        <v-card-actions class="justify-end">
          <v-btn
            variant="text"
            :disabled="uninstallingDriver"
            @click="showDisclaimer = false"
          >
            {{ t('$vuetify.settings.uninstallDriverCancel') }}
          </v-btn>

          <v-btn
            color="error"
            variant="elevated"
            :loading="uninstallingDriver"
            @click="uninstallDriver"
          >
            {{ t('$vuetify.settings.uninstallDriverConfirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </SettingRow>
</template>
