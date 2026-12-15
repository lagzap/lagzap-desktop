// Load Wails v3 runtime first so binding calls use POST /wails/runtime and
// wails:runtime:ready is sent before any page code runs.
import "@wailsio/runtime";

/** Dev only: the build-error overlays (Vite's and the checker plugin's) keep
 * their text in a shadow root that turns text selection off, so a page style
 * cannot reach it. A style put inside each one as it appears lets the error be
 * copied. */
const ERROR_OVERLAYS = ["vite-error-overlay", "vite-plugin-checker-error-overlay"];

function allowSelecting(el: Element) {
  const root = (el as HTMLElement).shadowRoot;
  if (!root || root.querySelector("style[data-selectable]")) return;
  const style = document.createElement("style");
  style.dataset.selectable = "";
  style.textContent = "*{user-select:text !important;-webkit-user-select:text !important}";
  root.appendChild(style);
}

export default defineNuxtPlugin(() => {
  if (!import.meta.dev) return;
  const scan = () => ERROR_OVERLAYS.forEach((tag) => document.querySelectorAll(tag).forEach(allowSelecting));
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
});
