import { useSyncExternalStore } from 'react'
import { api, type Site } from './api'

/**
 * What this address is (`GET /api/public/site`): a firm's own Karpul
 * (`<slug>.karpul.dev`) or the finder (`www.karpul.dev`), the firm's name and
 * how people join it. `App` reads it before anything else.
 *
 * The last answer is kept in localStorage (per address, so a firm never sees
 * another's), which means a start with no signal still knows where it is and
 * the screen does not wait on the network. With nothing kept and no answer,
 * it is a firm with open sign-up: the app as it always was.
 */

const KEY = 'karpul.site'
const FALLBACK: Site = { kind: 'firm', slug: '', name: '', signup: 'open', firm_url: '' }

function read(): Site | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Site) : null
  } catch {
    return null
  }
}

let current: Site | null = read()
const listeners = new Set<() => void>()

function set(next: Site) {
  current = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* private mode: kept for this page only */
  }
  listeners.forEach((l) => l())
}

let loading: Promise<void> | null = null

/** Ask the server once per page; a failure keeps what was kept, or the fallback. */
export function loadSite(): Promise<void> {
  loading ??= api
    .site()
    .then(set)
    .catch(() => {
      if (!current) set(FALLBACK)
    })
  return loading
}

export function getSite(): Site | null {
  return current
}

export function useSite(): Site | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

/** Whether a newcomer may register here, given the join code in the link they came by. */
export function canSignUp(site: Site | null, joinCode: string | null): boolean {
  const mode = site?.signup ?? 'open'
  return mode === 'open' || (mode === 'link' && !!joinCode)
}
