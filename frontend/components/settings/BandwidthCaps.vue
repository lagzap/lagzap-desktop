<script setup lang="ts">
import { useLocale } from "vuetify";
import AppLimitDialog from "~/components/network/bandwidth/AppLimitDialog.vue";
import { untilText } from "~/components/network/bandwidth/until";
import { deleteLimit, highTrafficLimit, limitActiveNow, nowMs, saveLimit } from "~/composables/useBandwidthControl";
import { formatSpeed } from "~/utils/localeFormat";
import SettingRow from "~/components/settings/SettingRow.vue";
import SettingSection from "~/components/settings/SettingSection.vue";
import SettingSwitch from "~/components/settings/SettingSwitch.vue";

/** The cap every high-traffic profile LagZap routes (launchers, downloads)
 * gets unless it sets its own. Kept on this PC (IndexedDB) like the other
 * Bandwidth Control caps. */
const { t } = useLocale();
const bc = (key: string, ...params: unknown[]) => t(`$vuetify.bandwidthControl.${key}`, ...params);

const dialog = ref(false);

const label = computed(() => {
  const limit = highTrafficLimit.value;
  if (!limit) return bc("highTrafficOff");
  if (!limit.enabled) return bc("capOff");
  const speed = formatSpeed(limit.download);
  let text = limit.only_while_gaming ? bc("capWaiting", speed) : bc("capped", speed);
  if (limit.until_restart) text += ` · ${bc("untilRestartShort")}`;
  else if (limit.expires_at) text += ` · ${bc("endsIn", untilText(limit.expires_at, t, nowMs.value))}`;
  return text;
});

function toggle(enabled: boolean | null) {
  const limit = highTrafficLimit.value;
  if (limit) saveLimit({ ...limit, enabled: Boolean(enabled) });
}
</script>

<template>
  <SettingSection id="bandwidth" :title="t('$vuetify.navigation.bandwidthControl')">
    <SettingRow
      :label="bc('highTrafficSetting')"
      :hint="bc('highTrafficSettingHint')"
    >
      <v-chip
        :color="highTrafficLimit && limitActiveNow(highTrafficLimit) ? 'warning' : undefined"
        size="small"
        variant="tonal"
        label
        class="setting-cap-chip"
      >
        {{ label }}
      </v-chip>
      <SettingSwitch
        v-if="highTrafficLimit"
        :model-value="highTrafficLimit.enabled"
        :aria-label="bc('highTrafficSetting')"
        @update:model-value="toggle"
      />
      <v-btn
        size="small"
        variant="tonal"
        @click="dialog = true"
      >
        {{ highTrafficLimit ? bc('editCap') : bc('addCap') }}
      </v-btn>
    </SettingRow>

    <AppLimitDialog
      v-model="dialog"
      path=""
      :name="bc('highTraffic')"
      :limit="highTrafficLimit"
      fixed="high_traffic"
      @save="saveLimit"
      @remove="deleteLimit"
    />
  </SettingSection>
</template>

<style scoped>
.setting-cap-chip {
  max-width: 200px;
  border-radius: 8px;
}
</style>
