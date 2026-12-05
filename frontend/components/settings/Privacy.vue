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
  setAllowSendDebugInfo,
  setAllowSendAnonymousData,
  setDiscordPresence,
} = useSettings(locale, theme)
</script>

<template>
  <SettingSection
    id="privacy"
    :title="t('$vuetify.settings.privacy.title')"
  >
    <SettingRow
      :label="t('$vuetify.settings.privacy.allowSendAnonymousData')"
      :hint="t('$vuetify.settings.privacy.allowSendAnonymousDataHint')"
    >
      <SettingSwitch
        :model-value="settings.allowSendAnonymousData"
        :aria-label="t('$vuetify.settings.privacy.allowSendAnonymousData')"
        @update:model-value="setAllowSendAnonymousData"
      />
    </SettingRow>

    <!-- Privacy: whether Discord friends see the game LagZap optimizes. -->
    <SettingRow
      :label="t('$vuetify.settings.discordPresence')"
      :hint="t('$vuetify.settings.discordPresenceHint')"
    >
      <SettingSwitch
        :model-value="settings.discordPresence ?? true"
        :aria-label="t('$vuetify.settings.discordPresence')"
        @update:model-value="(value) => void setDiscordPresence(value)"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.privacy.allowSendDebugInfo')">
      <SettingSwitch
        :model-value="settings.allowSendDebugInfo"
        :aria-label="t('$vuetify.settings.privacy.allowSendDebugInfo')"
        @update:model-value="setAllowSendDebugInfo"
      />
    </SettingRow>
  </SettingSection>
</template>
