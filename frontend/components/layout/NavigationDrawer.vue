<script setup lang="ts">
import { useDisplay, useTheme } from "vuetify";
import QuickAccess from "./QuickAccess.vue";
import { Events } from "@wailsio/runtime";
import { useLocale } from "vuetify";
import { QuitApp, RestartApp } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import DiscordIcon from "~/components/icons/DiscordIcon.vue";
import XIcon from "~/components/icons/XIcon.vue";
import TelegramIcon from "~/components/icons/TelegramIcon.vue";
import LatencyChip from "~/components/network/LatencyChip.vue";
import TitleIcon from "~/components/title/TitleIcon.vue";
import TickSpinner from "~/components/common/TickSpinner.vue";
import { formatSpeed, localDigits } from "~/utils/localeFormat";
import { useLocalStorage } from "@vueuse/core";
import { useMonitoringStore } from "~/stores/monitoring";
import { useOptimize } from "~/composables/useOptimize";
import { activeLimitCount, totalDownloadSpeed, watchBandwidth } from "~/composables/useBandwidthControl";
import { openAdminTools } from "~/composables/useAdminToolsWindow";
import { useAppClosing } from "~/composables/useAppClosing";
import DialogLogout from "~/components/layout/DialogLogout.vue";

const { t } = useLocale();
const data = useSanctumUser<DataResponse>();
const user = computed(() => data.value.user);
const { planName, planStatusLabel } = useAccountStatus();
const planSubtitle = computed(
  () => `${planName.value}   ${planStatusLabel.value}`
);
const { mobile } = useDisplay();
const store = useStore();
const theme = useTheme();

const { paused, resume } = useLagzapPaused();
// Bandwidth Control lives in the account menu; pinned, it also shows in the
// sidebar. There, hovered or its speed pinned (right-click): the speed
// streams (as on its page) and shows. Both pins are kept on this PC.
const bandwidthInSidebar = useLocalStorage("lz-nav-bandwidth-pinned", false);
function toggleBandwidthInSidebar(event: Event) {
  event.preventDefault();
  event.stopPropagation();
  bandwidthInSidebar.value = !bandwidthInSidebar.value;
}
const bandwidthHover = ref(false);
const speedPinned = useLocalStorage("lz-nav-speed-pinned", false);
const bandwidthHovered = computed(() => bandwidthInSidebar.value && (bandwidthHover.value || speedPinned.value));
let speedStreaming = false;
watchEffect(() => {
  const on = bandwidthHovered.value;
  if (on !== speedStreaming) {
    speedStreaming = on;
    watchBandwidth(on);
  }
});
onBeforeUnmount(() => {
  if (speedStreaming) watchBandwidth(false);
  speedStreaming = false;
});
function setBandwidthHovered(on: boolean) {
  bandwidthHover.value = on;
}
// Right-click on Internet Routing: Optimize and Bandwidth Control, at the
// pointer.
const { optimize, cooldownLeft, optimizeLabel } = useOptimize();
const routingMenu = ref(false);
const routingMenuAt = ref<[number, number]>([0, 0]);
function openRoutingMenu(event: MouseEvent) {
  event.preventDefault();
  routingMenuAt.value = [event.clientX, event.clientY];
  routingMenu.value = true;
}
function optimizeFromMenu() {
  routingMenu.value = false;
  void optimize();
}

function toggleSpeedPinned(event: MouseEvent) {
  event.preventDefault();
  speedPinned.value = !speedPinned.value;
}
// A data sync step or the session request failing and being retried: a
// spinner in the main switch's knob, and the switch's tooltip says why.
// The switch still works.
const syncText = computed(() => {
  if (!store.appReady) return "";
  if (store.sessionProblem != null) return t("$vuetify.service.sessionRetrying");
  if (!store.syncProblem) return "";
  return t(store.syncProblem.failed ? "$vuetify.service.syncFailed" : "$vuetify.service.syncRetrying");
});
// The cloud link shows on the switch itself: amber while offline, blue with
// a spinning ring while reconnecting; hovering it explains what that means.
const cloudText = computed(() => {
  if (store.internetStatus === "offline") return t("$vuetify.status.offlineSwitchHint");
  if (store.internetStatus === "reconnecting") return t("$vuetify.status.reconnectingSwitchHint");
  return "";
});
const switchColor = computed(() => {
  if (store.error) return "red";
  if (store.internetStatus === "offline") return "warning";
  if (store.internetStatus === "reconnecting") return "info";
  return "green";
});
const switchLoading = computed(() => {
  if (store.ndisToggling) return true;
  if (syncText.value) return "warning";
  if (store.internetStatus === "reconnecting") return "info";
  return false;
});
/** The popup on the main switch: its state, and why it is coloured. */
const switchState = computed(() =>
  t(store.ndisRunning ? "$vuetify.accountStatus.running" : "$vuetify.accountStatus.paused"),
);
const switchDetail = computed(() => syncText.value || cloudText.value);
async function onRoutingToggle(wantOn: boolean | null) {
  if (wantOn == null || wantOn === store.ndisRunning || store.ndisToggling) return;
  try {
    await store.setNDIS(wantOn);
  } catch (error) {
    console.warn("Routing toggle failed:", error);
  }
}

