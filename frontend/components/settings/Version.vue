<script lang="ts" setup>
import { useLocale } from 'vuetify'
import { GetVersion } from '~/bindings/github.com/lagzap/lagzap-desktop/service';
import SettingRow from '~/components/settings/SettingRow.vue'

const locale = useLocale()
const { t } = locale

const version = ref('…')
const { checking, checkForUpdate } = useUpdateCheck(t)

onMounted(async () => {
  try {
    version.value = (await GetVersion()) || 'unknown'
  } catch {
    version.value = 'unknown'
  }
})
</script>

<template>
  <SettingRow
    :label="t('$vuetify.settings.version')"
    :hint="t('$vuetify.settings.versionDescription', `\u2066${version}\u2069`)"
  >
    <v-btn
      variant="tonal"
      size="small"
      :disabled="checking"
      @click="checkForUpdate"
    >{{ t('$vuetify.settings.checkForUpdate') }}</v-btn>
  </SettingRow>
</template>
