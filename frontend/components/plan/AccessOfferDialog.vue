<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useLocale } from "vuetify";
import { onBeforeUnmount } from "vue";
import { useAccessOffer } from "~/composables/useAccessOffer";
import { liveAppTraffic, watchBandwidth } from "~/composables/useBandwidthControl";
import { useHumanSpeed } from "~/composables/helper";
import TitleToggleCard from "~/components/title/TitleToggleCard.vue";
import { isBrowserTitle, isDiscordTitle, reasonKey, ruleProgramNames } from "~/utils/accessOffer";
import { localDigits } from "~/utils/localeFormat";

/** "Get a free trial with Discord": one click opens Discord's login in the
 * browser; the server links the account, adds it to our server and starts
 * the plan. Meanwhile this shows "Finish in your browser" and polls /data. */
const { t } = useLocale();
const store = useStore();
const { offer, screenOpen, waiting, loginExpired, startDiscord, reopenLogin } = useAccessOffer();

const starting = ref(false);
/** Why the last start was refused (empty: it was not). */
const refusal = ref("");

/** The titles to proxy while the user logs in: Discord, then the browsers they
 * pick. Each card reads and writes the global title state, so it matches
 * Apps & Games everywhere. */
const discordTitles = computed(() =>
  (store.titles ?? []).filter((title) => isDiscordTitle(title) && !store.titleComingSoon(title.id)),
);
const browserTitles = computed(() =>
  (store.titles ?? [])
    .filter((title) => isBrowserTitle(title) && !store.titleComingSoon(title.id))
    .sort((a, b) => store.titleName(a.name).localeCompare(store.titleName(b.name))),
);
const proxyTitles = computed(() => [...discordTitles.value, ...browserTitles.value]);
/** The proxy section is for users in Iran (the country of this connection). Until
 * the connection info has loaded, it is shown too. */
const showProxy = computed(() => {
  if (!store.clientInfo) return true;
  const country = (store.clientInfo.Country ?? "").trim().toUpperCase();
  return country === "IR" || country === "IRAN";
});
const activeProxyCount = computed(() => proxyTitles.value.filter((title) => store.isTitleActive(title.id)).length);

/** Bandwidth is streamed only while this offer's proxy list is on screen. */
const streaming = computed(() => screenOpen.value && !waiting.value && showProxy.value && proxyTitles.value.length > 0);
let streamingOn = false;
watch(
  streaming,
  (on) => {
    if (on === streamingOn) return;
    streamingOn = on;
    watchBandwidth(on);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (streamingOn) watchBandwidth(false);
});

/** The browser's traffic now: the download speed of its program files (the ones
 * its profiles send through LagZap). */
function trafficOf(titleId: string): string {
  const names = new Set(
    store.profiles.filter((profile) => profile.title_id === titleId).flatMap((profile) => ruleProgramNames(profile.rule)),
  );
  const speed = liveAppTraffic.value
    .filter((app) => names.has((app.path ?? "").split(/[\\/]/).pop()?.toLowerCase() ?? ""))
    .reduce((sum, app) => sum + (app.download_speed ?? 0), 0);
  return speed > 0 ? useHumanSpeed(speed) : t("$vuetify.accessOffer.noTraffic");
}


const isTrial = computed(() => offer.value?.kind === "trial");
const offerName = computed(() => t(isTrial.value ? "$vuetify.accessOffer.nameTrial" : "$vuetify.accessOffer.nameBeta"));
const title = computed(() =>
  t(
    isTrial.value ? "$vuetify.accessOffer.trialTitle" : "$vuetify.accessOffer.betaTitle",
    localDigits(offer.value?.duration_days ?? 0),
  ),
);

const reason = computed(() => reasonKey(refusal.value || offer.value?.blocked_reason));
const reasonText = computed(() => (reason.value ? t(`$vuetify.accessOffer.blocked.${reason.value}`, offerName.value) : ""));
/** Nothing to try: the offer is gone or already used here. */
const final = computed(() => !!offer.value && (!offer.value.can_start || offer.value.claimed));

watch(screenOpen, (open) => {
  if (open) refusal.value = "";
});

async function onStart() {
  if (starting.value) return;
  starting.value = true;
  try {
    refusal.value = await startDiscord();
    // Already has a plan: nothing to offer.
    if (refusal.value === "has_plan") screenOpen.value = false;
  } finally {
    starting.value = false;
  }
}
</script>

