<script lang="ts" setup>
import { useLocale } from 'vuetify'
import { ClearDNSCache } from '~/bindings/github.com/lagzap/lagzap-desktop/service';
import SettingRow from '~/components/settings/SettingRow.vue'
import { displayAlert } from '~/composables/alert'

const locale = useLocale()
const { t } = locale

const state = ref<'idle' | 'clearing' | 'cleared'>('idle')
let resetTimer: ReturnType<typeof setTimeout> | undefined

async function clearCache() {
  if (state.value === 'clearing') return
  clearTimeout(resetTimer)
  state.value = 'clearing'
  try {
    await ClearDNSCache()
    state.value = 'cleared'
    displayAlert(t('$vuetify.settings.clearDNSCacheDone'), 'success', 2500)
    resetTimer = setTimeout(() => (state.value = 'idle'), 2500)
  } catch (error) {
    state.value = 'idle'
    const detail = error instanceof Error ? error.message : String(error ?? '')
    const text = t('$vuetify.settings.clearDNSCacheFailed')
    displayAlert(detail ? `${text}: ${detail}` : text, 'error', 5000)
  }
}

onBeforeUnmount(() => clearTimeout(resetTimer))
</script>

<template>
  <SettingRow
    :label="t('$vuetify.settings.DNSCache')"
    :hint="t('$vuetify.settings.clearDNSCacheDescription')"
  >
    <v-btn
      variant="tonal"
      size="small"
      :loading="state === 'clearing'"
      :prepend-icon="state === 'cleared' ? 'mdi-check' : undefined"
      @click="clearCache"
    >
      {{ state === 'cleared' ? t('$vuetify.settings.clearDNSCacheCleared') : t('$vuetify.settings.clearDNSCacheButton') }}
    </v-btn>
  </SettingRow>
</template>
