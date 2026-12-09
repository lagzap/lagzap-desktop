// A note's cog or a tip's Set up opens the profile's Settings popup on its
// internets and makes them stand out for a moment. Whoever shows that
// profile's Settings takes the request; the first one to take it opens.
type Request = { profileId: string; taken: boolean };
const request = shallowRef<Request | null>(null);

/** Opens profileId's Settings on its internets, flashing them. */
export function openInternetsMenu(profileId: string) {
  request.value = { profileId, taken: false };
}

/** Calls open when one of ids() asks, unless another took it first. */
export function onInternetsRequest(ids: () => string[], open: (profileId: string) => void) {
  watch(request, (r) => {
    if (!r || r.taken || !ids().includes(r.profileId)) return;
    r.taken = true;
    open(r.profileId);
  });
}

/** The internets standing out for a moment, scrolled into view. */
export function useInternetsFlash(ms = 2400) {
  const on = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flash() {
    on.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => (on.value = false), ms);
    setTimeout(() => document.querySelector(".internets-highlight")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 250);
  }
  onBeforeUnmount(() => clearTimeout(timer));
  return { on, flash };
}
