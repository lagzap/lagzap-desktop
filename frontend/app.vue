<script setup lang="ts">
import { useDisplay, useTheme, useLocale } from "vuetify";
import { useMessagesStore } from "~/stores/messages";
import PlanUpgradeCelebration from "~/components/effects/PlanUpgradeCelebration.vue";
import InterfaceReconnectOverlay from "~/components/network/InterfaceReconnectOverlay.vue";
import DefaultFallbackNotice from "~/components/network/DefaultFallbackNotice.vue";
import DnsRelayFailingDialog from "~/components/network/DnsRelayFailingDialog.vue";
import TrafficTakeoverNotice from "~/components/network/TrafficTakeoverNotice.vue";
import StartupNotice from "~/components/network/StartupNotice.vue";
import UpdateBanner from "~/components/dialog/UpdateBanner.vue";
import AppClosing from "~/components/dialog/AppClosing.vue";
import { listenAppClosing } from "~/composables/useAppClosing";
import RouteProtectedNotice from "~/components/network/RouteProtectedNotice.vue";
import SessionIntervalRecorder from "~/components/network/SessionIntervalRecorder.vue";
import DialogUpdateCheck from "~/components/dialog/UpdateCheck.vue";
import {
  syncThemeFromSetting,
  type AppThemeSetting,
} from "~/composables/useSettings";

const store = useStore();
const messages = useMessagesStore();

const theme = useTheme();
const locale = useLocale();
const { mobile } = useDisplay();
// Numbers and units follow the UI language (Persian digits in fa).
watchEffect(() => {
  formatLocale.value = locale.current.value;
});
const { settings, isLoaded } = useSettings(locale, theme);
// The "Latin numbers and units" setting (on unless turned off).
watchEffect(() => {
  latinNumbers.value = settings.value.latinNumbers !== false;
});
// The page's own direction and language, so right-to-left text and
// number runs (.lz-num) lay out right even outside Vuetify's components.
watchEffect(() => {
  const root = document.documentElement;
  root.dir = locale.isRtl.value ? "rtl" : "ltr";
  root.lang = locale.current.value;
  root.classList.toggle("lz-latin-num", latinNumbers.value);
});

const isMaximized = ref<boolean>(false);
const loaded = ref(false);
const route = useRoute();
// For back and forward (onMounted below): read here, before any await.
const router = useRouter();
/** Pop-out latency / admin windows use their own chrome; hide main title-bar buttons. */
const isOverlayWindow = computed(
  () =>
    route.meta.layout === "overlay" ||
    route.meta.layout === "admin" ||
    route.path.startsWith("/latency-overlay") ||
    route.path.startsWith("/admin")
);
/** Admin Tools is always English, left to right, whatever the app language
 * (settings set locale.current in every window; this puts it back). */
const isAdminWindow = computed(() => route.meta.layout === "admin" || route.path.startsWith("/admin"));
watch(
  [isAdminWindow, () => locale.current.value],
  ([admin, current]) => {
    if (admin && current !== "en") locale.current.value = "en";
  },
  { immediate: true },
);

// An update found while the app starts takes the start over: it is canceled
// and the splash shows the download (start-service page).
const { startupUpdate } = useUpdater();
watch(
  startupUpdate,
  async (on) => {
    if (!on || isOverlayWindow.value) return;
    await store.cancelStartup();
    if (!route.path.startsWith("/start-service")) await router.replace({ name: "start-service" });
  },
  { immediate: true },
);

