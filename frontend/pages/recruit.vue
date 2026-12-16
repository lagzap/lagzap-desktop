<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useLocale } from "vuetify";
import { Browser } from "@wailsio/runtime";
import Container from "~/components/layout/Container.vue";
import SensitiveText from "~/components/common/SensitiveText.vue";
import { formatTeamDate } from "~/composables/useTeam";
import { localDigits } from "~/utils/localeFormat";

/** Recruit a Friend: the user's invite link and code, the LZ points their
 * friends' purchases earned (held for a while, then credited), the friends
 * list, and entering a friend's code. The server sets every value (percent,
 * hold days, claim window, gift); this page only shows them. Link and code
 * stay blurred: streamers keep the app on screen. */
const { t } = useLocale();
const client = useSanctumClient();
const { user, refreshIdentity } = useSanctumAuth<DataResponse>();

const fetched = ref<Referral | null>(null);
const points = ref<Points | null>(null);
const loading = ref(false);
const referral = computed<Referral | null>(() => fetched.value ?? user.value?.referral ?? null);

async function load() {
  loading.value = true;
  await Promise.all([
    client<Referral>("/referral").then((r) => (fetched.value = r)).catch(() => undefined),
    client<Points>("/points").then((p) => (points.value = p)).catch(() => undefined),
  ]);
  loading.value = false;
}
onMounted(load);

const n = (value: number | null | undefined) => localDigits((value ?? 0).toLocaleString("en-US"));

const paysText = computed(() => {
  const r = referral.value;
  if (!r) return "";
  if (r.pays === "every") return t("$vuetify.recruit.paysEvery");
  if (r.pays === "first_n_months") return t("$vuetify.recruit.paysMonths", localDigits(r.pays_months ?? 0));
  return t("$vuetify.recruit.paysFirst");
});
const giftText = computed(() => {
  const g = referral.value?.gift;
  if (!g) return "";
  return g.type === "points" ? t("$vuetify.recruit.giftPoints", n(g.points)) : t("$vuetify.recruit.giftPercent", localDigits(g.percent));
});

/** The website's affiliate page, on the same site as the invite link. */
const affiliateUrl = computed(() => {
  try {
    return referral.value?.link ? `${new URL(referral.value.link).origin}/affiliate` : "";
  } catch {
    return "";
  }
});

const copied = ref("");
async function copy(kind: "link" | "code", text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = kind;
    setTimeout(() => (copied.value = copied.value === kind ? "" : copied.value), 1500);
  } catch {
    // clipboard refused
  }
}

const code = ref("");
const claiming = ref(false);
const claimError = ref("");
async function claim() {
  const value = code.value.replace(/[\s-]/g, "").toUpperCase();
  if (!value) return;
  claiming.value = true;
  claimError.value = "";
  try {
    fetched.value = await client<Referral>("/referral/claim", { method: "POST", body: { code: value } });
    code.value = "";
    void refreshIdentity().catch(() => undefined);
  } catch (e: any) {
    const key = e?.data?.message ?? "unknown";
    const text = t(`$vuetify.recruit.errors.${key}`);
    claimError.value = text === `$vuetify.recruit.errors.${key}` ? t("$vuetify.recruit.errors.unknown") : text;
  } finally {
    claiming.value = false;
  }
}
</script>

