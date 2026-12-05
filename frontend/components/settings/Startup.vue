<script lang="ts" setup>
import { useLocale, useTheme } from 'vuetify'
import SettingRow from '~/components/settings/SettingRow.vue'
import SettingSection from '~/components/settings/SettingSection.vue'
import SettingSwitch from '~/components/settings/SettingSwitch.vue'

const locale = useLocale()
const { t } = locale
const theme = useTheme()

const {
  settings,
  setLaunchOnStartup,
  setLaunchOnStartupMinimize,
  setActiveOnStart,
  setFastStart,
} = useSettings(locale, theme)
</script>

<template>
  <SettingSection
    id="startup"
    :title="t('$vuetify.settings.startup.title')"
  >
    <SettingRow :label="t('$vuetify.settings.startup.launchOnStartup')">
      <SettingSwitch
        :model-value="settings.launchOnStartup"
        :aria-label="t('$vuetify.settings.startup.launchOnStartup')"
        @update:model-value="setLaunchOnStartup"
      />
    </SettingRow>

    <SettingRow
      sub
      :label="t('$vuetify.settings.startup.launchOnStartupMinimize')"
    >
      <SettingSwitch
        :model-value="settings.launchOnStartupMinimize"
        :aria-label="t('$vuetify.settings.startup.launchOnStartupMinimize')"
        :disabled="!settings.launchOnStartup"
        @update:model-value="setLaunchOnStartupMinimize"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.startup.activeOnStart')">
      <SettingSwitch
        :model-value="settings.activeOnStart"
        :aria-label="t('$vuetify.settings.startup.activeOnStart')"
        @update:model-value="setActiveOnStart"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.startup.fastStart')">
      <SettingSwitch
        :model-value="settings.fastStart !== false"
        :aria-label="t('$vuetify.settings.startup.fastStart')"
        @update:model-value="setFastStart"
      />
    </SettingRow>
  </SettingSection>
</template>
