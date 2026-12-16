/** Opens every page's code in the background, one at a time, once the app
 * has settled: a menu click then goes straight into the page instead of
 * first waiting for its code to load. */
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook("app:mounted", () => {
    const router = useRouter();
    // The pop-out windows (admin tools, latency overlay) open only their own pages.
    const path = router.currentRoute.value.path;
    if (path.startsWith("/admin") || path.startsWith("/latency-overlay")) return;
    const loaders = router
      .getRoutes()
      .map((route) => route.components?.default)
      .filter((component): component is () => Promise<unknown> => typeof component === "function");
    const next = () => {
      const load = loaders.shift();
      if (!load) return;
      load().catch(() => {}).finally(() => setTimeout(next, 250));
    };
    setTimeout(next, 3000);
  });
});
