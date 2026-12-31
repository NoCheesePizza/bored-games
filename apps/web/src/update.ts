/** The code this page was built from. Undefined while developing, when the server and website always match. */
export const version: string | undefined = import.meta.env.PROD ? import.meta.env.VITE_SOURCE_VERSION : undefined;

const KEY = "bored-games:reloaded";
/** GitHub Pages can serve the old page for a moment after an update. */
const RELOAD_AGAIN_MS = 30_000;

/** Reloads the page if a newer one is online. Otherwise the server is the one that is behind. */
export async function reloadIfUpdated(): Promise<void> {
  try {
    const response = await fetch(`version.txt?${Date.now()}`, { cache: "no-store" });
    if (!response.ok || (await response.text()).trim() === version) return;
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < RELOAD_AGAIN_MS) return;
    sessionStorage.setItem(KEY, String(Date.now()));
    location.reload();
  } catch {
    // Offline. The client asks again soon.
  }
}
