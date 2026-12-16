<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useLocale } from "vuetify";
import { useAccessOffer } from "~/composables/useAccessOffer";
import { usePlanAccess } from "~/composables/usePlanAccess";
import DiscordIcon from "~/components/icons/DiscordIcon.vue";
import TitleAvatar from "~/components/plan/TitleAvatar.vue";
import { isBrowserTitle, isDiscordTitle, reasonKey } from "~/utils/accessOffer";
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
/** The proxy popup ("Can't connect to Discord?"). */
const proxyOpen = ref(false);

/** The browser the user picked in the popup; the one already on comes first. */
const pickedBrowser = ref("");
const selectedBrowser = computed(
  () =>
    pickedBrowser.value ||
    (browserTitles.value.find((title) => store.isTitleActive(title.id)) ?? browserTitles.value[0])?.id ||
    "",
);

/* ----- Discord and the browser on, within the plan's active-apps limit -----
 * Titles that must go off to make room are remembered, with the ones turned
 * on here, and put back when the access ends or is cancelled. */
const SWAP_KEY = "lz.accessOfferSwap";
interface Swap {
  on: string[];
  off: string[];
}
function readSwap(): Swap | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const value = JSON.parse(localStorage.getItem(SWAP_KEY) ?? "null");
    return value && Array.isArray(value.on) && Array.isArray(value.off) ? value : null;
  } catch {
    return null;
  }
}
const swap = ref<Swap | null>(readSwap());
function writeSwap(value: Swap | null) {
  swap.value = value;
  if (value) localStorage.setItem(SWAP_KEY, JSON.stringify(value));
  else localStorage.removeItem(SWAP_KEY);
}

/** Waiting for the user to confirm which titles go off for now. */
const swapAsk = ref<Swap | null>(null);
const swapBusy = ref(false);
const titleById = (id: string) => store.titles.find((item) => item.id === id);
const nameOf = (id: string) => {
  const item = titleById(id);
  return item ? store.titleName(item.name) : id;
};

