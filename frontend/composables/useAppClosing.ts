import { ref } from "vue";
import { Events } from "@wailsio/runtime";

/** LagZap is quitting (Exit, Restart, the tray's Quit, or an update being
 * applied): the window shows a closing dialog and takes no other input until
 * it is gone. */
const closing = ref(false);
let listening = false;

export function listenAppClosing() {
  if (listening) return;
  listening = true;
  Events.On("app-closing", () => {
    closing.value = true;
  });
}

export function useAppClosing() {
  return {
    closing,
    markClosing: () => {
      closing.value = true;
    },
    /** The quit failed: the app goes on. */
    clearClosing: () => {
      closing.value = false;
    },
  };
}
