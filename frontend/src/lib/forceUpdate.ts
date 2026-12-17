/**
 * The build every open copy of the app must be on: raise it by one in a
 * release that has to reach everyone at once (a server change an older page
 * cannot work with), and leave it alone otherwise.
 *
 * It is baked into both sides of an update. The page answers the new service
 * worker's question with it (`lib/pwa.ts`), and the worker
 * (`src/sw/force-update-sw.js`, pulled into sw.js by vite.config.ts) takes
 * over at once and reloads every window when any of them answers with a lower
 * number or does not answer at all, which is what a page from before this
 * existed does. Otherwise a new build waits for its quiet moment as usual.
 */
export const FORCE_UPDATE_EPOCH = 1

/**
 * The page's answer to an installing worker's `karpul:epoch?`
 * (src/sw/force-update-sw.js): which build epoch this page runs.
 */
export function answerEpoch(event: { data: unknown; source: unknown }) {
  const data = event.data as { type?: string } | null
  if (!data || data.type !== 'karpul:epoch?') return
  // Typed by hand: vite.config.ts imports this file too, without the DOM's types.
  const source = event.source as { postMessage(message: unknown): void } | null
  source?.postMessage({ type: 'karpul:epoch', epoch: FORCE_UPDATE_EPOCH })
}