<template>
  <div>
    <Container>
      <template #header>
        <v-app-bar-title class="text-body-large">{{ t("$vuetify.recruit.title") }}</v-app-bar-title>
      </template>

      <div class="recruit-page">
        <div v-if="!referral" class="text-body-medium text-medium-emphasis pa-4">
          {{ loading ? t("$vuetify.recruit.loading") : t("$vuetify.recruit.unavailable") }}
        </div>

        <template v-else>
          <section class="lz-panel">
            <div class="lz-panel__head">
              <v-icon icon="mdi-account-plus-outline" size="20" />
              <span class="text-body-large font-weight-medium">{{ t("$vuetify.recruit.title") }}</span>
            </div>
            <v-alert v-if="!referral.enabled" type="info" variant="tonal" density="compact" :text="t('$vuetify.recruit.disabled')" />
            <div class="text-body-medium">{{ t("$vuetify.recruit.intro", localDigits(referral.percent), paysText) }}</div>
            <ul class="recruit-rules text-body-medium text-medium-emphasis">
              <li v-if="referral.min_months > 1">{{ t("$vuetify.recruit.minMonths", localDigits(referral.min_months)) }}</li>
              <li>{{ t("$vuetify.recruit.hold", localDigits(referral.hold_days)) }}</li>
              <li v-if="giftText">{{ giftText }}</li>
            </ul>

            <div class="recruit-share">
              <div v-if="referral.link" class="recruit-share__row">
                <span class="text-body-small text-medium-emphasis">{{ t("$vuetify.recruit.yourLink") }}</span>
                <SensitiveText :text="referral.link" class="recruit-share__value" />
                <v-btn size="small" variant="tonal" rounded="lg" prepend-icon="mdi-content-copy" @click="copy('link', referral.link)">
                  {{ copied === "link" ? t("$vuetify.recruit.copied") : t("$vuetify.recruit.copy") }}
                </v-btn>
              </div>
              <div class="recruit-share__row">
                <span class="text-body-small text-medium-emphasis">{{ t("$vuetify.recruit.yourCode") }}</span>
                <SensitiveText :text="referral.code" class="recruit-share__value" />
                <v-btn size="small" variant="tonal" rounded="lg" prepend-icon="mdi-content-copy" @click="copy('code', referral.code)">
                  {{ copied === "code" ? t("$vuetify.recruit.copied") : t("$vuetify.recruit.copy") }}
                </v-btn>
              </div>
            </div>

            <div class="recruit-stats">
              <div v-if="points">
                <div class="text-body-small text-medium-emphasis">{{ t("$vuetify.recruit.balance") }}</div>
                <div class="text-title-large">{{ n(points.balance) }}</div>
              </div>
              <div>
                <div class="text-body-small text-medium-emphasis">{{ t("$vuetify.recruit.earned") }}</div>
                <div class="text-title-large">{{ n(referral.points_earned) }}</div>
              </div>
              <div>
                <div class="text-body-small text-medium-emphasis">{{ t("$vuetify.recruit.held") }}</div>
                <div class="text-title-large">{{ n(referral.points_pending) }}</div>
              </div>
            </div>
            <div v-if="points?.expiring" class="text-body-medium text-medium-emphasis">
              {{ t("$vuetify.recruit.expiring", n(points.expiring.points), formatTeamDate(points.expiring.at)) }}
            </div>
          </section>

          <section class="lz-panel">
            <div class="lz-panel__head">
              <v-icon icon="mdi-account-multiple-outline" size="20" />
              <span class="text-body-large font-weight-medium">{{ t("$vuetify.recruit.recruits") }}</span>
            </div>
            <div v-if="!referral.recruits?.length" class="text-body-medium text-medium-emphasis">{{ t("$vuetify.recruit.none") }}</div>
            <v-list v-else density="compact" bg-color="transparent" class="pa-0">
              <v-list-item
                v-for="(r, i) in referral.recruits"
                :key="i"
                :title="r.name || t('$vuetify.recruit.friend')"
                :subtitle="t('$vuetify.recruit.joined', formatTeamDate(r.joined_at))"
              >
                <template #append>
                  <div class="recruit-friend">
                    <span v-if="r.points_earned" class="text-body-medium">{{ t("$vuetify.recruit.pointsLine", n(r.points_earned)) }}</span>
                    <span v-if="r.points_pending" class="text-body-medium text-medium-emphasis">{{ t("$vuetify.recruit.heldLine", n(r.points_pending)) }}</span>
                    <v-chip size="small" variant="tonal">
                      {{ r.status === "bought" ? t("$vuetify.recruit.bought") : t("$vuetify.recruit.waiting") }}
                    </v-chip>
                  </div>
                </template>
              </v-list-item>
            </v-list>
          </section>

          <section v-if="referral.recruited_by || referral.can_claim" class="lz-panel">
            <div v-if="referral.recruited_by" class="text-body-medium">
              {{ t("$vuetify.recruit.recruitedBy", referral.recruited_by.name || t("$vuetify.recruit.friend")) }}
            </div>
            <template v-else>
              <div class="lz-panel__head">
                <v-icon icon="mdi-ticket-outline" size="20" />
                <span class="text-body-large font-weight-medium">{{ t("$vuetify.recruit.claimTitle") }}</span>
              </div>
              <div class="text-body-medium text-medium-emphasis">{{ t("$vuetify.recruit.claimHint", localDigits(referral.claim_window_days)) }}</div>
              <div class="recruit-claim">
                <v-text-field
                  v-model="code"
                  :label="t('$vuetify.recruit.claimLabel')"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  :error-messages="claimError"
                  dir="ltr"
                  maxlength="40"
                  @keydown.enter="claim"
                />
                <v-btn variant="tonal" rounded="lg" :loading="claiming" :disabled="!code.trim()" @click="claim">
                  {{ t("$vuetify.recruit.claim") }}
                </v-btn>
              </div>
            </template>
          </section>

          <div v-if="affiliateUrl">
            <v-btn variant="text" size="small" append-icon="mdi-open-in-new" @click="Browser.OpenURL(affiliateUrl)">
              {{ t("$vuetify.recruit.affiliate") }}
            </v-btn>
          </div>
        </template>
      </div>
    </Container>
  </div>
</template>

<style scoped>
.recruit-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  width: 100%;
  max-width: 1100px;
}
.recruit-rules {
  margin: 0;
  padding-inline-start: 20px;
}
.recruit-share {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.recruit-share__row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
}
.recruit-share__value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: monospace;
}
.recruit-stats {
  display: flex;
  gap: 32px;
  flex-wrap: wrap;
}
.recruit-friend {
  display: flex;
  align-items: center;
  gap: 12px;
}
.recruit-claim {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
</style>
