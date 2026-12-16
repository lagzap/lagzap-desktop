<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import type { Profile } from "~/bindings/github.com/lagzap/zap/data";
import { useRegionSelection } from "~/composables/useRegionSelection";
import { useProfileInternets } from "~/composables/useProfileInternets";
import { adapterIcon } from "~/utils/adapterIcon";
import { useStore } from "@/stores";
import { ProfileFlag } from "~/constants/profile";
import { openInternetsMenu } from "~/composables/useInternetsMenu";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** On the title's main card, full width: where the profile's traffic goes
 * out — spread over its internets (load balancing on), or all through the
 * one internet picked for it. Nothing while it follows Windows' default. In
 * the default color, with a cog to its internets' options. */
const props = defineProps<{ profile: Profile }>();
const { t, current } = useLocale();
const store = useStore();
const sel = useRegionSelection(props.profile);
const { isLoadBalanceProfile, isMultiInternetProfile, balanceOn, balanceSelected, dedicatedIpOn, splitAdapter, splitAdapters } =
  useProfileInternets(props.profile, sel, false);

/** Load balancing needs two internets (one adapter, or a plan that allows
 * one, keeps it off). */
const plan = usePlanAccess();
const oneInternet = computed(() => splitAdapters.value.length < 2 || plan.limits.value?.max_internets === 1);
const balancing = computed(
  () => isLoadBalanceProfile.value && balanceOn.value && !dedicatedIpOn.value && !oneInternet.value,
);
/** Prevent disconnect: a main internet and backups, not one internet. */
const backups = (props.profile.flags & ProfileFlag.PREVENT_DISCONNECT) !== 0;
/** One internet picked (not load balancing, not Multi Internet, no backups)
 * and working: one not connected or without internet is the page's warning
 * instead. */
const single = computed(() => {
  const name =
    !balancing.value && !isMultiInternetProfile.value && !backups && !dedicatedIpOn.value ? splitAdapter.value : "";
  if (!name || !store.availableInterfaceNames.includes(name) || store.internetDownNames.includes(name)) return "";
  return name;
});
const names = computed(() =>
  new Intl.ListFormat(current.value, { type: "conjunction" }).format(balanceSelected.value),
);
</script>

<template>
  <v-alert
    v-if="balancing || single"
    variant="text"
    density="compact"
    rounded="xl"
    :icon="balancing ? 'mdi-scale-balance' : adapterIcon(single)"
    class="load-balance-note"
  >
    <div class="text-body-medium">
      {{ balancing
        ? t("$vuetify.title.profile.loadBalanceOn", [names])
        : t("$vuetify.title.profile.singleInternetOn", [single]) }}
    </div>
    <div class="text-body-small text-medium-emphasis">
      {{ t(balancing ? "$vuetify.title.profile.loadBalanceOnHint" : "$vuetify.title.profile.singleInternetOnHint") }}
    </div>
    <template #append>
      <!-- Opens the location menu on its internets, flashing them. -->
      <v-btn
        v-tooltip="t('$vuetify.title.profile.override.internets')"
        icon="mdi-cog-outline"
        color="on-surface"
        size="small"
        variant="text"
        density="comfortable"
        :aria-label="t('$vuetify.title.profile.override.internets')"
        @click="openInternetsMenu(profile.id)" />
    </template>
  </v-alert>
</template>

<style scoped>
.load-balance-note {
  width: 100%;
}
</style>
