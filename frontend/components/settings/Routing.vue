<script lang="ts" setup>
import { useLocale } from 'vuetify'
import SettingRow from '~/components/settings/SettingRow.vue'
import SettingSection from '~/components/settings/SettingSection.vue'
import SettingSegmented from '~/components/settings/SettingSegmented.vue'
import SettingSwitch from '~/components/settings/SettingSwitch.vue'
import type {
  RouteAccuracySetting,
  RouteIPSetting,
  RouteProtocolSetting,
} from '~/composables/useSettings'
import {
  INTERNET_PING_TARGET_BEST,
  INTERNET_PING_TARGETS,
  internetPingTargetLabel,
  type InternetPingTargetId,
} from '~/composables/internetPingTargets'

import { usePlanAccess } from '~/composables/usePlanAccess'

const locale = useLocale()
const { t } = locale

// Basic route level: no live route switching, accuracy up to Medium (Go
// enforces it too). Advanced and up unlock both.
const plan = usePlanAccess()
const basicPlan = computed(() => !plan.admin.value && plan.limits.value?.max_hops === 1)
const ACCURACY_ORDER: RouteAccuracySetting[] = ['veryLow', 'low', 'medium', 'high']
const allowedAccuracy = (value: RouteAccuracySetting) =>
  !basicPlan.value || ACCURACY_ORDER.indexOf(value) <= ACCURACY_ORDER.indexOf('medium')
const shownAccuracy = computed(() => {
  const value = settings.value.routeAccuracy
  return value && !allowedAccuracy(value) ? 'medium' : value
})
const unlockAdvanced = () => plan.openUpgrade({ option: 'max_hops', value: 2 })

const {
  settings,
  setRouteAccuracy,
  setRouteProtocol,
  setRouteIp,
  setRealtimeOptimization,
  setProxyDnsRequests,
  setAllowLocalRoutes,
  setInternetPingTarget,
  setGamingPriority,
  getRouteAccuracyOptions,
  getRouteProtocolOptions,
  getRouteIpOptions,
} = useSettings(locale)

const accuracyItems = computed(() =>
  getRouteAccuracyOptions().map((item) => {
    const value = item.value as RouteAccuracySetting
    const allowed = allowedAccuracy(value)
    return {
      value,
      title: t(`$vuetify.settings.route.accuracy.${value}`),
      disabled: !allowed,
      locked: !allowed,
    }
  })
)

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

const internetPingTargetItems = computed(() => [
  {
    value: INTERNET_PING_TARGET_BEST,
    title: internetPingTargetLabel(INTERNET_PING_TARGET_BEST, t),
  },
  ...INTERNET_PING_TARGETS.map((item) => ({
    value: item.id,
    title: internetPingTargetLabel(item.id, t),
  })),
])
</script>

<template>
  <SettingSection
    id="routing"
    :title="t('$vuetify.settings.route.routeSettings')"
  >
    <SettingRow :label="t('$vuetify.settings.route.routeOptimizationAccuracy')">
      <SettingSegmented
        :model-value="shownAccuracy"
        :items="accuracyItems"
        :aria-label="t('$vuetify.settings.route.accuracy.label')"
        @update:model-value="setRouteAccuracy"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.route.networkProtocol')">
      <v-select
        :model-value="settings.routeProtocol"
        :items="protocolItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="setting-select"
        :aria-label="t('$vuetify.settings.route.networkProtocol')"
        @update:model-value="setRouteProtocol($event as RouteProtocolSetting)"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.route.ipVersion')">
      <v-select
        :model-value="settings.routeIp"
        :items="ipItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="setting-select"
        :aria-label="t('$vuetify.settings.route.ipVersion')"
        @update:model-value="setRouteIp($event as RouteIPSetting)"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.route.realTimeOptimization')">
      <SettingSwitch
        :model-value="basicPlan ? false : settings.realtimeOptimization"
        :aria-label="t('$vuetify.settings.route.realTimeOptimization')"
        :disabled="basicPlan"
        @update:model-value="setRealtimeOptimization"
      />
      <template
        v-if="basicPlan"
        #below
      >
        <div class="setting-lock">
          <v-icon
            icon="mdi-lock"
            size="13"
          />
          <span class="setting-lock__text">
            {{ t('$vuetify.settings.route.basicLimit') }}
          </span>
          <v-btn
            size="x-small"
            variant="tonal"
            color="amber"
            prepend-icon="mdi-cart-outline"
            class="setting-lock__btn"
            @click="unlockAdvanced"
          >
            {{ t('$vuetify.plan.unlock') }}
          </v-btn>
        </div>
      </template>
    </SettingRow>

    <SettingRow
      :label="t('$vuetify.settings.route.proxyDnsRequests')"
      :hint="t('$vuetify.settings.route.proxyDnsRequestsHint')"
    >
      <SettingSwitch
        :model-value="settings.proxyDnsRequests"
        :aria-label="t('$vuetify.settings.route.proxyDnsRequests')"
        @update:model-value="setProxyDnsRequests"
      />
    </SettingRow>

    <SettingRow
      :label="t('$vuetify.settings.route.allowLocalRoutes')"
      :hint="t('$vuetify.settings.route.allowLocalRoutesHint')"
    >
      <SettingSwitch
        :model-value="settings.allowLocalRoutes"
        :aria-label="t('$vuetify.settings.route.allowLocalRoutes')"
        @update:model-value="setAllowLocalRoutes"
      />
    </SettingRow>

    <SettingRow :label="t('$vuetify.settings.route.internetPingTarget.selectLabel')">
      <v-select
        :model-value="settings.internetPingTarget"
        :items="internetPingTargetItems"
        item-value="value"
        item-title="title"
        density="compact"
        variant="solo-filled"
        flat
        hide-details
        class="setting-select"
        :aria-label="t('$vuetify.settings.route.internetPingTarget.selectLabel')"
        @update:model-value="setInternetPingTarget($event as InternetPingTargetId)"
      />
    </SettingRow>

    <SettingRow
      :label="t('$vuetify.settings.route.gamingPriority')"
      :hint="t('$vuetify.settings.route.gamingPriorityHint')"
    >
      <SettingSwitch
        :model-value="settings.gamingPriority"
        :aria-label="t('$vuetify.settings.route.gamingPriority')"
        @update:model-value="setGamingPriority"
      />
    </SettingRow>
  </SettingSection>
</template>

<style scoped>
.setting-lock {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.setting-lock__text {
  flex: 1 1 auto;
}

.setting-lock__btn {
  letter-spacing: normal;
  text-transform: none;
}
</style>
