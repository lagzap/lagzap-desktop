import { getDeviceLimit, type DeviceLimit } from "~/utils/httpError";

/** Sign in; when the account is at its device limit, ask which device to sign out and retry. */
export function useDeviceLogin() {
  const { login } = useSanctumAuth();
  const limit = ref<DeviceLimit | null>(null);
  let credentials: Parameters<typeof login>[0] | null = null;

  async function submit(next: Parameters<typeof login>[0], replace?: string[]) {
    credentials = next;
    try {
      await login(replace?.length ? { ...next, replace_device_ids: replace } : next);
      limit.value = null;
    } catch (e) {
      const found = getDeviceLimit(e);
      if (!found || replace?.length) {
        limit.value = null;
        throw e;
      }
      limit.value = found;
    }
  }

  const replace = (ids: string[]) => (credentials ? submit(credentials, ids) : Promise.resolve());

  return { limit, submit, replace };
}
