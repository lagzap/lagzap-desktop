<script lang="ts" setup>
import TitleIcon from "~/components/title/TitleIcon.vue";
import { useDisplay, useLocale } from "vuetify";
import { useFuzzySearch } from "~/composables/useFuzzySearch";
import PlanBanner from "~/components/plan/PlanBanner.vue";
import SessionBanner from "~/components/plan/SessionBanner.vue";

const props = withDefaults(
  defineProps<{
    /** Edge-to-edge content: no rounded card / outer margin */
    flush?: boolean;
  }>(),
  { flush: false },
);

const locale = useLocale();
const { t } = locale
const store = useStore();
// On while LagZap is paused: orange with a pause, not green.
const { titlePaused } = useLagzapPaused();
const router = useRouter();
const route = useRoute();
const { mobile, height } = useDisplay();
const sidebar = inject<Ref<boolean>>("sidebar");
// Admin Tools is a debug window: no plan or offer banner there.
const adminWindow = computed(() => route.meta.layout === "admin");
const showPlanBanner = computed(() => !adminWindow.value);

const titles = computed(() => Object.values(store.titles))
const searchMode = ref(false);
// Report a bug or send feedback, from any page.
const reportOpen = ref(false);

const searchInput = ref<{ focus: () => void } | null>(null);
// The field only exists once search mode is on; focus it after it is rendered.
watch(searchMode, (on) => on && nextTick(() => searchInput.value?.focus()));

// Use fuzzy search composable
const { searchQuery, searchResults, handleSearch } = useFuzzySearch(titles, store);

// The sidebar's search icon (QuickAccess) asks for the search too.
const openSearch = () => (searchMode.value = true);
// Cards animate in only while the page is arriving: ones that mount later (live data) just appear.
const entering = ref(true);
onMounted(() => setTimeout(() => (entering.value = false), 1200));
onMounted(() => window.addEventListener("lz-open-search", openSearch));
onUnmounted(() => window.removeEventListener("lz-open-search", openSearch));

onMounted(() => {
  window.addEventListener("keydown", (event) => {
    // Use code for language-independent hotkeys
    if ((event.ctrlKey || event.metaKey) && event.code === "KeyF") {
      event.preventDefault();
      searchMode.value = true;
    } else if (event.code === "Slash") {
      event.preventDefault();
      searchMode.value = true;
    }
  });
});
</script>

<template>
  <v-main :class="{ 'lz-entering': entering }">
    <!-- Admin Tools has its own top bar (layouts/admin.vue): the page name
         and actions go there. -->
    <v-app-bar
      v-if="!adminWindow"
      absolute
      location="top"
      density="compact"
      color="background"
      :style="{
        position: 'fixed',
        '--wails-draggable': 'drag',
        [$vuetify.locale.isRtl ? 'padding-left' : 'padding-right']: mobile ? '108px' : '144px',
      }"
    >
      <v-scroll-y-transition leave-absolute>
        <div v-if="!searchMode" class="v-toolbar__content">
          <!-- Phone size with the sidebar hidden: the button that opens it. -->
          <v-app-bar-nav-icon v-if="mobile && !sidebar" @click="sidebar = true" />
          <slot name="header" />

          <slot name="toolbar" />

          <!-- Report, on every page, before settings. -->
          <v-btn
            variant="text"
            color="on-surface"
            size="small"
            prepend-icon="mdi-flag-outline"
            class="text-none me-1"
            :text="t('$vuetify.tickets.reportShort')"
            @click="reportOpen = true"
          />
          <DialogBugFeedback v-model="reportOpen" />
          <!-- Settings beside search, on every page but Settings. -->
          <v-btn
            v-if="route.name !== 'settings'"
            icon="mdi-cog"
            :density="mobile ? 'comfortable' : 'default'"
            :to="{ name: 'settings' }"
            :aria-label="t('$vuetify.navigation.settings')"
          />
          <v-btn
            icon="mdi-magnify"
            :density="mobile ? 'comfortable' : 'default'"
            @click="searchMode = true"
          />
          <v-btn
            v-if="false"
            icon="mdi-chat-question"
          />
        </div>
        <div v-else class="v-toolbar__content">
          <v-btn icon="mdi-arrow-left" @click="searchMode = false" />
          <v-autocomplete
            ref="searchInput"
            :model-value="null"
            :search="searchQuery"
            autofocus
            variant="plain"
            density="compact"
            persistent-placeholder
            :placeholder="t('$vuetify.common.searchPlaceholder')"
            hide-details
            single-line
            clearable
            menu-icon=""
            :items="searchResults"
            item-title="localizedName"
            item-value="id"
            class="mx-4 auto-complete-style-fix"
            :filter="() => true"
            :custom-filter="() => true"
            @keyup.escape="searchMode = false"
            @update:model-value="(item) => item && router.push({ name: 'title-id', params: { id: item } })"
            @update:search="(value) => handleSearch(value || '')"
          >
            <template v-slot:item="{ props, item }">
              <v-list-item
                v-bind="props"
                :title="item.localizedName"
              >
                <template #prepend>
                  <TitleIcon :image="item.icon_url" :size="40" rounded="circle" class="me-4" />
                </template>
                <template #append>
                  <v-tooltip :text="store.isTitleActive(item.id) ? (store.ndisRunning ? t('$vuetify.status.active') : t('$vuetify.status.serviceNotRunning')) : t('$vuetify.status.inactive')">
                    <template v-slot:activator="{ props }">
                      <v-btn
                        v-bind="props"
                        :color="titlePaused(item.id) ? 'warning' : store.isTitleActive(item.id) ? 'green' : 'secondary'"
                        :icon="titlePaused(item.id) ? 'mdi-pause' : store.ndisRunning ? 'mdi-circle-medium' : 'mdi-circle-small'"
                        variant="text"
                        size="md"
                        :disabled="store.titleComingSoon(item.id)"
                        @click.stop.prevent="store.toggleTitleState(item)"
                      />
                    </template>
                  </v-tooltip>
                </template>
              </v-list-item>
            </template>
          </v-autocomplete>
        </div>
      </v-scroll-y-transition>
    </v-app-bar>

    <v-card
      :rounded="props.flush ? 0 : 'xl'"
      class="v-card--topborder"
      :class="props.flush ? 'container-flush' : 'me-2 mb-2'"
      :height="height - 56"
      :style="props.flush ? { margin: 0, borderRadius: 0 } : undefined"
    >
      <template v-if="!!$slots.title" #title>
        <slot name="title" />
      </template>
      <template v-if="!!$slots.subtitle" #subtitle>
        <slot name="subtitle" />
      </template>
      <template v-if="!!$slots.actions" #actions>
        <slot name="actions" />
      </template>

      <div
        class="h-100"
        :class="props.flush ? 'overflow-hidden' : 'overflow-y-auto lz-scrollbar'"
      >
        <SessionBanner v-if="showPlanBanner" />
        <PlanBanner v-if="showPlanBanner" />
        <slot />
      </div>
    </v-card>

    <slot name="outside" />
  </v-main>
</template>

<style>
.auto-complete-style-fix {
  .v-field__input {
    padding-top: 0;
  }
}

.container-flush {
  margin: 0 !important;
  border-radius: 0 !important;
}
</style>
