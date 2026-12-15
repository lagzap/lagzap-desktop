import { Browser } from "@wailsio/runtime";
import { useStore } from "@/stores";

/** The account website (account.lagzap.ir when the connection is in Iran,
 * account.lagzap.one otherwise), opened already signed in: the coordinator
 * gives a one-time code, which goes in the URL fragment (never sent to a
 * server). `path` is the page to land on (/plans, /checkout, ...). When no
 * code can be had, the site opens at its own sign-in. */
export function useAccountSite() {
  const store = useStore();
  const client = useSanctumClient();
  const host = computed(() => `account.lagzap.${store.clientInfo?.Country?.toUpperCase() === "IR" ? "ir" : "one"}`);

  async function openAccount(path = "/") {
    const url = `https://${host.value}${path.startsWith("/") && path !== "/" ? `?redirect=${encodeURIComponent(path)}` : ""}`;
    try {
      const { code } = await client<{ code: string }>("/web/handoff", { method: "POST" });
      if (code) {
        const [base, query = ""] = url.split("?");
        void Browser.OpenURL(`${base}/handoff${query ? `?${query}` : ""}#${code}`);
        return;
      }
    } catch {
      // no code: the site's own sign-in
    }
    void Browser.OpenURL(url);
  }

  return { host, openAccount };
}
