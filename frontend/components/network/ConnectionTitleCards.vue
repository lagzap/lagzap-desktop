<script setup lang="ts">
import { useLocale } from "vuetify";
import type { Title } from "~/bindings/github.com/lagzap/zap/data";
import TitleAvatar from "~/components/plan/TitleAvatar.vue";
import TitleActiveToggle from "~/components/title/TitleActiveToggle.vue";
import { useTitleMenu } from "~/composables/useTitleMenu";
import { useFavoriteTitles } from "~/composables/useFavoriteTitles";
import { useFavoritePick } from "~/composables/useFavoritePick";
import { useLocalStorage } from "@vueuse/core";

/** Above the connections table: Favorites (pinned), then Active (the other
 * apps and games that are on) with + to turn one more on. A card opens
 * or closes its connections in the table; its dot (a switch on hover) turns
 * it on or off. */
const props = defineProps<{
  /** Connections per title id, as the table lists them. */
  counts: Map<string, number>;
  /** Data moved per title id over its connections now. */
  usage: Map<string, number>;
  /** Whether the table shows a title's connections. */
  isOpen: (titleId: string) => boolean;
}>();
const emit = defineEmits<{ toggle: [titleId: string] }>();

const { t } = useLocale();
const store = useStore();
const router = useRouter();
const { favoriteTitles } = useFavoriteTitles();
const { startPicking } = useFavoritePick();
const titleMenu = useTitleMenu();

/** The most used first: a snapshot of the data moved per title, taken when the
 * page opens and again every minute, so the order holds still in between. */
const USAGE_REFRESH_MS = 60_000;
const usageRank = shallowRef(new Map<string, number>());
let rankedWithUsage = false;
function refreshUsageRank() {
  rankedWithUsage = props.usage.size > 0;
  const titles = [...(store.titles ?? [])];
  titles.sort(
    (a, b) =>
      (props.usage.get(b.id) ?? 0) - (props.usage.get(a.id) ?? 0) ||
      Number(store.isTitleActive(b.id)) - Number(store.isTitleActive(a.id)),
  );
  usageRank.value = new Map(titles.map((title, i) => [title.id, i]));
}
const rankOf = (title: Title) => usageRank.value.get(title.id) ?? Number.MAX_SAFE_INTEGER;
let usageTimer: ReturnType<typeof setInterval> | undefined;
// Ranked before the first paint, and once more when the first connections
// arrive, so cards never reshuffle after the page shows.
refreshUsageRank();
watch(
  () => [props.usage.size, store.titles?.length ?? 0],
  () => {
    if (!rankedWithUsage || usageRank.value.size === 0) refreshUsageRank();
  },
);
onMounted(() => {
  usageTimer = setInterval(refreshUsageRank, USAGE_REFRESH_MS);
});
onUnmounted(() => {
  clearInterval(usageTimer);
  clearTimeout(growTimer);
});

/** Favorites (pinned), then Active: the other apps and games that are on or
 * have connections, most used first, with + to turn one more on. */
const sections = computed(() => {
  const pinned = new Set(favoriteTitles.value.map((title) => title.id));
  const active = (store.titles ?? [])
    .filter(
      (title) => !pinned.has(title.id) && (store.isTitleActive(title.id) || (props.counts.get(title.id) ?? 0) > 0),
    )
    .sort((a, b) => rankOf(a) - rankOf(b));
  const list: { key: "favorites" | "active"; label: string; titles: Title[] }[] = [];
  if (favoriteTitles.value.length) {
    list.push({ key: "favorites", label: t("$vuetify.navigation.favorites"), titles: favoriteTitles.value });
  }
  list.push({ key: "active", label: t("$vuetify.navigation.active"), titles: active });
  return list;
});

/** Four cards a section at most, so the page stays about connections: the
 * most used first; the rest sit behind "Show N more", which opens the
 * section with them grown in below. Active's + takes one of the four. */
const MAX_CARDS = 4;
const expanded = ref(new Set<string>());

/** Opened with "Show more", a section can be sorted: Favorites by its pinned
 * order, name or most used; Active by most used, name or recently used. */
