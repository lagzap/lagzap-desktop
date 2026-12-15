import { computed, ref, watch } from "vue";
import { useLocale } from "vuetify";
import {
  CheckForUpdates,
  ClearDNSCache,
  InstallDriver,
  IsDriverInstalled,
  IsLocalProxyRunning,
  LoadOfflineData,
  OfflineDataMaxAgeMs,
  OfflineDataSavedAt,
  ReloadService,
  SaveOfflineIdentity,
  SetAccessToken,
  SetLogLevel,
  SetVirtualAdapter,
  StartProxy,
  UninstallDriver,
} from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { getHttpStatus, isAuthError, isForceUpdateError, getNetworkFailureKind } from "~/utils/httpError";
import { getToken } from "~/utils/indexedDB";
import { handleAuthFailure } from "~/composables/useAuthSession";
import { getErrorMessage } from "~/composables/alert";
import { useUpdater } from "~/composables/useUpdater";

// App startup: driver check, ReloadService, sign-in, sync, route analysis
// and capture. A start with saved data under a day old (sealed by the core
// after each good sync: coordinator/offline_cache.go) shows the start
// screen with one loading line while the service loads that data, then
// opens the app; the sign-in and sync with the servers run behind it
// (StartupNotice), retried on their own until they get through. Without
// saved data, or with data over a day old, the start screen runs as
// before. Only the servers refusing the sign-in (401/403) signs the user
// out; a network failure never does. State is module level so it outlives
// the start screen.

const errorName = ref<string | null>(null);
const errorStatusCode = ref<number | null>(null);
const errorStatusText = ref<string | null>(null);
const driverDialog = ref(false);
const installDisclaimerDialog = ref(false);
const installingDriver = ref(false);
const installingDriverErrorDialog = ref(false);
const retryingInstallDriver = ref(false);
const redirecting = ref(false);
const cachedLoading = ref(false);
let syncRetry: ReturnType<typeof setTimeout> | null = null;
let syncRetryDelay = 0;
/** This run already started once (a later visit to the start screen, e.g.
 * after a plan starts, runs the full startup in view). */
let launched = false;

type Ctx = {
  router: ReturnType<typeof useRouter>;
  store: ReturnType<typeof useStore>;
  locale: ReturnType<typeof useLocale>;
  settings: ReturnType<typeof useSettings>["settings"];
  sanctum: ReturnType<typeof useSanctumAuth<DataResponse>>;
};
let ctx: Ctx | null = null;
let identityWatched = false;

