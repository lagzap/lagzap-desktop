<script lang="ts" setup>
import { useLocale } from 'vuetify'
import { GetVersion } from '~/bindings/github.com/lagzap/lagzap-desktop/service';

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
  <v-card
    :title="t('$vuetify.settings.version')"
    flat
    class="mt-3 bg-transparent"
    max-width="500"
  >
    <v-card-text class="pb-0">
      <v-card-subtitle class="px-0 my-3 text-wrap">
        {{ t('$vuetify.settings.versionDescription', `\u2066${version}\u2069`) }}
      </v-card-subtitle>

      <v-btn
        variant="tonal"
        color="default"
        class="mb-3"
        :disabled="checking"
        @click="checkForUpdate"
      >{{ t('$vuetify.settings.checkForUpdate') }}</v-btn>
    </v-card-text>
  </v-card>
</template>