type SortMode = "pinned" | "used" | "name" | "recent";
const sortModes = {
  favorites: useLocalStorage<SortMode>("lz-connections-favorites-sort", "pinned"),
  active: useLocalStorage<SortMode>("lz-connections-active-sort", "used"),
};
function sortOptions(key: "favorites" | "active") {
  const all = {
    pinned: t("$vuetify.navigation.sortPinned"),
    used: t("$vuetify.navigation.sortUsed"),
    name: t("$vuetify.navigation.sortName"),
    recent: t("$vuetify.navigation.sortRecent"),
  };
  const modes: SortMode[] = key === "favorites" ? ["pinned", "name", "used"] : ["used", "name", "recent"];
  return modes.map((value) => ({ value, title: all[value] }));
}
function sortTitles(key: "favorites" | "active", list: Title[]) {
  const mode = sortModes[key].value;
  const name = (title: Title) => String(store.titleName(title.name));
  if (mode === "name") return [...list].sort((a, b) => name(a).localeCompare(name(b)));
  if (mode === "recent") {
    const used = (title: Title) => store.titleStates[title.id]?.visited_at ?? 0;
    return [...list].sort((a, b) => used(b) - used(a) || name(a).localeCompare(name(b)));
  }
  if (mode === "used") return [...list].sort((a, b) => rankOf(a) - rankOf(b));
  return list;
}
function shown(section: { key: string; titles: Title[] }) {
  const room = MAX_CARDS - (section.key === "active" ? 1 : 0);
  const open = expanded.value.has(section.key);
  if (section.titles.length <= room) {
    return { titles: sortTitles(section.key as "favorites" | "active", section.titles), hidden: [] as Title[], more: false, open: false };
  }
  const top = [...section.titles].sort((a, b) => rankOf(a) - rankOf(b)).slice(0, room - 1);
  const keep = new Set(top.map((title) => title.id));
  const visible = section.titles.filter((title) => keep.has(title.id));
  const hidden = section.titles.filter((title) => !keep.has(title.id));
  const all = sortTitles(section.key as "favorites" | "active", [...visible, ...hidden]);
  return { titles: open ? all : visible, hidden, more: !open, open };
}
const views = computed(() => sections.value.map((section) => ({ ...section, view: shown(section) })));
// Cards grow in only when "Show more" opens a section, never as the page loads.
const growing = ref(false);
let growTimer: ReturnType<typeof setTimeout> | undefined;
function setExpanded(key: string, open: boolean) {
  growing.value = true;
  clearTimeout(growTimer);
  growTimer = setTimeout(() => (growing.value = false), 400);
  const next = new Set(expanded.value);
  if (open) next.add(key);
  else next.delete(key);
  expanded.value = next;
}

/** A sort menu shows once all of a section's cards do. */
type SectionView = { key: string; view: { more: boolean; titles: Title[] } };
const canSort = (section: SectionView) => !section.view.more && section.view.titles.length > 1;

/** With connections, the card opens or closes them; without, its page. */
function open(title: Title, event?: Event) {
  // Its switch (or chip) and pin are their own; never the card's click.
  if ((event?.target as HTMLElement | null)?.closest?.(".tat, .ctc__pin")) return;
  if ((props.counts.get(title.id) ?? 0) > 0) emit("toggle", title.id);
  else void router.push({ name: "title-id", params: { id: title.id } });
}

</script>