export function useStartup() {
  // Captured once from a component's setup; reused from the background.
  if (!ctx) {
    ctx = {
      router: useRouter(),
      store: useStore(),
      locale: useLocale(),
      settings: useSettings().settings,
      sanctum: useSanctumAuth<DataResponse>(),
    };
  }
  const { router, store, locale, settings, sanctum } = ctx;
  const { t } = locale;
  const { startupUpdate } = useUpdater();
  const { init, refreshIdentity, isAuthenticated, user } = sanctum;
  if (!identityWatched) {
    identityWatched = true;
    // The account copy the next offline start shows lives in the sealed
    // cache, not in the app's own storage.
    watch(user, (value) => {
      if (value?.user?.id) void SaveOfflineIdentity(JSON.stringify(value)).catch(() => undefined);
    });
  }

  /** Server rejected this build — open the updater window (startup check lives in Go). */
  async function openUpdaterForForceUpdate() {
    store.statusMessage = t("$vuetify.startService.updateRequired");
    try {
      await CheckForUpdates();
    } catch {
      // Dev builds / missing updater config no-op.
    }
  }

  function describeError(e: unknown) {
    errorName.value = (e as Error).name || "Error";
    const status = getHttpStatus(e);
    const networkKind = getNetworkFailureKind(e);
    errorStatusCode.value = status;
    // A timeout, or the local proxy's 504 (no server answered in time):
    // the servers are reached but slow.
    if (networkKind === "timeout" || status === 504) {
      errorStatusText.value = t("$vuetify.startService.serverUnreachableTimeout");
    } else if (networkKind === "proxy") {
      errorStatusText.value = t("$vuetify.startService.localProxyNotReady");
    } else if (networkKind) {
      errorStatusText.value = t("$vuetify.startService.serverUnreachable");
    } else {
      errorStatusText.value = getErrorMessage(e, locale);
    }
    store.statusMessage = errorStatusText.value;
  }

  async function waitForLocalProxy(timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await IsLocalProxyRunning()) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("local auth proxy not ready");
  }

  /** The first start of this run: straight into the app from fresh saved
   * data of the same sign-in, else the start screen as before. */
  async function launch() {
    if (startupUpdate.value) return;
    if (launched) {
      await start();
      return;
    }
    launched = true;
    try {
      const [token, driver] = await Promise.all([getToken("lz.access_token"), IsDriverInstalled()]);
      if (token && driver && settings.value.fastStart !== false) {
        const [savedAt, maxAge] = await Promise.all([OfflineDataSavedAt(token), OfflineDataMaxAgeMs()]);
        if (savedAt > 0) {
          // Over a day old: the start screen, which loads it fresh.
          if (Date.now() - savedAt <= maxAge && (await fastStart(token))) return;
        }
      }
    } catch (e) {
      // A service without the offline start yet: the start screen.
      console.warn("offline start not used:", e);
    }
    await start();
  }

  /** Loads the saved data behind one loading line, then opens the app and
   * routes from it; false (still on the start screen) when that fails, for
   * the normal start to run. */
  async function fastStart(token: string): Promise<boolean> {
    store.backgroundStart = true;
    store.backgroundError = "";
    cachedLoading.value = true;
    try {
      store.loading = true;
      store.statusMessage = t("$vuetify.startService.backgroundStarting");
      await ReloadService();
      await waitForLocalProxy();
      await SetAccessToken(token);
      // const identity = await LoadOfflineData();
      // if (identity) user.value = JSON.parse(identity) as DataResponse;
      if (!user.value?.user?.id) throw new Error("no saved account");
      store.abilities = user.value.abilities || [];
      if (user.value.log_level) await SetLogLevel(user.value.log_level);
      await store.hydrateRuntimeData();
      await store.updateInterfaces();
      if (store.startupCanceled) {
        await store.stopEverything();
        return true;
      }
      if (settings.value.activeOnStart !== false) {
        try {
          await SetVirtualAdapter(settings.value.virtualAdapter === true);
        } catch (err) {
          console.warn("Could not set virtual adapter mode:", err);
        }
        await StartProxy();
      }
      await store.check();
      await ClearDNSCache();
      store.appReady = true;
      store.loading = false;
      await router.replace({ name: "index" });
    } catch (e) {
      console.warn("offline start failed, using the start screen:", e);
      store.backgroundStart = false;
      store.appReady = false;
      store.loading = false;
      return false;
    } finally {
      cachedLoading.value = false;
    }
    void backgroundSync();
    return true;
  }

  function cancelSyncRetry() {
    if (syncRetry) clearTimeout(syncRetry);
    syncRetry = null;
  }

  /** Tries the sync again on its own: soon at first, then less often. */
  function scheduleSyncRetry() {
    cancelSyncRetry();
    syncRetryDelay = Math.min(syncRetryDelay ? syncRetryDelay * 2 : 5000, 60000);
    syncRetry = setTimeout(() => {
      syncRetry = null;
      void backgroundSync(true);
    }, syncRetryDelay);
  }

  /** Sign-in and sync with the servers behind an app already routing from
   * saved data. A failure keeps the app on the saved data and says why. */
  async function backgroundSync(automatic = false) {
    cancelSyncRetry();
    if (!automatic) syncRetryDelay = 0;
    store.backgroundStart = true;
    if (!automatic) store.backgroundError = "";
    try {
      await refreshIdentity();
      await store.connect();
      store.backgroundStart = false;
      store.backgroundError = "";
      syncRetryDelay = 0;
    } catch (e) {
      if (isForceUpdateError(e)) {
        store.backgroundStart = false;
        await openUpdaterForForceUpdate();
        return;
      }
      if (isAuthError(e)) {
        store.backgroundStart = false;
        await handleAuthFailure();
        return;
      }
      console.error("background sync failed:", e);
      describeError(e);
      store.backgroundError = errorStatusText.value || String(e);
      store.error = false;
      scheduleSyncRetry();
    }
  }

  async function start() {
    if (startupUpdate.value) return;
    const isDriverInstalled = await IsDriverInstalled();
    if (!isDriverInstalled) {
      store.backgroundStart = false;
      if (!router.currentRoute.value.path.startsWith("/start-service")) {
        await router.replace({ name: "start-service" });
      }
      driverDialog.value = true;
      return;
    }

    store.resetStartupCancel();
    redirecting.value = false;

    try {
      store.error = false;
      store.loading = true;
      store.statusMessage = t("$vuetify.startService.connecting");
      await ReloadService();
      if (store.startupCanceled) {
        // Canceled while the service was loading: it came up after the cancel.
        await store.stopEverything();
        return;
      }
      await waitForLocalProxy();
      store.statusMessage = t("$vuetify.startService.loggingIntoOnlineService");

      const token = await getToken("lz.access_token");
      if (!token) {
        redirecting.value = true;
        await handleAuthFailure();
        return;
      }

      if (!isAuthenticated.value) {
        await refreshIdentity();
      }
      if (store.startupCanceled) {
        await store.stopEverything();
        return;
      }
    } catch (e) {
      if (store.startupCanceled) {
        await store.stopEverything();
        return;
      }
      if (isForceUpdateError(e)) {
        store.loading = false;
        await openUpdaterForForceUpdate();
        return;
      }
      if (isAuthError(e)) {
        redirecting.value = true;
        store.error = false;
        await handleAuthFailure();
        return;
      }
      console.error(e);
      describeError(e);
      try {
        await store.resetToPreStartup();
      } catch {
        // ignore cleanup errors
      }
      store.statusMessage = errorStatusText.value ?? store.statusMessage;
      store.error = true;
      return;
    } finally {
      if (store.startupCanceled || redirecting.value || store.error) {
        store.loading = false;
      } else if (isAuthenticated.value) {
        await initApp();
      } else {
        // Token present but identity never landed (e.g. raced clear) — don't freeze the splash.
        store.loading = false;
        redirecting.value = true;
        await handleAuthFailure();
      }
    }
  }

  async function initApp() {
    if (store.startupCanceled) {
      await store.stopEverything();
      store.loading = false;
      return;
    }
    try {
      await init();
    } catch (e) {
      if (store.startupCanceled) {
        await store.stopEverything();
        return;
      }
      if (isForceUpdateError(e)) {
        store.loading = false;
        await openUpdaterForForceUpdate();
        return;
      }
      if (isAuthError(e)) {
        redirecting.value = true;
        store.error = false;
        await handleAuthFailure();
        return;
      }
      describeError(e);
      store.error = true;
      return;
    } finally {
      if (store.startupCanceled || redirecting.value) {
        store.loading = false;
      }
    }
    if (store.startupCanceled || redirecting.value) {
      if (store.startupCanceled) await store.stopEverything();
      store.loading = false;
      return;
    }

    try {
      // Always connect + sync; activeOnStart only controls NDIS proxy auto-start.
      await store.initialize(undefined, {
        startProxy: settings.value.activeOnStart !== false,
      });
    } catch (e) {
      // A failed start stays on the start screen with Retry; it never opens the app.
      if (store.startupCanceled) {
        await store.stopEverything();
        return;
      }
      console.error("startup failed:", e);
      describeError(e);
      store.loading = false;
      store.error = true;
      return;
    }
    if (store.startupCanceled) {
      await store.stopEverything();
      store.loading = false;
      return;
    }
    if (store.isReady && isAuthenticated.value) {
      if (router.currentRoute.value.path.startsWith("/start-service")) {
        await router.replace({ name: "index" });
      }
    } else {
      // Not ready and no error raised: a failed start, not an open app.
      store.loading = false;
      if (!store.isReady) {
        errorStatusText.value = errorStatusText.value || t("$vuetify.startService.serverUnreachable");
        store.error = true;
      }
    }
  }

  async function retryStartup() {
    const wasCanceled = store.startupCanceled;
    store.resetStartupCancel();
    store.error = false;
    errorName.value = null;
    errorStatusCode.value = null;
    errorStatusText.value = null;
    if (wasCanceled || !isAuthenticated.value) {
      await start();
    } else {
      await initApp();
    }
  }

  async function installDriver() {
    installDisclaimerDialog.value = false;
    installingDriver.value = true;
    try {
      await InstallDriver();
      driverDialog.value = false;
      installDisclaimerDialog.value = false;
      installingDriver.value = false;
      await start();
    } catch (e) {
      console.error(e);
      installingDriver.value = false;
      installingDriverErrorDialog.value = true;
    }
  }

  async function retryInstallDriver() {
    installingDriverErrorDialog.value = false;
    retryingInstallDriver.value = true;
    try {
      await UninstallDriver();
      retryingInstallDriver.value = false;
      installingDriverErrorDialog.value = false;
      void installDriver();
    } catch (e) {
      console.error(e);
      retryingInstallDriver.value = false;
    }
  }

  return {
    errorName,
    errorStatusCode,
    errorStatusText,
    driverDialog,
    installDisclaimerDialog,
    installingDriver,
    installingDriverErrorDialog,
    retryingInstallDriver,
    redirecting,
    cachedLoading,
    hasError: computed(() => store.error && !!errorStatusText.value),
    launch,
    backgroundSync,
    start,
    initApp,
    retryStartup,
    installDriver,
    retryInstallDriver,
  };
}
