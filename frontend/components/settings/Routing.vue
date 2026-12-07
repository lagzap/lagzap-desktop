<script lang="ts" setup>
import { useLocale } from 'vuetify'
import OptionRow from '~/components/common/OptionRow.vue'
import type { RouteIPSetting, RouteProtocolSetting } from '~/composables/useSettings'
import { usePlanAccess } from '~/composables/usePlanAccess'

/** Route options on the Internet Routing page, in its option-row style. */
const locale = useLocale()
const { t } = locale

// Basic route level: no live route switching (Go enforces it too). Advanced
// and up unlock it.
const plan = usePlanAccess()
const basicPlan = computed(() => !plan.admin.value && plan.limits.value?.max_hops === 1)
const unlockAdvanced = () => plan.openUpgrade({ option: 'max_hops', value: 2 })

const {
  settings,
  setRouteProtocol,
  setRouteIp,
  setRealtimeOptimization,
  setProxyDnsRequests,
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
        <div class="option-lock">
          <v-icon
            icon="mdi-lock"
            size="13"
          />
          <span class="option-lock__text">
            {{ t('$vuetify.settings.route.basicLimit') }}
          </span>
          <v-btn
            size="x-small"
            variant="tonal"
            color="amber"
            prepend-icon="mdi-cart-outline"
            class="option-lock__btn"
            @click="unlockAdvanced"
          >
            {{ t('$vuetify.plan.unlock') }}
          </v-btn>
        </div>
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

.option-lock {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.option-lock__text {
  flex: 1 1 auto;
}

.option-lock__btn {
  letter-spacing: normal;
  text-transform: none;
}
</style>