// Counts beside the menu items: the game connections (the same ones the
// Connections page lists) and the internets when there is more than one.
const { connections } = useMonitoringStore();
const connectionCount = computed(
  () => connections.value?.filter((c) => !!c.profile_id).length ?? 0
);
/** The titles with the most connections, for the Connections item: the top
 * two as overlapping icons, then the number of connections left. Hovering
 * that number lists the next titles' icons, then what is left after them. */
const HIDDEN_TITLES_SHOWN = 10;
const connectionTitles = computed(() => {
  const byTitle = new Map<string, number>();
  for (const c of connections.value ?? []) {
    if (!c.profile_id || !c.title_id) continue;
    byTitle.set(c.title_id, (byTitle.get(c.title_id) ?? 0) + 1);
  }
  const ranked = [...byTitle.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({ title: store.titles.find((t) => t.id === id), count }))
    .filter((x) => !!x.title);
  const top = ranked.slice(0, 2);
  const shown = top.reduce((n, x) => n + x.count, 0);
  const left = ranked.length > 2 ? connectionCount.value - shown : 0;
  const hidden = ranked.slice(2, 2 + HIDDEN_TITLES_SHOWN);
  const hiddenLeft = left - hidden.reduce((n, x) => n + x.count, 0);
  return { top, left, hidden, hiddenLeft };
});
const model = defineModel<boolean>({
  required: false,
  default: false,
});

onActivated(async () => {
  Events.On("service-started", async () => {
    await store.startProxy();
  });

  if (store.serviceReady) {
    await store.startProxy();
  }
});

const quiting = ref(false)
const logoutDialog = ref(false);
const { checking: updateChecking, checkForUpdate } = useUpdateCheck(t)
const tickets = useTicketsStore()
const bugFeedbackOpen = ref(false)
function toggleHelpCenter() {
  if (tickets.popupOpen) tickets.minimizeTicketPopup()
  else if (tickets.popupVisible) tickets.expandTicketPopup()
  else tickets.openTicketsPopup()
}
// The open chat's subject, or Help Center on the list.
const helpTitle = computed(() =>
  (tickets.popupShowingChat && tickets.activeTicket?.subject) || t('$vuetify.tickets.helpCenter')
)
// Admin accounts get Admin Tools here on every build, production included.
const { admin: isAdmin } = usePlanAccess()

// Exit asks first (Cancel is the default), and can restart instead. Both
// quit like the tray's Quit; before, Exit only hid the window to the tray.
const exitDialog = ref(false);
const exitCancelBtn = ref<{ $el?: HTMLElement } | null>(null);
function exit() {
  exitDialog.value = true;
}
const { markClosing, clearClosing } = useAppClosing();
async function confirmExit(restart: boolean) {
  quiting.value = true;
  exitDialog.value = false;
  markClosing();
  try {
    if (restart) await RestartApp();
    else await QuitApp();
  } catch (error) {
    console.warn("Exit failed:", error);
    quiting.value = false;
    clearClosing();
  }
}
</script>

