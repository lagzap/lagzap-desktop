<script setup lang="ts">
import type { Title } from "~/bindings/github.com/lagzap/zap/data";
import AdminLogDialog from "~/components/admin/AdminLogDialog.vue";
import ChangelogBadge from "~/components/title/ChangelogBadge.vue";
import TitleFavoriteButton from "~/components/title/TitleFavoriteButton.vue";
import { usePlanAccess } from "~/composables/usePlanAccess";
import { useLocale } from "vuetify";

/** The title's own actions: what changed, the main card's actions (connection
 * quality, rate, report), the admins' console and the pin. */
const props = defineProps<{ title: Title; changelogSince: number }>();
const { t } = useLocale();
const store = useStore();
const { admin } = usePlanAccess();
const logOpen = ref(false);
</script>

<template>
  <div class="d-flex align-center">
    <ChangelogBadge
      dense
      :entries="props.title.updates"
      :since="props.changelogSince"
    />
    <div id="title-main-actions" class="d-flex align-center" />
    <template v-if="admin">
      <v-btn
        v-tooltip:bottom="t('$vuetify.consoleLog.open')"
        icon="mdi-console"
        color="on-surface"
        variant="text"
        size="small"
        :aria-label="t('$vuetify.consoleLog.open')"
        @click="logOpen = true"
      />
      <AdminLogDialog
        v-model="logOpen"
        :id="props.title.id"
        kind="title"
        :name="store.titleName(props.title.name)"
      />
    </template>
    <TitleFavoriteButton :title-id="props.title.id" />
  </div>
</template>
