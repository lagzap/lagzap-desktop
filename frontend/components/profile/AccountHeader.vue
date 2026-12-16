<script setup lang="ts">
import { computed, ref } from "vue";
import { useLocale } from "vuetify";
import { useAccountPlan } from "~/composables/useAccountPlan";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** Who is signed in, and their plan at a glance. Email and phone are personal:
 * never shown as the name, only behind a spoiler (streamers keep the app on
 * screen). */
const { t } = useLocale();
const { subscriber, name: planName, status } = useAccountPlan();

const displayName = computed(() => subscriber.value?.name?.trim() || "");
const initials = computed(() => {
  const words = displayName.value.split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
});
const access = usePlanAccess();
const teamLabel = computed(() => {
  if (access.access.value?.source !== "team") return "";
  const owner = access.access.value?.team_owner;
  return access.access.value?.team_role !== "owner" && owner ? t("$vuetify.team.badgeVia", owner) : t("$vuetify.team.badge");
});

const copied = ref(false);
async function copyId() {
  const id = subscriber.value?.id;
  if (!id) return;
  try {
    await navigator.clipboard.writeText(id);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {
    // clipboard refused: nothing to show
  }
}
</script>

<template>
  <section class="lz-panel account-header">
    <v-avatar size="64" variant="tonal" rounded="xl" class="account-header__avatar">
      <span v-if="initials" class="text-title-large font-weight-bold">{{ initials }}</span>
      <v-icon v-else icon="mdi-account" size="32" />
    </v-avatar>

    <div class="min-w-0 flex-grow-1 account-header__text">
      <div class="d-flex align-center ga-1 min-w-0">
        <span class="text-title-large font-weight-medium text-truncate">{{ displayName || t("$vuetify.status.player1") }}</span>
      </div>
      <div class="d-flex flex-wrap align-center text-body-medium text-medium-emphasis">
        <NuxtLink v-if="planName" :to="{ name: 'plans' }" class="account-header__plan">{{ planName }}</NuxtLink>
        <span v-if="teamLabel" class="account-header__part">{{ teamLabel }}</span>
        <span v-if="status !== 'loading'" class="account-header__part">{{ t(`$vuetify.profile.status.${status}`) }}</span>
      </div>
    </div>

    <!-- The ID on top, the page's actions (the "actions" slot) under it. -->
    <div class="account-header__side">
      <v-tooltip
        v-if="subscriber?.id"
        :text="copied ? t('$vuetify.profile.copied') : t('$vuetify.profile.copyId')"
        location="top"
      >
        <template #activator="{ props }">
          <v-chip
            v-bind="props"
            size="small"
            variant="tonal"
            :prepend-icon="copied ? 'mdi-check' : 'mdi-identifier'"
            class="account-header__id"
            @click="copyId"
          >
            {{ subscriber.id.slice(0, 8) }}
          </v-chip>
        </template>
      </v-tooltip>
      <slot name="actions" />
    </div>
  </section>
</template>

<style scoped>
/* One row, start-aligned: avatar, who it is, then the ID. (.lz-panel
   stacks its children; this one must not.) */
.account-header {
  flex-direction: row;
  align-items: center;
  gap: 16px;
}

.account-header__avatar {
  flex: 0 0 auto;
}

.account-header__plan {
  color: inherit;
  text-decoration: none;
}

.account-header__plan:hover {
  text-decoration: underline;
}

.account-header__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.account-header__part {
  margin-inline-start: 0.8em;
}

.account-header__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  align-self: stretch;
  flex: 0 0 auto;
  gap: 8px;
}

.account-header__id {
  font-family: monospace;
}
</style>
