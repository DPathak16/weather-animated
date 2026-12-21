/**
 * The loading screen is part of index.html, so it shows before the app's code arrives. The app
 * fades it out once it has something to show (the weather, the welcome screen, or an error), but
 * never before it has been up for SPLASH_MIN_MS.
 */

/**
 * Keep it up this long after someone lands on the page, even if everything is ready sooner, so
 * every visit opens with it. If loading takes longer, it stays until the app is ready.
 */
export const SPLASH_MIN_MS = 6000;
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