<template>
  <v-dialog v-model="screenOpen" max-width="460">
    <v-card v-if="offer" class="access-offer" rounded="xl">
      <div class="access-offer__head">
        <div class="access-offer__tile">
          <v-icon :icon="isTrial ? 'mdi-timer-sand' : 'mdi-flask-outline'" size="20" />
        </div>
        <div class="min-w-0">
          <div class="access-offer__title">{{ title }}</div>
          <div class="access-offer__subtitle">{{ t("$vuetify.accessOffer.subtitle") }}</div>
        </div>
      </div>
      <div class="access-offer__chips">
        <v-chip size="small" variant="tonal" color="secondary" prepend-icon="mdi-discord">{{ t("$vuetify.accessOffer.chipLogin") }}</v-chip>
        <v-chip size="small" variant="tonal" color="secondary" prepend-icon="mdi-clock-outline">{{ t("$vuetify.accessOffer.chipTime") }}</v-chip>
      </div>

      <v-card-text class="d-flex flex-column ga-4">
        <div v-if="waiting" class="access-offer__wait">
          <v-progress-circular indeterminate color="primary" size="28" width="3" />
          <div class="flex-grow-1 min-w-0">
            <div class="text-body-1 font-weight-medium">{{ t("$vuetify.accessOffer.waitingTitle") }}</div>
            <div class="text-caption text-medium-emphasis">{{ t("$vuetify.accessOffer.waitingText") }}</div>
          </div>
        </div>
        <div v-else class="d-flex flex-column ga-2">
          <div class="text-body-2">{{ t("$vuetify.accessOffer.intro") }}</div>
          <div v-if="showProxy && proxyTitles.length" class="access-offer__proxy">
            <div class="access-offer__proxy-head">
              <span class="access-offer__proxy-title">{{ t("$vuetify.accessOffer.proxyTitle") }}</span>
              <span class="access-offer__proxy-count">{{ t("$vuetify.accessOffer.proxyCount", localDigits(activeProxyCount), localDigits(proxyTitles.length)) }}</span>
            </div>
            <div class="access-offer__proxy-hint">{{ t("$vuetify.accessOffer.proxyHint") }}</div>
            <div class="access-offer__tiles">
              <TitleToggleCard v-for="proxy in proxyTitles.filter((item) => !isBrowserTitle(item))" :key="proxy.id" :title="proxy" icon-only />
            </div>
            <TitleToggleCard
              v-for="proxy in proxyTitles.filter((item) => isBrowserTitle(item))"
              :key="proxy.id"
              :title="proxy"
              :detail="trafficOf(proxy.id)"
            />
          </div>
        </div>

        <v-alert v-if="reasonText" type="warning" variant="tonal" density="compact" :text="reasonText" />
        <v-alert
          v-else-if="loginExpired"
          type="info"
          variant="tonal"
          density="compact"
          :text="t('$vuetify.accessOffer.loginExpired')"
        />
      </v-card-text>

      <v-card-actions>
        <v-btn variant="text" @click="screenOpen = false">
          {{ waiting ? t("$vuetify.accessOffer.cancel") : t("$vuetify.accessOffer.later") }}
        </v-btn>
        <v-spacer />
        <template v-if="waiting">
          <v-btn variant="tonal" rounded="lg" class="text-none" prepend-icon="mdi-open-in-new" @click="reopenLogin">
            {{ t("$vuetify.accessOffer.openAgain") }}
          </v-btn>
          <v-btn v-if="reasonText" variant="flat" color="primary" rounded="lg" class="text-none" :loading="starting" @click="onStart">
            {{ t("$vuetify.accessOffer.tryAgain") }}
          </v-btn>
        </template>
        <v-btn
          v-else-if="!final"
          variant="flat"
          color="primary"
          rounded="lg"
          class="text-none"
          prepend-icon="mdi-open-in-new"
          :loading="starting"
          @click="onStart"
        >
          {{
            reasonText || loginExpired
              ? t("$vuetify.accessOffer.tryAgain")
              : isTrial
                ? t("$vuetify.accessOffer.startTrial")
                : t("$vuetify.accessOffer.startBeta")
          }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.access-offer__wait {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 12px;
}

.access-offer__head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 24px 0;
}

.access-offer__tile {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.8);
}

.access-offer__title {
  font-size: 1.125rem;
  font-weight: 500;
  line-height: 1.3;
}

.access-offer__subtitle {
  font-size: 0.8125rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.access-offer__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 24px 0;
}

.access-offer__proxy {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.access-offer__tiles {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.access-offer__proxy-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.access-offer__proxy-title {
  font-size: 0.875rem;
  font-weight: 500;
}

.access-offer__proxy-count {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.access-offer__proxy-hint {
  font-size: 0.8125rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