onMounted(async () => {
  if (!isOverlayWindow.value) listenAppClosing();
  // Before any await: it reads Nuxt composables from this component.
  void store.resumeSession();
  const { Events, Window } = await import("@wailsio/runtime");

  window.addEventListener(
    "auxclick",
    (e) => {
      if (e.button === 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  // Back and forward, without on-screen buttons: the mouse's side buttons,
  // Alt+Left / Alt+Right and the keyboard's Browser Back / Forward keys. Done
  // here so it works whatever the webview does (and only once: its own
  // handling is cancelled). Once per page: a hot reload remounts this.
  const nav = window as unknown as { __lzBackNav?: boolean };
  if (!nav.__lzBackNav) {
  nav.__lzBackNav = true;
  window.addEventListener(
    "mouseup",
    (e) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.button === 3) router.back();
      else router.forward();
    },
    true
  );
  window.addEventListener("keydown", (e) => {
    const back = e.key === "BrowserBack" || (e.altKey && e.key === "ArrowLeft");
    const forward = e.key === "BrowserForward" || (e.altKey && e.key === "ArrowRight");
    if (!back && !forward) return;
    e.preventDefault();
    if (back) router.back();
    else router.forward();
  });
  }

  if (isLoaded.value) {
    await syncThemeFromSetting(settings.value.theme ?? "system", theme);
  }
  setTimeout(() => {
    loaded.value = true;
  }, 300);
  isMaximized.value = await Window.IsMaximised();

  Events.On("app-theme-changed", ({ data }) => {
    syncThemeFromSetting(data as AppThemeSetting, theme);
  });

  Events.On("theme", ({ data }) => {
    if (!settings.value.theme || settings.value.theme === "system") {
      theme.change(data);
    }
  });

  Events.On("WindowMaximised", async () => {
    isMaximized.value = await Window.IsMaximised();
  });
});

watch(isLoaded, async (value) => {
  if (!value) {
    return;
  }
  await syncThemeFromSetting(settings.value.theme ?? "system", theme);
});

async function minimize() {
  const { Window } = await import("@wailsio/runtime");
  await Window.Minimise();
}
async function toggleMaximise() {
  const { Window } = await import("@wailsio/runtime");
  await Window.ToggleMaximise();
  isMaximized.value = await Window.IsMaximised();
}
async function close() {
  const { Window } = await import("@wailsio/runtime");
  await Window.Hide();
}
</script>

<template>
  <NuxtLayout :class="{ 'layout-enter-active': !loaded }">
    <NuxtPage />
  </NuxtLayout>
  <div
    v-if="!isOverlayWindow"
    class="d-flex align-self-start position-fixed top-0"
    :class="{
      'left-0': $vuetify.locale.isRtl,
      'right-0': !$vuetify.locale.isRtl,
    }"
    style="z-index: 99999 !important"
  >
    <v-btn
      icon
      rounded="0"
      variant="plain"
      color="accent"
      :density="mobile ? 'comfortable' : 'default'"
      :height="48"
      style="--wails-draggable: none"
      @click="minimize"
    >
      <v-icon size="sm" icon="mdi-window-minimize" />
    </v-btn>
    <v-btn
      icon
      rounded="0"
      variant="plain"
      color="accent"
      :density="mobile ? 'comfortable' : 'default'"
      :height="48"
      style="--wails-draggable: none"
      @click="toggleMaximise"
    >
      <v-icon
        size="sm"
        :icon="
          isMaximized.valueOf() ? 'mdi-window-restore' : 'mdi-window-maximize'
        "
      />
    </v-btn>
    <v-btn
      icon
      rounded="0"
      variant="plain"
      color="accent"
      :density="mobile ? 'comfortable' : 'default'"
      :height="48"
      style="--wails-draggable: none; margin-inline-end: 0"
      @click="close"
    >
      <v-icon size="sm" icon="mdi-close" />
    </v-btn>
  </div>

  <v-snackbar-queue
    v-if="!isOverlayWindow"
    v-model="messages.queue"
    :timeout="1000"
    :z-index="20200"
  />

  <InterfaceReconnectOverlay v-if="!isOverlayWindow" />

  <DefaultFallbackNotice v-if="!isOverlayWindow" />

  <DnsRelayFailingDialog v-if="!isOverlayWindow" />
  <TrafficTakeoverNotice v-if="!isOverlayWindow" />
  <StartupNotice v-if="!isOverlayWindow" />
  <UpdateBanner v-if="!isOverlayWindow" />

  <DialogSessionRating v-if="!isOverlayWindow" />


  <RouteProtectedNotice v-if="!isOverlayWindow" />

  <SessionIntervalRecorder v-if="!isOverlayWindow" />

  <DialogUpdateCheck v-if="!isOverlayWindow" />

  <TitleContextMenu v-if="!isOverlayWindow" />


  <PlanUpgradeCelebration v-if="!isOverlayWindow" />
  <AppClosing v-if="!isOverlayWindow" />
</template>

<style lang="scss">
.overlay-layout.v-application {
  background: transparent !important;
}
</style>
