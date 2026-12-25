export const THEME_PREFERENCES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

const STORAGE_KEY = "toneshift-theme";
const CHANGE_EVENT = "toneshift-theme";

/**
 * Runs in <head> before the first paint and then owns <html data-theme>: it follows the stored
 * preference, the OS setting and changes made in other tabs.
 */
export const themeScript = `(function () {
  var root = document.documentElement;
  var dark = matchMedia("(prefers-color-scheme: dark)");
  var preference = null;
  try { preference = localStorage.getItem("${STORAGE_KEY}"); } catch (e) {}
  function apply() {
    var chosen = preference === "light" || preference === "dark" ? preference : "system";
    root.dataset.themePreference = chosen;
    root.dataset.theme = chosen === "system" ? (dark.matches ? "dark" : "light") : chosen;
  }
  apply();
  dark.addEventListener("change", apply);
  addEventListener("storage", function (event) {
    if (event.key !== "${STORAGE_KEY}" && event.key !== null) return;
    preference = event.newValue;
    apply();
  });
  addEventListener("${CHANGE_EVENT}", function (event) {
    preference = event.detail;
    apply();
  });
})();`;

export function setThemePreference(preference: ThemePreference) {
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Storage blocked: the choice still applies until the page is reloaded.
  }
  dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: preference }));
}

export function subscribeThemePreference(onChange: () => void) {
  addEventListener(CHANGE_EVENT, onChange);
  addEventListener("storage", onChange);
  return () => {
    removeEventListener(CHANGE_EVENT, onChange);
    removeEventListener("storage", onChange);
  };
}

export function getThemePreference(): ThemePreference {
  return (document.documentElement.dataset.themePreference as ThemePreference | undefined) ?? "system";
}
