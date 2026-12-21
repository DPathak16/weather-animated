/**
 * The loading screen is part of index.html, so it shows before the app's code arrives. The app
 * fades it out once it has something to show: the weather, the welcome screen, or an error.
 */

/** Keep it up at least this long after the page starts loading, so it never just flickers. */
export const SPLASH_MIN_MS = 600;
/** How long its fade-out takes (matches the transition in index.html), plus a little to spare. */
const FADE_MS = 700;

/** Fades out and then removes the loading screen. Safe to call more than once. */
export function hideSplash(doc: Document = document, sinceLoad = performance.now()): void {
  const el = doc.getElementById('splash');
  if (!el || el.dataset['leaving']) return;
  el.dataset['leaving'] = '1';
  setTimeout(
    () => {
      el.classList.add('splash-done');
      // The fade happens in CSS; remove it once it's over, even if the fade was switched off.
      setTimeout(() => el.remove(), FADE_MS);
    },
    Math.max(0, SPLASH_MIN_MS - sinceLoad),
  );
}
