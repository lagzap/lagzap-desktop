<script lang="ts" setup>
import { useLocale, useTheme } from 'vuetify'

const locale = useLocale()
const { t } = locale
const theme = useTheme()

const {
  settings,
  setLanguage,
  setTheme,
  setAllowSendDebugInfo,
  setAllowSendAnonymousData,
  setLaunchOnStartup,
  setLaunchOnStartupMinimize,
  setActiveOnStart,
  setFastStart,
  setEnglishTitleNames,
  setHideGetStarted,
  setLatinNumbers,
  setDiscordPresence,
  setSuggestions,
  resetHints,
  getLanguages,
  getThemes,
} = useSettings(locale, theme)
</script>

<template>
  <v-card
    :title="t('$vuetify.settings.generalSettings')"
    flat
    class="mt-3 bg-transparent"
    max-width="500"
  >
    <v-card-text class="pb-0 pt-3">
      <v-select
        :model-value="settings.language"
        :items="getLanguages()"
        :return-object="false"
        item-value="value"
        item-title="title"
        :label="t('$vuetify.settings.language')"
        density="comfortable"
        variant="outlined"
        :class="locale.current.value === 'en' ? 'mb-4' : 'mb-1'"
        @update:model-value="(value) => void setLanguage(value)"
      />
      <v-checkbox
        v-if="locale.current.value !== 'en'"
        :label="t('$vuetify.settings.englishTitleNames')"
        :hint="t('$vuetify.settings.englishTitleNamesHint')"
        :model-value="settings.englishTitleNames ?? false"
        persistent-hint
        density="compact"
        class="mb-4"
        @update:model-value="(value) => void setEnglishTitleNames(!!value)"
      />
      <v-checkbox
        v-if="locale.current.value !== 'en'"
        :label="t('$vuetify.settings.latinNumbers')"
        :hint="t('$vuetify.settings.latinNumbersHint')"
        :model-value="settings.latinNumbers ?? false"
        persistent-hint
        density="compact"
        class="mb-4"
        @update:model-value="(value) => void setLatinNumbers(!!value)"
      />
      <!-- Home's "What do you want to play?": its ✕ turns this off. -->
      <v-checkbox
        :label="t('$vuetify.settings.showGetStarted')"
        :hint="t('$vuetify.settings.showGetStartedHint')"
        :model-value="!settings.hideGetStarted"
        persistent-hint
        density="compact"
        class="mb-4"
        @update:model-value="(value) => void setHideGetStarted(!value)"
      />

      <v-select
        :model-value="settings.theme"
        :items="getThemes().map(theme => ({
          ...theme,
          title: theme.value === 'system' ? t('$vuetify.settings.systemTheme') :
                 theme.value === 'light' ? t('$vuetify.settings.lightTheme') :
                 t('$vuetify.settings.darkTheme')
        }))"
        :return-object="false"
        item-value="value"
        item-title="title"
        :label="t('$vuetify.settings.theme')"
        density="comfortable"
        variant="outlined"
        class="mb-6"
        @update:model-value="(value) => void setTheme(value)"
      />

      <!-- Tips on profiles: another or a faster internet, multipath. -->
      <v-checkbox
        persistent-hint
        density="compact"
        class="mb-1"
        :label="t('$vuetify.settings.suggestions')"
        :hint="t('$vuetify.settings.suggestionsHint')"
        :model-value="settings.suggestions ?? true"
        @update:model-value="(value) => void setSuggestions(!!value)"
      />
      <v-btn
        variant="text"
        size="small"
        color="primary"
        prepend-icon="mdi-restore"
        class="text-none mb-5"
        :disabled="!(settings.dismissedHints ?? []).length"
        @click="resetHints"
      >
        {{ t('$vuetify.settings.suggestionsReset') }}
      </v-btn>

      <v-card-subtitle class="px-0 mb-1">
        {{ t('$vuetify.settings.privacy.title') }}
      </v-card-subtitle>
      <v-checkbox
        hide-details
        class="mb-1"
        :label="t('$vuetify.settings.privacy.allowSendDebugInfo')"
        :model-value="settings.allowSendDebugInfo"
        @update:model-value="setAllowSendDebugInfo"
      />
      <v-checkbox
        persistent-hint
        class="mb-1"
        :hint="t('$vuetify.settings.privacy.allowSendAnonymousDataHint')"
        :label="t('$vuetify.settings.privacy.allowSendAnonymousData')"
        :model-value="settings.allowSendAnonymousData"
        @update:model-value="setAllowSendAnonymousData"
      />
      <!-- Privacy: whether Discord friends see the game LagZap optimizes. -->
      <v-checkbox
        persistent-hint
        class="mb-5"
        :label="t('$vuetify.settings.discordPresence')"
        :hint="t('$vuetify.settings.discordPresenceHint')"
        :model-value="settings.discordPresence ?? true"
        @update:model-value="(value) => void setDiscordPresence(!!value)"
      />

      <v-card-subtitle class="px-0 mb-1">
        {{ t('$vuetify.settings.startup.title') }}
      </v-card-subtitle>
      <v-checkbox
        hide-details
        class="mb-1"
        :label="t('$vuetify.settings.startup.launchOnStartup')"
        :model-value="settings.launchOnStartup"
        @update:model-value="setLaunchOnStartup"
      />
      <v-checkbox
        hide-details
        class="mb-1"
        :disabled="!settings.launchOnStartup"
        :label="t('$vuetify.settings.startup.launchOnStartupMinimize')"
        :model-value="settings.launchOnStartupMinimize"
        @update:model-value="setLaunchOnStartupMinimize"
      />
      <v-checkbox
        hide-details
        :label="t('$vuetify.settings.startup.activeOnStart')"
        :model-value="settings.activeOnStart"
        @update:model-value="setActiveOnStart"
      />
      <v-checkbox
        hide-details
        :label="t('$vuetify.settings.startup.fastStart')"
        :model-value="settings.fastStart !== false"
        @update:model-value="setFastStart"
      />
    </v-card-text>
  </v-card>
</template>
