<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useLocale } from "vuetify";
import { useTicketsStore } from "~/stores/tickets";
import { localDigits } from "~/utils/localeFormat";

/** Support, only while a message is unread: the newest one's preview and how
 * many are unread. Opens that chat. */
const { t } = useLocale();
const tickets = useTicketsStore();

onMounted(() => {
  if (!tickets.loaded) void tickets.fetchTickets({ silent: true });
});

const newest = computed(() =>
  [...tickets.tickets]
    .filter((ticket) => ticket.unread)
    .sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")))[0],
);
const preview = computed(() => {
  const ticket = newest.value;
  if (!ticket) return "";
  return (ticket.messages?.at(-1)?.body || ticket.body || "").replace(/\s+/g, " ").trim();
});

function open() {
  if (newest.value) tickets.openTicketPopup(newest.value.id);
  else tickets.openTicketsPopup();
}
</script>

<template>
  <section v-if="tickets.navBadgeCount > 0" class="lz-panel summary-card" role="button" tabindex="0" @click="open" @keydown.enter="open">
    <div class="lz-panel__head">
      <v-icon icon="mdi-lifebuoy" size="20" />
      <span class="text-body-large font-weight-medium">{{ t("$vuetify.profile.support") }}</span>
      <v-spacer />
      <v-badge :content="localDigits(tickets.navBadgeCount)" color="info" inline />
    </div>
    <div v-if="preview" class="support-preview text-body-medium text-medium-emphasis" dir="auto">{{ preview }}</div>
  </section>
</template>

<style scoped>
.summary-card {
  cursor: pointer;
}
.support-preview {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
