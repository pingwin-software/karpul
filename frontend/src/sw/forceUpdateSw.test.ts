import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerEpoch, FORCE_UPDATE_EPOCH } from '../lib/forceUpdate'
import SCRIPT from './force-update-sw.js?raw'

type Listener = (event: unknown) => void

/** A window as the worker sees it; `epoch` undefined is a page too old to answer. */
function aWindow(id: string, epoch: number | undefined, worker: () => Worker) {
  return {
    id,
    url: `https://karpul.test/${id}`,
    navigate: vi.fn(async () => undefined),
    postMessage(message: { type: string }) {
      if (epoch === undefined) return
      const reply = (data: unknown) => queueMicrotask(() => worker().emit('message', { data, source: { id } }))
      // A current page answers the way the app does (lib/forceUpdate.ts); an
      // older one with its own epoch.
      if (epoch === FORCE_UPDATE_EPOCH) answerEpoch({ data: message, source: { postMessage: reply } })
      else reply({ type: 'karpul:epoch', epoch })
    },
  }
}

type Window = ReturnType<typeof aWindow>

/** Runs the script in a fake service worker scope. */
function load(windows: (worker: () => Worker) => Window[], active = true) {
  const listeners = new Map<string, Listener[]>()
  const store = new Set<string>()
  const worker = {
    emit(type: string, event: unknown) {
      for (const l of listeners.get(type) ?? []) l(event)
    },
    skipWaiting: vi.fn(async () => undefined),
    claim: vi.fn(async () => undefined),
    windows: [] as Window[],
    async run(type: 'install' | 'activate') {
      let done: Promise<unknown> = Promise.resolve()
      this.emit(type, { waitUntil: (p: Promise<unknown>) => (done = p) })
      await vi.runAllTimersAsync()
      await done
    },
  }
  worker.windows = windows(() => worker)
  const self = {
    KARPUL_FORCE_EPOCH: FORCE_UPDATE_EPOCH,
    registration: { active: active ? {} : null },
    clients: { matchAll: async () => worker.windows, claim: worker.claim },
    skipWaiting: worker.skipWaiting,
    addEventListener: (type: string, fn: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
  }
  const caches = {
    open: async (name: string) => ({ put: async () => void store.add(name) }),
    delete: async (name: string) => store.delete(name),
  }
  new Function('self', 'caches', 'Response', SCRIPT)(self, caches, class {})
  return worker
}

type Worker = ReturnType<typeof load>

describe('force-update-sw', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('lets a build wait when every page is current', async () => {
    const w = load((sw) => [aWindow('a', FORCE_UPDATE_EPOCH, sw), aWindow('b', FORCE_UPDATE_EPOCH, sw)])
    await w.run('install')
    await w.run('activate')
    expect(w.skipWaiting).not.toHaveBeenCalled()
    expect(w.windows.every((x) => x.navigate.mock.calls.length === 0)).toBe(true)
  })

  it('takes over and reloads every window when one is too old to answer', async () => {
    const w = load((sw) => [aWindow('new', FORCE_UPDATE_EPOCH, sw), aWindow('old', undefined, sw)])
    await w.run('install')
    expect(w.skipWaiting).toHaveBeenCalledOnce()
    await w.run('activate')
    expect(w.claim).toHaveBeenCalled()
    for (const x of w.windows) expect(x.navigate).toHaveBeenCalledWith(x.url)
  })

  it('reloads a page below the epoch', async () => {
    const w = load((sw) => [aWindow('behind', FORCE_UPDATE_EPOCH - 1, sw)])
    await w.run('install')
    await w.run('activate')
    expect(w.skipWaiting).toHaveBeenCalledOnce()
    expect(w.windows[0].navigate).toHaveBeenCalled()
  })

  it('leaves a first install alone', async () => {
    const w = load((sw) => [aWindow('old', undefined, sw)], false)
    await w.run('install')
    await w.run('activate')
    expect(w.skipWaiting).not.toHaveBeenCalled()
    expect(w.windows[0].navigate).not.toHaveBeenCalled()
  })
})
