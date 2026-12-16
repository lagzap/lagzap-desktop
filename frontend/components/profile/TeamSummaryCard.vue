<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { useTeam } from "~/composables/useTeam";
import { localDigits } from "~/utils/localeFormat";

/** The team at a glance: seats used and invites waiting. The whole card
 * opens the Team page. */
const { t } = useLocale();
const { team, pendingSeats } = useTeam();
const seats = computed(() => team.value?.seats ?? 0);
</script>

<template>
  <NuxtLink :to="{ name: 'team' }" class="lz-panel summary-card">
    <div class="lz-panel__head">
      <v-icon icon="mdi-account-group-outline" size="20" />
      <span class="text-body-large font-weight-medium">{{ t("$vuetify.team.title") }}</span>
      <v-spacer />
      <v-icon icon="mdi-chevron-right" size="20" class="summary-card__go" />
    </div>
    <div v-if="team" class="d-flex flex-wrap align-center ga-2">
      <span class="text-body-medium">{{ t("$vuetify.profile.teamSeats", localDigits(team.used), localDigits(seats)) }}</span>
      <v-chip v-if="pendingSeats > 0" size="x-small" variant="tonal" color="info">
        {{ t("$vuetify.profile.teamPending", localDigits(pendingSeats)) }}
      </v-chip>
    </div>
    <div v-else class="text-body-medium text-medium-emphasis">{{ t("$vuetify.team.none") }}</div>
  </NuxtLink>
</template>
