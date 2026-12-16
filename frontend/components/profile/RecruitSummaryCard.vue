<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { localDigits } from "~/utils/localeFormat";

/** Recruit a Friend at a glance: friends who joined and the LZ points they
 * earned. The whole card opens the Recruit page. */
const { t } = useLocale();
const { user } = useSanctumAuth<DataResponse>();
const referral = computed(() => user.value?.referral ?? null);
const friends = computed(() => referral.value?.recruits?.length ?? 0);
const points = computed(() => referral.value?.points_earned ?? 0);
</script>

<template>
  <NuxtLink :to="{ name: 'recruit' }" class="lz-panel summary-card">
    <div class="lz-panel__head">
      <v-icon icon="mdi-account-plus-outline" size="20" />
      <span class="text-body-large font-weight-medium">{{ t("$vuetify.recruit.title") }}</span>
      <v-spacer />
      <v-icon icon="mdi-chevron-right" size="20" class="summary-card__go" />
    </div>
    <div v-if="friends > 0 || points > 0" class="d-flex flex-column ga-1 text-body-medium">
      <span>{{ t("$vuetify.profile.recruitFriends", localDigits(friends)) }}</span>
      <span class="text-medium-emphasis">{{ t("$vuetify.profile.recruitPoints", localDigits(points.toLocaleString("en-US"))) }}</span>
    </div>
    <div v-else class="text-body-medium text-medium-emphasis">{{ t("$vuetify.profile.recruitEmpty") }}</div>
  </NuxtLink>
</template>
