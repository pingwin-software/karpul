/* Forcing old pages onto a new build, inside the generated service worker.

   vite.config.ts emits this file as /force-update-sw.js with one line put in
   front, `self.KARPUL_FORCE_EPOCH = <n>` (src/lib/forceUpdate.ts), and pulls it
   into sw.js with `importScripts`.

   A new build normally waits (registerType 'prompt', lib/pwa.ts takes it at a
   quiet moment). But a page from an older build may never take it: one from
   before the quiet take shows a toast people ignore, and an installed app on a
   phone is never really closed, so the waiting worker never gets its turn.
   So while installing, the new worker asks every open window which epoch it
   runs. A page from this build on answers (lib/pwa.ts); one that answers with
   a lower epoch, or not at all within ANSWER_MS (every page from before this
   existed), means the update is forced: the worker skips waiting, and once
   active, claims the windows and reloads each of them on its own address. The
   app keeps what was on screen across a reload (lib/keep.ts saves on pagehide).

   A page frozen in the background cannot answer either and is reloaded too,
   which it only notices as a fresh start the next time it is opened. */

const ANSWER_MS = 4000
const ASK = 'karpul:epoch?'
const ANSWER = 'karpul:epoch'

// The decision is made while installing and acted on once active; the worker
// can be stopped in between, so it is kept in a cache of its own as well.
const FLAG_CACHE = 'karpul-force-update'
const FLAG_URL = '/__karpul_forced__'
let forced = false
const waitingFor = new Map()

function epoch() {
  return Number(self.KARPUL_FORCE_EPOCH) || 0
}

/** Each window's epoch by client id; a window that did not answer is missing. */
function ask(windows) {
  return new Promise((resolve) => {
    const answers = new Map()
    const done = () => {
      clearTimeout(timer)
      for (const w of windows) waitingFor.delete(w.id)
      resolve(answers)
    }
    const timer = setTimeout(done, ANSWER_MS)
    for (const w of windows) {
      waitingFor.set(w.id, (value) => {
        answers.set(w.id, value)
        if (answers.size === windows.length) done()
      })
      try {
        w.postMessage({ type: ASK })
      } catch {
        /* a window going away: it will not answer */
      }
    }
  })
}

/** Does this install have to take over at once? */
async function mustForce() {
  // The first worker of this browser: nothing older is running.
  if (!self.registration.active) return false
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!windows.length) return false
  const answers = await ask(windows)
  const want = epoch()
  return windows.some((w) => !(answers.get(w.id) >= want))
}

self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || data.type !== ANSWER || !event.source) return
  const take = waitingFor.get(event.source.id)
  if (take) take(Number(data.epoch) || 0)
})

self.addEventListener('install', (event) => {
  event.waitUntil(
    mustForce()
      .catch(() => false)
      .then((force) => {
        forced = force
        if (!force) return
        return caches
          .open(FLAG_CACHE)
          .then((cache) => cache.put(FLAG_URL, new Response('1')))
          .catch(() => {})
          .then(() => self.skipWaiting())
      }),
  )
})

/** Was this worker's install forced? Reads and spends the kept flag. */
async function wasForced() {
  try {
    const kept = await caches.delete(FLAG_CACHE)
    return forced || kept
  } catch {
    return forced
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    wasForced().then((force) => {
      if (!force) return
      // The reloads are started, never awaited: each one's request is only
      // served once this worker is active, which is after this promise settles.
      return self.clients
        .claim()
        .then(() => self.clients.matchAll({ type: 'window' }))
        .then((windows) => {
          for (const w of windows) if ('navigate' in w) w.navigate(w.url).catch(() => {})
        })
    }),
  )
})
