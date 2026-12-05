<script lang="ts" setup>
import { useLocale, useTheme } from 'vuetify'
import SettingRow from '~/components/settings/SettingRow.vue'
import SettingSwitch from '~/components/settings/SettingSwitch.vue'

const locale = useLocale()
const { t } = locale
const theme = useTheme()

const { settings, setGpuAcceleration } = useSettings(locale, theme)
</script>

<template>
  <SettingRow :label="t('$vuetify.settings.other.disableGPUAcceleration')">
    <SettingSwitch
      :model-value="!settings.gpuAcceleration"
      :aria-label="t('$vuetify.settings.other.disableGPUAcceleration')"
      @update:model-value="(value) => setGpuAcceleration(!value)"
    />
  </SettingRow>
</template>
