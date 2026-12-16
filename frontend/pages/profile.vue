<script setup lang="ts">
import { ref } from "vue";
import { useLocale } from "vuetify";
import { useTicketsStore } from "~/stores/tickets";
import Container from "~/components/layout/Container.vue";
import AccountHeader from "~/components/profile/AccountHeader.vue";
import SubscriptionPanel from "~/components/profile/SubscriptionPanel.vue";
import UpgradeOfferCard from "~/components/profile/UpgradeOfferCard.vue";
import GetMoreCard from "~/components/profile/GetMoreCard.vue";
import ConnectionChips from "~/components/profile/ConnectionChips.vue";
import SiteLinkCard from "~/components/profile/SiteLinkCard.vue";
import SupportCard from "~/components/profile/SupportCard.vue";
import TeamSummaryCard from "~/components/profile/TeamSummaryCard.vue";
import RecruitSummaryCard from "~/components/profile/RecruitSummaryCard.vue";
import RedeemCodeCard from "~/components/profile/RedeemCodeCard.vue";
import ProfileBasic from "~/components/profile/Basic.vue";
import ProfilePassword from "~/components/profile/Password.vue";
import DialogLogout from "~/components/layout/DialogLogout.vue";

const { t } = useLocale();
const editingProfile = ref(false);
const changingPassword = ref(false);
const logoutDialog = ref(false);
const tickets = useTicketsStore();
</script>

<template>
  <div>
    <Container>
      <template #header>
        <v-app-bar-title class="text-body-large">
          {{ t('$vuetify.profile.title') }}
        </v-app-bar-title>

      </template>

      <div class="profile-page">
        <AccountHeader>
          <template #actions>
            <v-menu location="bottom end">
              <template #activator="{ props }">
                <v-btn
                  v-bind="props"
                  icon="mdi-dots-vertical"
                  variant="text"
                  size="small"
                  color="on-surface"
                  :aria-label="t('$vuetify.profile.moreOptions')"
                />
              </template>
              <v-list density="compact" rounded="lg" min-width="220">
                <v-list-item
                  prepend-icon="mdi-account-edit-outline"
                  :title="t('$vuetify.profile.basicInformation')"
                  @click="editingProfile = true"
                />
                <v-list-item
                  prepend-icon="mdi-lock-reset"
                  :title="t('$vuetify.profile.updatePassword')"
                  @click="changingPassword = true"
                />
                <v-divider class="my-1" />
                <v-list-item
                  prepend-icon="mdi-logout"
                  base-color="error"
                  :title="t('$vuetify.profile.logout')"
                  @click="logoutDialog = true"
                />
              </v-list>
            </v-menu>
          </template>
        </AccountHeader>

        <div class="profile-grid">
          <div class="profile-col">
            <SubscriptionPanel />
            <TeamSummaryCard />
          </div>
          <div class="profile-side">
            <SupportCard />
            <UpgradeOfferCard />
            <GetMoreCard />
            <RecruitSummaryCard />
            <RedeemCodeCard />
            <SiteLinkCard kind="account" />
            <SiteLinkCard v-if="tickets.navBadgeCount === 0" kind="wiki" />
            <SiteLinkCard kind="website" />
          </div>
        </div>

        <ConnectionChips />

        <v-dialog v-model="editingProfile" max-width="500">
          <ProfileBasic />
        </v-dialog>
        <v-dialog v-model="changingPassword" max-width="500">
          <ProfilePassword />
        </v-dialog>
        <DialogLogout v-model="logoutDialog" />
      </div>
    </Container>
  </div>
</template>

<style scoped>
.profile-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  width: 100%;
  max-width: 1100px;
}

.profile-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.profile-col > :first-child {
  flex: 1;
}

.profile-side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-self: start;
}

.profile-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 16px;
}
</style>