<template>
  <!-- The same cards as Apps & Games: icon, name, and the dot that turns
       into the switch on hover (TitleActiveToggle). Off: half grey. -->
  <template v-for="section in views" :key="section.key">
    <div class="ctc__head d-flex align-center text-title-small text-medium-emphasis">
      <span class="flex-grow-1">{{ section.label }}</span>
      <v-menu v-if="canSort(section)" location="bottom end">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            icon
            size="x-small"
            variant="text"
            density="comfortable"
            color="on-surface"
            :aria-label="t('$vuetify.navigation.sort')"
          >
            <v-icon size="16">mdi-sort</v-icon>
          </v-btn>
        </template>
        <v-list density="compact">
          <v-list-item
            v-for="opt in sortOptions(section.key)"
            :key="opt.value"
            :title="opt.title"
            :active="sortModes[section.key].value === opt.value"
            @click="sortModes[section.key].value = opt.value"
          />
        </v-list>
      </v-menu>
    </div>
    <v-row density="compact" class="ctc">
      <TransitionGroup :name="growing ? 'ctc-grow' : ''">
      <v-col
        v-for="title in section.view.titles"
        :key="title.id"
        cols="12"
        sm="6"
        lg="4"
        xl="3"
      >
        <v-card
          class="py-1 ctc__card tat-host"
          :class="{
            'ctc__card--open': isOpen(title.id),
            'ctc__card--off': !store.isTitleActive(title.id),
          }"
          @click="open(title, $event)"
          @contextmenu="titleMenu.openAt($event, title.id)"
        >
          <v-list-item :title="store.titleName(title.name)">
            <template #prepend>
              <TitleAvatar :size="40" :image="title.icon_url" class="me-4" />
            </template>
            <template #append>
              <div class="d-flex align-center">
                <!-- Pinned: one of the Favorites. -->
                <v-icon
                  v-if="section.key === 'favorites'"
                  v-tooltip:top="t('$vuetify.navigation.favorites')"
                  icon="mdi-pin"
                  size="16"
                  class="ctc__pin me-1"
                />
                <TitleActiveToggle :title="title" />
              </div>
            </template>
          </v-list-item>
        </v-card>
      </v-col>
      </TransitionGroup>
      <!-- More than fit: their icons and "+N", which opens the section. -->
      <v-col v-if="section.view.more" cols="12" sm="6" lg="4" xl="3">
        <button type="button" class="ctc__add ctc__more" @click="setExpanded(section.key, true)">
          <v-avatar-group class="ctc__stack" :size="28" :gap="-8">
            <v-avatar
              v-for="title in section.view.hidden.slice(0, 3)"
              :key="title.id"
              rounded="lg"
              class="ctc__stack-icon"
            >
              <TitleAvatar :size="28" :image="title.icon_url" />
            </v-avatar>
          </v-avatar-group>
          <span class="text-body-large">{{ t("$vuetify.connections.showMore", localDigits(section.view.hidden.length)) }}</span>
        </button>
      </v-col>
      <!-- Active: + picks one more app or game to turn on. Opened, it comes
           before Show less. -->
      <v-col v-if="section.key === 'active'" cols="12" sm="6" lg="4" xl="3">
        <button type="button" class="ctc__add" @click="startPicking('active')">
          <span class="ctc__add-icon"><v-icon icon="mdi-plus" size="20" /></span>
          <span class="text-body-large">{{ t("$vuetify.navigation.addAppOrGame") }}</span>
        </button>
      </v-col>
      <!-- Opened: back to four. -->
      <v-col v-if="section.view.open" cols="12" sm="6" lg="4" xl="3">
        <button type="button" class="ctc__add" @click="setExpanded(section.key, false)">
          <span class="ctc__add-icon"><v-icon icon="mdi-chevron-up" size="20" /></span>
          <span class="text-body-large">{{ t("$vuetify.connections.showLess") }}</span>
        </button>
      </v-col>
    </v-row>
  </template>
</template>

<style scoped>
.ctc {
  margin-bottom: 8px;
}

.ctc__head {
  margin: 4px 4px 6px;
}

.ctc__pin {
  opacity: 0.6;
}

/* Cards opened from "Show more" grow down, and fold back up when closed. */
.ctc-grow-enter-active,
.ctc-grow-leave-active {
  overflow: hidden;
  max-height: 140px;
  transition:
    max-height 300ms cubic-bezier(0.2, 0, 0, 1), padding 300ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms cubic-bezier(0.2, 0, 0, 1);
}

.ctc-grow-enter-from,
.ctc-grow-leave-to {
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  opacity: 0;
}

/* Off: the card half grey, its icon too. */
.ctc__card--off {
  filter: grayscale(0.5);
}

.ctc__card--off :deep(.v-list-item__prepend),
.ctc__card--off :deep(.v-list-item-title) {
  opacity: 0.7;
}

/* Its connections shown in the table below. */
.ctc__card--open {
  box-shadow: 0 0 0 1px rgba(var(--v-theme-on-surface), 0.32);
}

/* The + card: a card's size, dashed, its words where a card's name is. */
.ctc__add {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  height: 56px;
  padding: 0 16px;
  border: 1.5px dashed rgba(var(--v-theme-on-surface), 0.25);
  border-radius: 24px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.7);
  cursor: pointer;
  transition: background 100ms cubic-bezier(0.2, 0, 0, 1), color 100ms cubic-bezier(0.2, 0, 0, 1);
}

.ctc__add:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
  color: rgb(var(--v-theme-on-surface));
}

/* The "+N" card: a solid border, the hidden ones' icons overlapping. */
.ctc__more {
  border-style: solid;
  border-width: 1px;
  border-color: rgba(var(--v-theme-on-surface), 0.12);
}

.ctc__stack {
  flex: none;
  min-width: 40px;
}

/* No fill behind the icons: the avatar's own colour would show through. */
.ctc__stack .ctc__stack-icon {
  background: transparent;
}

.ctc__add-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  flex: none;
}
</style>
