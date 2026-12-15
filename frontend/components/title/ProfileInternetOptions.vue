<script setup lang="ts">
import type { Profile } from "~/bindings/github.com/lagzap/zap/data";
import type { useRegionSelection } from "~/composables/useRegionSelection";
import { useProfileInternets } from "~/composables/useProfileInternets";
import { useStore } from "@/stores";
import { debounce } from "es-toolkit";
import SplitTunnelOptions from "~/components/title/SplitTunnelOptions.vue";
import LoadBalanceOptions from "~/components/title/LoadBalanceOptions.vue";
import ProfileWireGuard from "~/components/title/ProfileWireGuard.vue";
import { useLocale } from "vuetify";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** A profile's internets and Dedicated IP, as the region selector shows
 * them: Multi Internet (game profiles), load balancing (High traffic), else
 * Split Tunnel; then its Dedicated IP. */
const props = defineProps<{
  profile: Profile;
  sel: ReturnType<typeof useRegionSelection>;
  /** Shown now: the load balance shares refresh only then. */
  live?: boolean;
  /** Its Dedicated IP is shown elsewhere (the picker's sidebar). */
  noDedicatedIp?: boolean;
  /** The title's internets (all its profiles follow them), not the
   * profile's own. */
  forTitle?: boolean;
  /** Opened from a note's cog or a tip's Set up: stands out for a moment. */
  highlight?: boolean;
  /** A row among other options (Settings): no box of its own. */
  flat?: boolean;
}>();
const internetStore = useStore();
const titleTarget = props.forTitle
  ? {
      state: () => internetStore.titleStates[props.profile.title_id ?? ""],
      save: debounce(() => void internetStore.saveTitleState(props.profile.title_id ?? ""), 600),
    }
  : undefined;

const { t } = useLocale();
const store = useStore();
const {
  splitAdapter,
  splitAdapters,
  setSplitAdapter,
  toggleSplitTunnel,
  isMultiInternetProfile,
  multiOn,
  multiInherited,
  multiSelected,
  toggleMultiInternet,
  pickInternet,
  isLoadBalanceProfile,
  balanceMode,
  balanceAdapters,
  balanceSelected,
  setBalanceMode,
  pickBalanceInternet,
  pickSingleBalance,
  balancePoolCount,
  balanceEnabled,
  enableBalance,
  followBalanceSettings,
  dedicatedIpOn,
  setLoadBalanceWeight,
  balanceShares,
  adapterIcon,
} = useProfileInternets(props.profile, props.sel, () => !!props.live, titleTarget);
const { orphanedInterfaces, loadingInterfaces, updateInterfaces } = props.sel;

/** Load balancing needs two internets: one adapter, or a plan that allows
 * one, keeps it off. A Dedicated IP keeps it off too. */
const plan = usePlanAccess();
const oneInternet = computed(() => splitAdapters.value.length < 2 || plan.limits.value?.max_internets === 1);
const balanceLock = computed(() => {
  if (dedicatedIpOn.value) return t("$vuetify.title.profile.server.loadBalanceDedicatedIp");
  if (oneInternet.value) return t("$vuetify.title.profile.server.loadBalanceOneInternet");
  return "";
});
onMounted(() => {
  if (!(props.sel.interfaces.value?.length > 0)) void updateInterfaces();
});
</script>

<template>
  <v-list density="compact" class="py-0" bg-color="transparent" :disabled="!store.appReady">
    <SplitTunnelOptions
      v-if="isMultiInternetProfile"
      multi
      :highlight="highlight"
      :on="multiOn"
      :inherited="multiInherited"
      :selected="multiSelected"
      :adapters="splitAdapters"
      :missing="orphanedInterfaces"
      :loading="loadingInterfaces"
      :disabled="!store.appReady"
      :live="live"
      :icon="adapterIcon"
      @toggle="toggleMultiInternet"
      @pick="pickInternet"
      @refresh="updateInterfaces"
    />
    <LoadBalanceOptions
      v-else-if="isLoadBalanceProfile"
      :highlight="highlight"
      :flat="flat"
      :mode="balanceLock ? 'off' : balanceMode"
      :locked="balanceLock"
      :adapters="balanceAdapters"
      :selected="balanceSelected"
      :single-adapters="splitAdapters"
      :single="splitAdapter"
      :system-default="store.defaultInterface || ''"
      :down="store.internetDownNames"
      :missing="orphanedInterfaces"
      :shares="balanceShares"
      :loading="loadingInterfaces"
      :disabled="!store.appReady"
      :live="live"
      :icon="adapterIcon"
      @mode="setBalanceMode"
      @pick="pickBalanceInternet"
      :pool-size="balancePoolCount"
      :enabled="balanceEnabled"
      @enable="enableBalance"
      @single="pickSingleBalance"
      @reset="followBalanceSettings"
      @weight="(name: string, weight: number) => setLoadBalanceWeight(name, weight)"
      @refresh="updateInterfaces"
    />
    <SplitTunnelOptions
      v-else
      :on="!!splitAdapter"
      :highlight="highlight"
      :selected="splitAdapter ? [splitAdapter] : []"
      :adapters="splitAdapters"
      :missing="orphanedInterfaces"
      :loading="loadingInterfaces"
      :disabled="!store.appReady"
      :live="live"
      :icon="adapterIcon"
      @toggle="toggleSplitTunnel"
      @pick="setSplitAdapter"
      @refresh="updateInterfaces"
    />
    <ProfileWireGuard v-if="!noDedicatedIp" :profile-id="profile.id" :disabled="!store.appReady" />
  </v-list>
</template>
