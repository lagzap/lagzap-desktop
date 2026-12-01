import { getToken } from "~/utils/indexedDB";
import { clearAuthSession } from "~/composables/useAuthSession";
import { isAuthError } from "~/utils/httpError";

const tokenStorageKey = "lz.access_token";

function skipAuthRestore(path: string): boolean {
  return (
    path.startsWith("/start-service") ||
    path.startsWith("/auth") ||
    path.startsWith("/admin") ||
    path.startsWith("/latency-overlay")
  );
}

export default defineNuxtRouteMiddleware(async (to) => {
  // Secondary windows (admin / latency) must never touch the shared token.
  // Auth restore runs before ReloadService on /start-service; defer until startup.
  if (skipAuthRestore(to.path)) {
    return;
  }

  const { isAuthenticated, init } = useSanctumAuth();

  if (isAuthenticated.value) {
    return;
  }

  const token = await getToken(tokenStorageKey);
  if (!token) {
    return;
  }

  try {
    await init();
  } catch (e) {
    // Signed out only when the servers refuse the sign-in; offline, the
    // token and the saved data stay.
    if (isAuthError(e)) await clearAuthSession();
  }
});
