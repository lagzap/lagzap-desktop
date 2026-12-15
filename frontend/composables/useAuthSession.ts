import { ClearOfflineData } from "~/bindings/github.com/lagzap/lagzap-desktop/service";

export async function clearAuthSession(): Promise<void> {
  // Signed out: the next start must not open from this account's data.
  try {
    await ClearOfflineData();
  } catch {
    // service not built with it yet
  }
  const nuxtApp = useNuxtApp();
  const user = useSanctumUser();
  const appConfig = useSanctumAppConfig();

  user.value = null;

  if (appConfig.tokenStorage) {
    await appConfig.tokenStorage.set(nuxtApp, undefined);
  }
}

export async function redirectToAuth(): Promise<void> {
  const nuxtApp = useNuxtApp();
  const options = useSanctumConfig();
  const redirectUrl = typeof options.redirect.onAuthOnly === "string"
    ? options.redirect.onAuthOnly
    : "/auth";

  await nuxtApp.callHook("sanctum:redirect", redirectUrl);
  await nuxtApp.runWithContext(async () => {
    await navigateTo(redirectUrl, { replace: true });
  });
}

/** Signs out on the user's request: tells the servers when they answer within
 * 3 seconds, and signs out here either way (also offline). */
export async function signOut(): Promise<void> {
  const { logout } = useSanctumAuth();
  try {
    await Promise.race([logout(), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000))]);
  } catch {
    // offline or no answer: the sign-out here still happens
  }
  await handleAuthFailure();
}

export interface KickNotice {
  reason: string;
  by?: string;
}

export const useKickNotice = () => useState<KickNotice | null>("kick-notice", () => null);

export async function handleAuthFailure(kick?: { reason?: string; by?: string }): Promise<void> {
  if (kick?.reason) {
    useKickNotice().value = { reason: kick.reason, by: kick.by };
  }
  const store = useStore();
  await store.resetToPreStartup();
  await clearAuthSession();
  await redirectToAuth();
}
