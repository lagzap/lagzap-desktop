<script lang="ts" setup>
import { useLocale } from 'vuetify'
import OptionRow from '~/components/common/OptionRow.vue'
import { Events } from '@wailsio/runtime'
import { GetDNSResolverOptions } from '~/bindings/github.com/lagzap/lagzap-desktop/service'
import type { RouteIPSetting, RouteProtocolSetting } from '~/composables/useSettings'
import RouteLevelLock from '~/components/plan/RouteLevelLock.vue'
import { usePlanAccess } from '~/composables/usePlanAccess'

/** Route options on the Internet Routing page, in its option-row style. */
const locale = useLocale()
const { t } = locale

// Basic route level: no live route switching (Go enforces it too). Advanced
// and up unlock it.
const { basicRouteLevel: basicPlan, admin: isAdmin } = usePlanAccess()

const {
  settings,
  setRouteProtocol,
  setRouteIp,
  setRealtimeOptimization,
  setProxyDnsRequests,
  setDnsResolver,
  setAllowLocalRoutes,
  setGamingPriority,
  getRouteProtocolOptions,
  getRouteIpOptions,
} = useSettings(locale)

const protocolItems = computed(() =>
  getRouteProtocolOptions().map((item) => ({
    value: item.value,
    title: t(`$vuetify.settings.route.protocol.${item.value}`),
  }))
)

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
  void loadDnsOptions()
  offClientInfo = Events.On('client_info', () => void loadDnsOptions())
})
onBeforeUnmount(() => offClientInfo?.())
watch(isAdmin, () => void loadDnsOptions())

const ipItems = computed(() =>
  getRouteIpOptions().map((item) => ({
    value: item.value,
    title: t(`$vuetify.settings.route.ip.${item.value}`),
  }))
)
</script>

<template>
  <div class="option-list">
    <OptionRow :label="t('$vuetify.settings.route.networkProtocol')">
      <v-select
        :model-value="settings.routeProtocol"
        :items="protocolItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="option-select"
        :aria-label="t('$vuetify.settings.route.networkProtocol')"
        @update:model-value="setRouteProtocol($event as RouteProtocolSetting)"
      />
    </OptionRow>
    <v-divider />

    <OptionRow :label="t('$vuetify.settings.route.ipVersion')">
      <v-select
        :model-value="settings.routeIp"
        :items="ipItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="option-select"
        :aria-label="t('$vuetify.settings.route.ipVersion')"
        @update:model-value="setRouteIp($event as RouteIPSetting)"
      />
    </OptionRow>
    <v-divider />

    <OptionRow :label="t('$vuetify.settings.route.realTimeOptimization')">
      <v-switch
        :model-value="basicPlan ? false : settings.realtimeOptimization"
        :aria-label="t('$vuetify.settings.route.realTimeOptimization')"
        :disabled="basicPlan"
        density="compact"
        hide-details
        inset
        @update:model-value="(on) => setRealtimeOptimization(!!on)"
      />
      <template
        v-if="basicPlan"
        #below
      >
        <RouteLevelLock />
      </template>
    </OptionRow>
    <v-divider />

    <OptionRow
      :label="t('$vuetify.settings.route.proxyDnsRequests')"
      :hint="t('$vuetify.settings.route.proxyDnsRequestsHint')"
    >
      <v-switch
        :model-value="settings.proxyDnsRequests"
        :aria-label="t('$vuetify.settings.route.proxyDnsRequests')"
        density="compact"
        hide-details
        inset
        @update:model-value="(on) => setProxyDnsRequests(!!on)"
      />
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
        :disabled="!settings.proxyDnsRequests"
        :aria-label="t('$vuetify.settings.route.dnsResolver')"
        @update:model-value="chooseDnsResolver($event as string)"
      />
    </OptionRow>
    <v-divider />

    <OptionRow
      :label="t('$vuetify.settings.route.allowLocalRoutes')"
      :hint="t('$vuetify.settings.route.allowLocalRoutesHint')"
    >
      <v-switch
        :model-value="settings.allowLocalRoutes"
        :aria-label="t('$vuetify.settings.route.allowLocalRoutes')"
        density="compact"
        hide-details
        inset
        @update:model-value="(on) => setAllowLocalRoutes(!!on)"
      />
    </OptionRow>
    <v-divider />

    <OptionRow
      :label="t('$vuetify.settings.route.gamingPriority')"
      :hint="t('$vuetify.settings.route.gamingPriorityHint')"
    >
      <v-switch
        :model-value="settings.gamingPriority"
        :aria-label="t('$vuetify.settings.route.gamingPriority')"
        density="compact"
        hide-details
        inset
        @update:model-value="(on) => setGamingPriority(!!on)"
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
</style>
