<script lang="ts" setup>
import { useLocale } from 'vuetify'
import { Events } from '@wailsio/runtime'
import FlagImg from '~/components/common/FlagImg.vue'
import OptionRow from '~/components/common/OptionRow.vue'
import { GetDNSRelays, GetDNSResolverOptions } from '~/bindings/github.com/lagzap/lagzap-desktop/service'
import type { DNSRelayChoice } from '~/bindings/github.com/lagzap/lagzap/adapter/models'
import type { DnsLookupProtocol } from '~/composables/useSettings'
import { pingColor } from '~/composables/useNetworkMonitor'
import { usePlanAccess } from '~/composables/usePlanAccess'
import { localDigits } from '~/utils/localeFormat'

/** How DNS lookups are done: the protocol (or off), the LagZap server they go
 * through and the provider that answers them. */
const locale = useLocale()
const { t } = locale
const mi = (key: string) => t(`$vuetify.settings.multiInternetPage.${key}`)
const { admin: isAdmin } = usePlanAccess()
const { getNodeLabel } = useNodeLocationLabel()

const { settings, setDnsLookupProtocol, setDnsRelay, setDnsResolver } = useSettings(locale)

const lookupsOff = computed(() => settings.value.dnsLookupProtocol === 'off')

const protocolItems = computed(() =>
  (['auto', 'tcp', 'udp'] as DnsLookupProtocol[]).map((value) => ({
    value,
    title: t(`$vuetify.settings.route.dnsLookupProtocols.${value}`),
  }))
)

// The list is read again each time it opens, so its pings stay current.
const dnsRelays = ref<DNSRelayChoice[]>([])
async function loadDnsRelays() {
  try {
    dnsRelays.value = (await GetDNSRelays()) ?? []
  } catch {
    dnsRelays.value = []
  }
}
const dnsRelayItems = computed(() => {
  const chosen = settings.value.dnsRelay ?? ''
  const items = dnsRelays.value.map((relay) => ({
    value: relay.id,
    title: getNodeLabel(relay.id) || relay.name,
    country: relay.country,
    icon: 'mdi-auto-fix',
    subtitle: relay.available ? '' : mi('dnsRelayNoRoute'),
    latency: relay.available ? Math.round(relay.latency) : 0,
  }))
  if (chosen && !items.some((item) => item.value === chosen)) {
    items.push({
      value: chosen,
      title: getNodeLabel(chosen) || chosen,
      country: '',
      icon: 'mdi-auto-fix',
      subtitle: mi('dnsRelayNoRoute'),
      latency: 0,
    })
  }
  return [
    { value: '', title: mi('dnsRelayAuto'), country: '', icon: 'mdi-auto-fix', subtitle: mi('dnsRelayAutoHint'), latency: 0 },
    { value: 'off', title: mi('dnsRelayOff'), country: '', icon: 'mdi-power', subtitle: mi('dnsRelayOffHint'), latency: 0 },
    ...items,
  ]
})

// "Off" is a choice of the server list: it turns the lookup protocol off.
const dnsRelayValue = computed(() => (lookupsOff.value ? 'off' : (settings.value.dnsRelay ?? '')))
async function chooseDnsRelay(value: string | null) {
  if (value === 'off') return setDnsLookupProtocol('off')
  if (lookupsOff.value) await setDnsLookupProtocol('auto')
  await setDnsRelay(value ?? '')
}

