<script lang="ts" setup>
import { useLocale, useTheme } from 'vuetify'
import type { AppThemeSetting } from '~/composables/useSettings'
import SettingRow from '~/components/settings/SettingRow.vue'
import SettingSection from '~/components/settings/SettingSection.vue'
import SettingSegmented from '~/components/settings/SettingSegmented.vue'
import SettingSwitch from '~/components/settings/SettingSwitch.vue'

const locale = useLocale()
const { t } = locale
const theme = useTheme()

const {
  settings,
  setLanguage,
  setTheme,
  setEnglishTitleNames,
  setHideGetStarted,
  setLatinNumbers,
  setSuggestions,
  resetHints,
  getLanguages,
  getThemes,
} = useSettings(locale, theme)

const themeTitles = computed<Record<string, string>>(() => ({
  system: t('$vuetify.settings.systemTheme'),
  light: t('$vuetify.settings.lightTheme'),
  dark: t('$vuetify.settings.darkTheme'),
}))

const themeItems = computed(() =>
  getThemes().map((item) => ({
    value: item.value as AppThemeSetting,
    title: themeTitles.value[item.value] ?? item.value,
  }))
)
</script>

<template>
  <SettingSection
    id="appearance"
    :title="t('$vuetify.settings.appearance')"
  >
    <SettingRow :label="t('$vuetify.settings.language')">
      <v-select
        :model-value="settings.language"
        :items="getLanguages()"
        :return-object="false"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="setting-select"
        :aria-label="t('$vuetify.settings.language')"
        @update:model-value="(value) => void setLanguage(value)"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.theme')">
      <SettingSegmented
        :model-value="settings.theme"
        :items="themeItems"
        :aria-label="t('$vuetify.settings.theme')"
        @update:model-value="(value) => void setTheme(value)"
      />
    </SettingRow>

    <SettingRow
      v-if="locale.current.value !== 'en'"
      sub
      :label="t('$vuetify.settings.englishTitleNames')"
      :hint="t('$vuetify.settings.englishTitleNamesHint')"
    >
      <SettingSwitch
        :model-value="settings.englishTitleNames ?? false"
        :aria-label="t('$vuetify.settings.englishTitleNames')"
        @update:model-value="(value) => void setEnglishTitleNames(value)"
      />
    </SettingRow>

    <SettingRow
      v-if="locale.current.value !== 'en'"
      sub
      :label="t('$vuetify.settings.latinNumbers')"
      :hint="t('$vuetify.settings.latinNumbersHint')"
    >
      <SettingSwitch
        :model-value="settings.latinNumbers ?? false"
        :aria-label="t('$vuetify.settings.latinNumbers')"
        @update:model-value="(value) => void setLatinNumbers(value)"
      />
    </SettingRow>

    <!-- Home's "What do you want to play?": its ✕ turns this off. -->
    <SettingRow
      :label="t('$vuetify.settings.showGetStarted')"
      :hint="t('$vuetify.settings.showGetStartedHint')"
    >
      <SettingSwitch
        :model-value="!settings.hideGetStarted"
        :aria-label="t('$vuetify.settings.showGetStarted')"
        @update:model-value="(value) => void setHideGetStarted(!value)"
      />
    </SettingRow>

    <SettingRow
      :label="t('$vuetify.settings.suggestions')"
      :hint="t('$vuetify.settings.suggestionsHint')"
    >
      <SettingSwitch
        :model-value="settings.suggestions ?? true"
        :aria-label="t('$vuetify.settings.suggestions')"
        @update:model-value="(value) => void setSuggestions(value)"
      />
    </SettingRow>

    <SettingRow
      sub
      :label="t('$vuetify.settings.suggestionsReset')"
    >
      <v-btn
        variant="tonal"
        size="small"
        :disabled="!(settings.dismissedHints ?? []).length"
        @click="resetHints"
      >
        {{ t('$vuetify.settings.reset') }}
      </v-btn>
    </SettingRow>
  </SettingSection>
</template>