/** Turns a title on; Go may still count the one just turned off, so it tries again. */
async function turnOn(id: string) {
  for (let attempt = 0; attempt < 3 && !store.isTitleActive(id); attempt++) {
    store.titleLimitRequest = null;
    await store.activateTitle(id);
    if (!store.isTitleActive(id)) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  store.titleLimitRequest = null;
}

async function applySwap(on: string[], off: string[]) {
  swapBusy.value = true;
  try {
    for (const id of off) await store.deactivateTitle(id);
    for (const id of on) await turnOn(id);
    writeSwap({
      on: [...new Set([...(swap.value?.on ?? []), ...on.filter((id) => store.isTitleActive(id))])],
      off: [...new Set([...(swap.value?.off ?? []), ...off])],
    });
  } finally {
    swapBusy.value = false;
    swapAsk.value = null;
    proxyOpen.value = false;
  }
}

/** Turns on Discord and the picked browser so they go through LagZap. At the
 * plan's limit it first asks which least recently used titles go off. */
async function enableProxy() {
  const need = [...discordTitles.value, ...browserTitles.value.filter((item) => item.id === selectedBrowser.value)]
    .map((item) => item.id)
    .filter((id) => !store.isTitleActive(id));
  const limit = store.activeTitleLimit;
  const over = limit > 0 ? store.activeTitleIds.length + need.length - limit : 0;
  if (over <= 0) return applySwap(need, []);
  const keep = new Set(need);
  swapAsk.value = { on: need, off: store.activeTitleIds.filter((id) => !keep.has(id)).slice(-over) };
}

async function restoreSwap() {
  const saved = swap.value;
  if (!saved) return;
  writeSwap(null);
  for (const id of saved.on) if (store.isTitleActive(id)) await store.deactivateTitle(id);
  for (const id of saved.off) if (!store.isTitleActive(id)) await store.activateTitle(id);
}

/** The access is over: cancelled before it began, or the beta or trial ended. */
const plan = usePlanAccess();
const accessGone = computed(() => {
  if (!swap.value || screenOpen.value || waiting.value) return false;
  if (plan.status.value === "loading" || !offer.value) return false;
  if (!offer.value.claimed) return true;
  return !(plan.active.value && plan.status.value !== "free");
});
// Checked again after a moment: the plan can lag a step behind the offer.
watch(
  accessGone,
  (gone) => {
    if (gone) setTimeout(() => accessGone.value && void restoreSwap(), 3000);
  },
  { immediate: true },
);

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
  else proxyOpen.value = false;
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
      <v-btn class="access-offer__close" icon="mdi-close" size="small" variant="text" color="on-surface" @click="screenOpen = false" />
      <div class="access-offer__head">
        <div class="access-offer__tile">
          <DiscordIcon :size="28" />
        </div>
        <div class="access-offer__title">{{ title }}</div>
        <div class="access-offer__subtitle">{{ t("$vuetify.accessOffer.subtitle") }}</div>
      </div>

      <v-card-text class="d-flex flex-column ga-4 pt-2">
        <div v-if="waiting" class="access-offer__wait">
          <v-progress-circular indeterminate color="primary" size="28" width="3" />
          <div class="flex-grow-1 min-w-0">
            <div class="text-body-large font-weight-medium">{{ t("$vuetify.accessOffer.waitingTitle") }}</div>
            <div class="text-body-small text-medium-emphasis">{{ t("$vuetify.accessOffer.waitingText") }}</div>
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

      <v-card-actions class="access-offer__actions">
        <template v-if="waiting">
          <v-btn variant="tonal" block rounded="lg" class="text-none" prepend-icon="mdi-open-in-new" @click="reopenLogin">
            {{ t("$vuetify.accessOffer.openAgain") }}
          </v-btn>
          <v-btn v-if="reasonText" variant="flat" color="primary" block rounded="lg" class="text-none" :loading="starting" @click="onStart">
            {{ t("$vuetify.accessOffer.tryAgain") }}
          </v-btn>
        </template>
        <template v-else-if="!final">
          <div class="access-offer__note">{{ t("$vuetify.accessOffer.chipTime") }}</div>
          <v-btn variant="flat" color="primary" block rounded="lg" class="text-none" :loading="starting" @click="onStart">
            {{
              reasonText || loginExpired
                ? t("$vuetify.accessOffer.tryAgain")
                : isTrial
                  ? t("$vuetify.accessOffer.startTrial")
                  : t("$vuetify.accessOffer.startBeta")
            }}
          </v-btn>
          <v-btn v-if="showProxy && proxyTitles.length" variant="text" color="on-surface" block class="text-none" @click="proxyOpen = true">
            {{ t("$vuetify.accessOffer.cantConnect") }}
          </v-btn>
        </template>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="proxyOpen" max-width="420">
    <v-card class="access-offer" rounded="xl">
      <v-card-title class="pt-5 px-6">{{ t("$vuetify.accessOffer.proxyTitle") }}</v-card-title>
      <v-card-text class="d-flex flex-column ga-3 px-6">
        <div class="access-offer__proxy-hint">{{ t("$vuetify.accessOffer.proxyHint") }}</div>
        <div class="access-offer__tiles" role="radiogroup" :aria-label="t('$vuetify.accessOffer.proxyTitle')">
          <button
            v-for="browser in browserTitles"
            :key="browser.id"
            type="button"
            role="radio"
            class="access-offer__browser"
            :class="{ 'access-offer__browser--picked': browser.id === selectedBrowser }"
            :aria-checked="browser.id === selectedBrowser"
            @click="pickedBrowser = browser.id"
          >
            <TitleAvatar :size="44" :image="browser.icon_url" />
            <span class="text-body-small text-truncate">{{ store.titleName(browser.name) }}</span>
          </button>
        </div>
      </v-card-text>
      <v-card-actions class="px-6 pb-5">
        <v-btn variant="tonal" block rounded="lg" class="text-none" :loading="swapBusy" @click="enableProxy">
          {{ t("$vuetify.accessOffer.proxyConfirm") }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog :model-value="!!swapAsk" max-width="420" @update:model-value="swapAsk = null">
    <v-card v-if="swapAsk" class="access-offer" rounded="xl">
      <v-card-title class="pt-5 px-6">{{ t("$vuetify.accessOffer.swapTitle") }}</v-card-title>
      <v-card-text class="d-flex flex-column ga-3 px-6">
        <div class="access-offer__proxy-hint">
          {{ t("$vuetify.accessOffer.swapBody", localDigits(store.activeTitleLimit), offerName) }}
        </div>
        <div class="access-offer__swap">
          <div v-for="id in swapAsk.off" :key="id" class="access-offer__swap-item">
            <TitleAvatar :size="28" :image="titleById(id)?.icon_url" />
            <span class="text-body-medium text-truncate">{{ nameOf(id) }}</span>
          </div>
        </div>
      </v-card-text>
      <v-card-actions class="px-6 pb-5 ga-2">
        <v-btn variant="text" class="text-none" @click="swapAsk = null">{{ t("$vuetify.accessOffer.swapBack") }}</v-btn>
        <v-spacer />
        <v-btn variant="tonal" rounded="lg" class="text-none" :loading="swapBusy" @click="applySwap(swapAsk.on, swapAsk.off)">
          {{ t("$vuetify.accessOffer.swapConfirm") }}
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
  border-radius: 24px;
}

.access-offer__close {
  position: absolute;
  top: 12px;
  inset-inline-end: 12px;
  z-index: 1;
}

.access-offer__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 28px 24px 8px;
}

.access-offer__tile {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  margin-bottom: 14px;
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.access-offer__title {
  font-size: 1.5rem;
  font-weight: 500;
  line-height: 1.3;
}

.access-offer__subtitle {
  margin-top: 4px;
  font-size: 0.875rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.access-offer__actions {
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  padding: 8px 24px 16px;
}

.access-offer__actions :deep(.v-btn) {
  margin-inline-start: 0;
}

.access-offer__note {
  margin-bottom: 2px;
  text-align: center;
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.access-offer__tiles {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.access-offer__swap {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}

.access-offer__swap-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.access-offer__browser {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 6rem;
  padding: 12px 8px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 24px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), border-color 150ms cubic-bezier(0.2, 0, 0, 1);
}

.access-offer__browser:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.access-offer__browser--picked {
  border-color: rgba(var(--v-theme-on-surface), 0.6);
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.access-offer__proxy-hint {
  font-size: 0.8125rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