// The allowed list, the default and the one in effect come from the app: they
// depend on the user's country and on being an admin.
const dnsOptions = ref<{ allowed: string[]; current: string; restricted: boolean }>({
  allowed: [],
  current: '',
  restricted: false,
})
const loadDnsOptions = async () => {
  try {
    const options = await GetDNSResolverOptions()
    dnsOptions.value = {
      allowed: options.allowed ?? [],
      current: options.current,
      restricted: options.restricted,
    }
  } catch (error) {
    console.warn('Could not load DNS providers:', error)
  }
}
const dnsResolverItems = computed(() =>
  dnsOptions.value.allowed.map((value) => ({
    value,
    title: t(`$vuetify.settings.route.${dnsOptions.value.restricted ? 'dnsResolversPlain' : 'dnsResolvers'}.${value}`),
  }))
)
const chooseDnsResolver = async (id: string) => {
  await setDnsResolver(id)
  await loadDnsOptions()
}
let offClientInfo: (() => void) | undefined
onMounted(() => {
  void loadDnsRelays()
  void loadDnsOptions()
  offClientInfo = Events.On('client_info', () => void loadDnsOptions())
})
onBeforeUnmount(() => offClientInfo?.())
watch(isAdmin, () => void loadDnsOptions())
</script>

<template>
  <div class="option-list">
    <OptionRow
      :label="mi('dnsRelay')"
      :hint="mi('dnsRelayHint')"
    >
      <v-select
        :model-value="dnsRelayValue"
        :items="dnsRelayItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="option-select"
        :menu-props="{ width: 360 }"
        :aria-label="mi('dnsRelay')"
        @update:menu="(open: boolean) => open && loadDnsRelays()"
        @update:model-value="chooseDnsRelay"
      >
        <template #selection="{ item }">
          <span class="d-inline-flex align-center ga-2 min-w-0">
            <FlagImg
              v-if="item.raw.country"
              :country="item.raw.country"
              :height="14"
            />
            <v-icon
              v-else
              :icon="item.raw.icon"
              size="18"
            />
            <span class="text-truncate">
              {{ item.raw.title }}
            </span>
          </span>
        </template>
        <template #item="{ props: itemProps, item }">
          <v-list-item
            v-bind="itemProps"
            :subtitle="item.raw.subtitle || undefined"
          >
            <template #prepend>
              <span class="dns-relay__lead me-3">
                <FlagImg
                  v-if="item.raw.country"
                  :country="item.raw.country"
                  :height="14"
                />
                <v-icon
                  v-else
                  :icon="item.raw.icon"
                  size="18"
                />
              </span>
            </template>
            <template
              v-if="item.raw.latency > 0"
              #append
            >
              <span
                class="text-body-2 font-weight-medium lz-num ms-4"
                :class="`text-${pingColor(item.raw.latency)}`"
              >
                {{ localDigits(item.raw.latency) }} ms
              </span>
            </template>
          </v-list-item>
        </template>
      </v-select>
    </OptionRow>
    <v-divider />

    <OptionRow
      :label="t('$vuetify.settings.route.dnsLookupProtocol')"
      :hint="t('$vuetify.settings.route.dnsLookupProtocolHint')"
    >
      <v-chip-group
        :model-value="lookupsOff ? undefined : (settings.dnsLookupProtocol ?? 'auto')"
        :disabled="lookupsOff"
        :aria-label="t('$vuetify.settings.route.dnsLookupProtocol')"
        @update:model-value="(v: DnsLookupProtocol | undefined) => v && setDnsLookupProtocol(v)"
      >
        <v-chip
          v-for="item in protocolItems"
          :key="item.value"
          :value="item.value"
          :text="item.title"
          variant="tonal"
          filter
        />
      </v-chip-group>
    </OptionRow>
    <v-divider />

    <OptionRow
      :label="t('$vuetify.settings.route.dnsResolver')"
      :hint="t('$vuetify.settings.route.dnsResolverHint')"
    >
      <v-select
        :model-value="dnsOptions.current"
        :items="dnsResolverItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="option-select"
        :disabled="lookupsOff"
        :aria-label="t('$vuetify.settings.route.dnsResolver')"
        @update:model-value="chooseDnsResolver($event as string)"
      />
    </OptionRow>
  </div>
</template>

<style scoped>
.option-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* Flags and the Automatic icon share one width so names line up. */
.dns-relay__lead {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
}
</style>
