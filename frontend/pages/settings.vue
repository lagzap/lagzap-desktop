<script setup lang="ts">
import { useDisplay, useLocale } from "vuetify";
import Container from "~/components/layout/Container.vue";
import Appearance from "~/components/settings/Appearance.vue";
import Routing from "~/components/settings/Routing.vue";
import BandwidthCaps from "~/components/settings/BandwidthCaps.vue";
import Privacy from "~/components/settings/Privacy.vue";
import Startup from "~/components/settings/Startup.vue";
import ClearDNSCache from "~/components/settings/ClearDNSCache.vue";
import Other from "~/components/settings/Other.vue";
import UninstallDriver from "~/components/settings/UninstallDriver.vue";
import Version from "~/components/settings/Version.vue";
import SettingRow from "~/components/settings/SettingRow.vue";
import SettingSection from "~/components/settings/SettingSection.vue";
import {
  PAGE_SECTIONS,
  SETTINGS_QUERY,
  createVisibilityRegistry,
} from "~/components/settings/settingsSearch";

const locale = useLocale();
const { t } = locale;
const { mobile } = useDisplay();

// Rarely needed options stay folded until asked for (or searched).
const showMore = ref(false);
const search = ref("");
const query = computed(() => search.value.trim().toLowerCase());
const advancedOpen = computed(() => showMore.value || !!query.value);

provide(SETTINGS_QUERY, query);
const pageSections = createVisibilityRegistry();
provide(PAGE_SECTIONS, pageSections);
const noResults = computed(() => !!query.value && !pageSections.anyVisible.value);

// Rows under Advanced while it is folded: GPU, DNS cache, driver.
const ADVANCED_ROWS = 3;

const sections = computed(() => [
  { id: "appearance", label: t("$vuetify.settings.appearance") },
  { id: "routing", label: t("$vuetify.settings.route.routeSettings") },
  { id: "bandwidth", label: t("$vuetify.navigation.bandwidthControl") },
  { id: "privacy", label: t("$vuetify.settings.privacy.title") },
  { id: "startup", label: t("$vuetify.settings.startup.title") },
  { id: "advanced", label: t("$vuetify.settings.advanced") },
  { id: "about", label: t("$vuetify.settings.about") },
]);

const activeId = ref("appearance");
const counts = ref<Record<string, number>>({});

function countRows() {
  const next: Record<string, number> = {};
  for (const { id } of sections.value) {
    if (id === "about") continue;
    next[id] = id === "advanced"
      ? ADVANCED_ROWS
      : document.querySelectorAll(`#${id} .setting-row`).length;
  }
  counts.value = next;
}

function goTo(id: string) {
  activeId.value = id;
  if (id === "advanced") showMore.value = true;
  nextTick(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

// The nav follows the section at the top of the view while scrolling.
let observer: IntersectionObserver | undefined;
onMounted(() => {
  countRows();
  observer = new IntersectionObserver(
    (entries) => {
      const top = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) activeId.value = top.target.id;
    },
    { rootMargin: "0px 0px -75% 0px" },
  );
  for (const { id } of sections.value) {
    const el = document.getElementById(id);
    if (el) observer.observe(el);
  }
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => locale.current.value, () => nextTick(countRows));
</script>

<template>
  <div>
    <Container>
      <template #header>
        <v-app-bar-title class="text-subtitle-1">
          {{ t('$vuetify.settings.title') }}
        </v-app-bar-title>
      </template>

      <div class="settings-page">
        <div class="settings-top">
          <div class="settings-top__note">
            {{ t('$vuetify.settings.autoSave') }}
          </div>
          <label class="settings-search">
            <v-icon
              icon="mdi-magnify"
              size="16"
            />
            <input
              v-model="search"
              type="search"
              :placeholder="t('$vuetify.settings.searchPlaceholder')"
              :aria-label="t('$vuetify.settings.searchPlaceholder')"
              @keyup.escape="search = ''"
            >
          </label>
        </div>

        <div
          class="settings-layout"
          :class="{ 'settings-layout--stacked': mobile }"
        >
          <nav
            v-if="!mobile"
            class="settings-nav"
          >
            <button
              v-for="section in sections"
              :key="section.id"
              type="button"
              class="settings-nav__item"
              :class="{ 'settings-nav__item--on': activeId === section.id }"
              @click="goTo(section.id)"
            >
              <span>{{ section.label }}</span>
              <span
                v-if="counts[section.id]"
                class="settings-nav__count"
              >{{ counts[section.id] }}</span>
            </button>
          </nav>

          <div class="settings-content">
            <Appearance />
            <Routing />
            <BandwidthCaps />
            <Privacy />
            <Startup />

            <SettingSection
              id="advanced"
              :title="t('$vuetify.settings.advanced')"
            >
              <SettingRow
                no-search
                :label="t(advancedOpen ? '$vuetify.settings.showFewerOptions' : '$vuetify.settings.showMoreOptions')"
              >
                <v-btn
                  :icon="advancedOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                  size="small"
                  variant="text"
                  :aria-label="t(advancedOpen ? '$vuetify.settings.showFewerOptions' : '$vuetify.settings.showMoreOptions')"
                  @click="showMore = !showMore"
                />
              </SettingRow>
              <template v-if="advancedOpen">
                <Other />
                <ClearDNSCache />
                <UninstallDriver />
              </template>
            </SettingSection>

            <SettingSection
              id="about"
              :title="t('$vuetify.settings.about')"
            >
              <Version />
            </SettingSection>

            <div
              v-if="noResults"
              class="settings-empty"
            >
              {{ t('$vuetify.settings.noResults', search.trim()) }}
            </div>
          </div>
        </div>
      </div>
    </Container>
  </div>
</template>

<style scoped>
.settings-page {
  max-width: 920px;
  padding: 16px 20px 28px;
}

.settings-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.settings-top__note {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
}

.settings-search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 240px;
  padding: 7px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  color: rgba(var(--v-theme-on-surface), 0.55);
  cursor: text;
}

.settings-search:focus-within {
  border-color: rgba(var(--v-theme-on-surface), 0.3);
}

.settings-search input {
  flex: 1 1 auto;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.8125rem;
}

.settings-search input::placeholder {
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.settings-layout {
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.settings-layout--stacked {
  grid-template-columns: minmax(0, 1fr);
}

.settings-nav {
  position: sticky;
  top: 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.settings-nav__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 0.8125rem;
  text-align: start;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.settings-nav__item:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgb(var(--v-theme-on-surface));
}

.settings-nav__item:focus-visible {
  outline: 2px solid rgba(var(--v-theme-on-surface), 0.6);
  outline-offset: 1px;
}

.settings-nav__item--on {
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgb(var(--v-theme-on-surface));
  font-weight: 600;
}

.settings-nav__count {
  font-size: 0.6875rem;
  font-weight: 400;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.settings-content {
  min-width: 0;
}

.settings-empty {
  padding: 32px 0;
  text-align: center;
  font-size: 0.8125rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
}
</style>