<template>
  <v-navigation-drawer
    v-model:model-value="model"
    :permanent="!mobile"
    :floating="!mobile"
    :color="mobile ? 'background' : 'transparent'"
  >
    <template #prepend>
      <v-menu width="300">
        <template v-slot:activator="{ props }">
          <v-list-item rounded="xl" height="56">
            <!-- The name opens the same menu as the logo (Dashboard is in the
                 list below). -->
            <template #title>
              <span class="nav-home cursor-pointer" v-bind="props">
                <LogoName class="ms-3 me-1" />
              </span>
            </template>
            <template #prepend>
              <span class="cursor-pointer" v-bind="props">
                <v-avatar rounded="circle" size="40" :color="theme.current.value.dark ? 'transparent' : undefined">
                  <LagzapLogo />
                </v-avatar>
                <v-icon icon="mdi-chevron-down" size="xs" />
              </span>
            </template>

            <template #append>
              <!-- LagZap's main switch: running, or paused (everything goes
                   direct). -->
              <v-menu
                open-on-hover
                location="bottom"
                :open-delay="200"
                :close-on-content-click="false"
                max-width="280">
                <template #activator="{ props: info }">
                  <span
                    v-bind="info"
                    class="d-inline-flex">
                    <v-switch
                      :model-value="store.ndisRunning"
                      hide-details
                      density="compact"
                      :inset="false"
                      thumb-color="white"
                      :true-icon="null"
                      :false-icon="null"
                      :color="switchColor"
                      :disabled="!store.serviceReady || store.loading || store.ndisToggling"
                      :loading="switchLoading"
                      :aria-label="t(store.ndisRunning ? '$vuetify.accountStatus.running' : '$vuetify.accountStatus.paused')"
                      :aria-description="syncText || cloudText || undefined"
                      class="nav-main-switch flex-grow-0"
                      @update:model-value="onRoutingToggle">
                      <template #loader="{ color }">
                        <TickSpinner :color="color" />
                      </template>
                    </v-switch>
                  </span>
                </template>
                <v-card class="pa-3">
                  <div class="text-body-medium font-weight-medium">
                    {{ switchState }}
                  </div>
                  <div
                    v-if="switchDetail"
                    class="text-body-small text-medium-emphasis mt-1">
                    {{ switchDetail }}
                  </div>
                </v-card>
              </v-menu>
            </template>
          </v-list-item>
        </template>
        <v-card>
          <v-list class="py-1">
            <v-list-item
              v-if="user"
              :to="{ name: 'profile' }"
              :title="user.name ?? t('$vuetify.status.player1')"
              :subtitle="planSubtitle"
            >
              <template #prepend>
                <v-avatar
                  :variant="
                    user.name?.length
                      ? 'tonal'
                      : 'text'
                  "
                >
                  <span
                    v-if="user.name?.length"
                    class="text-xl text-uppercase"
                    >{{ user.name[0] }}</span
                  >
                  <v-icon v-else icon="mdi-account-circle" size="x-large" />
                </v-avatar>
              </template>

              <!-- Opens the account page; the chevron turns with the
                   language direction (style.scss). -->
              <template #append>
                <v-icon icon="mdi-chevron-right" size="20" class="text-medium-emphasis" />
              </template>
            </v-list-item>
          </v-list>
          <v-list density="compact" class="py-1">
            <v-divider />

            <v-list-item prepend-icon="mdi-cog" :to="{ name: 'settings' }">
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.navigation.settings') }}</span>
              </template>
            </v-list-item>
            <v-list-item prepend-icon="mdi-speedometer" :to="{ name: 'bandwidth-control' }" class="nav-pinnable">
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.navigation.bandwidthControl') }}</span>
              </template>
              <template #append>
                <v-btn
                  v-tooltip="bandwidthInSidebar ? t('$vuetify.navigation.unpinFromSidebar') : t('$vuetify.navigation.pinToSidebar')"
                  :icon="bandwidthInSidebar ? 'mdi-pin' : 'mdi-pin-outline'"
                  :aria-label="bandwidthInSidebar ? t('$vuetify.navigation.unpinFromSidebar') : t('$vuetify.navigation.pinToSidebar')"
                  :aria-pressed="bandwidthInSidebar"
                  size="small"
                  variant="text"
                  density="default"
                  class="nav-pin"
                  @click="toggleBandwidthInSidebar"
                  @mousedown.stop
                />
              </template>
            </v-list-item>
            <v-list-item
              prepend-icon="mdi-update"
              :disabled="updateChecking"
              @click="checkForUpdate"
            >
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.settings.checkForUpdate') }}</span>
              </template>
            </v-list-item>
            <v-list-item v-if="isAdmin" prepend-icon="mdi-tools" @click="openAdminTools()">
              <template #title>
                <span class="text-body-small">Admin Tools</span>
              </template>
            </v-list-item>
            <v-list-item prepend-icon="mdi-bug" @click="bugFeedbackOpen = true">
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.tickets.bugFeedback') }}</span>
              </template>
            </v-list-item>
            <v-list-item @click="tickets.openTicketsPopup()">
              <template #prepend>
                <v-icon icon="mdi-chat" />
              </template>
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.tickets.helpCenter') }}</span>
              </template>
              <template #append>
                <v-badge
                  :content="tickets.navBadgeCount"
                  :model-value="tickets.navBadgeCount > 0"
                  color="info"
                  inline
                />
              </template>
            </v-list-item>
            <v-divider />
            
            <v-list-item prepend-icon="mdi-logout" @click="logoutDialog = true">
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.navigation.logout') }}</span>
              </template>
            </v-list-item>
            <v-list-item prepend-icon="mdi-close" @click="exit" :disabled="quiting">
              <template #title>
                <span class="text-body-small">{{ t('$vuetify.navigation.exit') }}</span>
              </template>
            </v-list-item>
            <v-divider />
          </v-list>
          <div class="d-flex justify-center align-center gap-2 mb-2">
            <v-btn size="40" color="accent" variant="text" icon="mdi-instagram" />
            <v-btn size="40" color="accent" variant="text" :icon="XIcon" />
            <v-btn size="40" color="accent" variant="text" :icon="DiscordIcon" />
            <v-btn size="40" color="accent" variant="text" :icon="TelegramIcon" />
          </div>
        </v-card>
      </v-menu>
      <!-- LagZap paused: said on every page, with Resume. -->
      <v-expand-transition>
        <div v-if="paused" class="nav-paused">
          <v-icon icon="mdi-pause-circle-outline" size="18" color="warning" />
          <span class="flex-grow-1 text-truncate">{{ t("$vuetify.accountStatus.paused") }}</span>
          <v-btn size="x-small" variant="tonal" color="warning" @click="resume">{{ t("$vuetify.status.resume") }}</v-btn>
        </div>
      </v-expand-transition>
    </template>

    <v-list nav :lines="false" variant="text" color="tertiary">
      <v-list-item
        :to="{ name: 'index' }"
        exact
        :title="t('$vuetify.navigation.dashboard')"
        prepend-icon="mdi-view-dashboard-outline"
        rounded="xl"
        density="compact"
      />
      <v-list-item
        :to="{ name: 'titles' }"
        :title="t('$vuetify.navigation.titles')"
        prepend-icon="mdi-gamepad"
        rounded="xl"
        density="compact"
      />
      <v-list-item
        v-if="false"
        :to="{ name: 'console' }"
        :title="t('$vuetify.navigation.gamingConsoles')"
        prepend-icon="mdi-controller"
        rounded="xl"
        density="compact"
      />
      <v-list-item
        :to="{ name: 'monitoring' }"
        :title="t('$vuetify.navigation.monitoring')"
        prepend-icon="mdi-router-network"
        rounded="xl"
        density="compact"
        @contextmenu="openRoutingMenu"
      >
        <!-- The internet's ping now: its clicks open its popup and nothing
             else. The chip's menu stops a click from bubbling, but the click
             still followed the item's link (prevented here, before the chip,
             in the capture phase): on the Internet Routing page that fired a
             same-page navigation, and the menu closes on navigation. -->
        <template #append>
          <span
            class="nav-ping"
            @pointerdown.stop
            @mousedown.stop
            @pointerup.stop
            @mouseup.stop
            @click.capture.prevent
            @keydown.enter.stop
            @keydown.space.stop
          >
            <LatencyChip :latency="store.latency" />
          </span>
        </template>
      </v-list-item>
      <v-menu
        v-model="routingMenu"
        :target="routingMenuAt"
        location="bottom start"
        min-width="200">
        <v-list density="compact">
          <v-list-item
            prepend-icon="mdi-fire"
            :title="store.optimizing ? t('$vuetify.routeAnalysis.title') : optimizeLabel"
            :disabled="store.optimizing || cooldownLeft > 0"
            @click="optimizeFromMenu"
          />
          <v-list-item
            prepend-icon="mdi-speedometer"
            :title="t('$vuetify.navigation.bandwidthControl')"
            :to="{ name: 'bandwidth-control' }"
            @click="routingMenu = false"
          />
        </v-list>
      </v-menu>
      <v-list-item
        v-if="bandwidthInSidebar"
        :to="{ name: 'bandwidth-control' }"
        :title="t('$vuetify.navigation.bandwidthControl')"
        prepend-icon="mdi-speedometer"
        rounded="xl"
        density="compact"
        @mouseenter="setBandwidthHovered(true)"
        @mouseleave="setBandwidthHovered(false)"
        @contextmenu="toggleSpeedPinned"
      >
        <!-- Hovered or pinned (right-click): every internet's download
             now (the page's "All internets"); else how many caps apply. -->
        <template v-if="bandwidthHovered || activeLimitCount > 0" #append>
          <span v-if="bandwidthHovered" class="nav-count nav-speed">
            <v-icon icon="mdi-arrow-down" size="12" />{{ formatSpeed(totalDownloadSpeed) }}
          </span>
          <span v-else class="nav-count">{{ localDigits(activeLimitCount) }}</span>
        </template>
      </v-list-item>
      <v-list-item
        :to="{ name: 'connections' }"
        :title="t('$vuetify.navigation.connections')"
        prepend-icon="mdi-network-outline"
        rounded="xl"
        density="compact"
      >
        <template v-if="connectionCount > 0" #append>
          <!-- The busiest titles' icons, overlapping; the rest as "+n". -->
          <v-avatar-group v-if="connectionTitles.top.length" class="nav-titles" :size="22" :gap="-6">
            <v-avatar v-for="x in connectionTitles.top" :key="x.title?.id" class="nav-titles__icon">
              <TitleIcon :image="x.title?.icon_url" :size="22" rounded="circle" />
            </v-avatar>
            <v-menu
              v-if="connectionTitles.left > 0"
              open-on-hover
              location="end"
              :offset="8"
              :open-delay="100"
            >
              <template #activator="{ props: menuProps }">
                <v-avatar
                  v-bind="menuProps"
                  class="nav-titles__more"
                >
                  +{{ localDigits(connectionTitles.left) }}
                </v-avatar>
              </template>
              <div class="nav-titles-popup">
                <TitleIcon
                  v-for="x in connectionTitles.hidden"
                  :key="x.title?.id"
                  v-tooltip="store.titleName(x.title?.name ?? {})"
                  :image="x.title?.icon_url"
                  :size="24"
                  rounded="circle"
                />
                <span
                  v-if="connectionTitles.hiddenLeft > 0"
                  class="nav-titles-popup__more"
                >
                  +{{ localDigits(connectionTitles.hiddenLeft) }}
                </span>
              </div>
            </v-menu>
          </v-avatar-group>
          <span v-else class="nav-count">{{ localDigits(connectionCount) }}</span>
        </template>
      </v-list-item>
    </v-list>

    <QuickAccess />

    <!-- While the Help Center is in use, or support has written something
         unread, a shortcut to it sits at the bottom of the drawer (where no
         page's floating button can cover it): it opens the popup, hides it,
         or brings it back on its chat. Closing the popup with its X removes
         it once nothing is unread; the logo menu always opens it. -->
    <template v-if="tickets.popupVisible || tickets.navBadgeCount > 0" #append>
      <v-list nav :lines="false" variant="text" color="tertiary" class="pt-0">
        <v-divider class="mb-1" />
        <v-list-item
          class="nav-help"
          :title="helpTitle"
          prepend-icon="mdi-chat"
          rounded="xl"
          density="compact"
          :active="tickets.popupOpen"
          @click="toggleHelpCenter"
        >
          <template v-if="tickets.navBadgeCount > 0" #append>
            <v-badge :content="tickets.navBadgeCount" color="info" inline />
          </template>
        </v-list-item>
      </v-list>
    </template>

    <DialogBugFeedback v-model="bugFeedbackOpen" />
    <DialogLogout v-model="logoutDialog" />

    <v-dialog v-model="exitDialog" max-width="400" @after-enter="exitCancelBtn?.$el?.focus()">
      <v-card rounded="xl">
        <v-card-item>
          <template #prepend>
            <v-avatar color="error" variant="tonal" icon="mdi-power" />
          </template>
          <v-card-title class="text-wrap">{{ t("$vuetify.navigation.exitConfirm.title") }}</v-card-title>
        </v-card-item>
        <v-card-text class="text-body-medium text-medium-emphasis">
          {{ t("$vuetify.navigation.exitConfirm.text") }}
        </v-card-text>
        <v-card-actions>
          <v-btn
            variant="text"
            prepend-icon="mdi-restart"
            :disabled="quiting"
            @click="confirmExit(true)"
          >
            {{ t("$vuetify.navigation.exitConfirm.restart") }}
          </v-btn>
          <v-spacer />
          <v-btn ref="exitCancelBtn" variant="tonal" :disabled="quiting" @click="exitDialog = false">
            {{ t("$vuetify.navigation.exitConfirm.cancel") }}
          </v-btn>
          <v-btn color="error" variant="text" :loading="quiting" @click="confirmExit(false)">
            {{ t("$vuetify.navigation.exit") }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-navigation-drawer>
</template>

<style scoped>
/* The LagZap name is the way to Overview. */
/* A count as plain text after the item, not a filled badge; centred in
   the same 36px column as the apps' dots, chips and locks below. */


/* The pin shows only while its menu item is hovered or focused. */
.nav-pin {
  width: 32px;
  height: 32px;
  margin-inline-end: -6px;
  font-size: 0.9rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
  opacity: 0;
  transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1);
}

.nav-pinnable:hover .nav-pin,
.nav-pinnable:focus-within .nav-pin,
.nav-pin:focus-visible {
  opacity: 1;
}

.nav-speed {
  align-items: center;
  gap: 2px;
  white-space: nowrap;
}

.nav-count {
  display: inline-flex;
  justify-content: center;
  min-width: 36px;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

/* LagZap paused: a strip under the logo (amber tint, plain text). */
.nav-paused {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 12px 8px;
  padding: 6px 8px 6px 10px;
  border-radius: 10px;
  background: rgba(var(--v-theme-warning), 0.14);
  font-size: 0.8125rem;
}

/* The ping chip (26px) sits in the item's 32px row without growing it. */
.nav-ping {
  display: inline-flex;
  align-items: center;
  margin-block: -6px;
}

/* The main switch beside the logo: small, no row height of its own. */
.nav-main-switch {
  flex: none;
  /* Its knob reaches past the control: room so the sidebar's edge never
     cuts it (right to left, it sits by that edge). */
  padding-inline: 6px;
}

.nav-main-switch :deep(.v-selection-control) {
  min-height: 0;
}

.nav-home {
  color: inherit;
  text-decoration: none;
  display: inline-flex;
}

/* Connections: the busiest titles' icons in a v-avatar-group, 22px circles
   overlapping by 6px. Where the next one overlaps an icon, a 2px gap is cut
   out of it (a mask, so it shows whatever is behind, hovered or not). The
   "+n" bubble is the same height. */

/* The next item's left edge is a circle centred 5px past this one's right
   edge (22px - 6px overlap + 11px radius); cut it out 2px wider. */
.nav-titles__icon:not(:last-child) {
  -webkit-mask-image: radial-gradient(circle at calc(100% + 5px) 50%, transparent 12.5px, #000 13px);
  mask-image: radial-gradient(circle at calc(100% + 5px) 50%, transparent 12.5px, #000 13px);
}

/* Right to left, the next item sits on the left: cut that side. */
/* An unscoped ancestor, not :global(): Vue turns ":global(.x) .y" into a
   bare ".x" rule (it masked every right-to-left element). */
.v-locale--is-rtl .nav-titles__icon:not(:last-child) {
  -webkit-mask-image: radial-gradient(circle at -5px 50%, transparent 12.5px, #000 13px);
  mask-image: radial-gradient(circle at -5px 50%, transparent 12.5px, #000 13px);
}

/* No fill behind the icons: the avatar's own colour would show through. */
.nav-titles .nav-titles__icon {
  background: transparent;
}

/* A pill, not a circle, so "+n" with more digits still fits. The group's
   size sets an inline width, hence !important. */
.nav-titles .nav-titles__more {
  width: auto !important;
  min-width: 22px;
  border-radius: 999px;
  padding: 0 5px;
  font-size: 0.625rem;
  font-weight: 600;
  line-height: 1;
  background: rgb(var(--v-theme-surface-container-high));
  color: rgb(var(--v-theme-on-surface));
}

/* The hidden titles' icons, five to a row, then what is left as "+n". */
.nav-titles-popup {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  max-width: calc(5 * 24px + 4 * 6px + 2 * 8px);
  padding: 8px;
  border-radius: 12px;
  background: rgb(var(--v-theme-surface-container-high));
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
}

.nav-titles-popup__more {
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  font-size: 0.6875rem;
  font-weight: 600;
  background: rgb(var(--v-theme-surface-container-highest));
  color: rgb(var(--v-theme-on-surface));
}
</style>
