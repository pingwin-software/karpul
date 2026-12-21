import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { getLocale } from './locale'

/**
 * Push notifications, the browser side (backend: app/push.py). The service
 * worker that shows them is `public/push-sw.js`, pulled into the generated
 * worker by `importScripts` (vite.config.ts). Subscribing needs the server's
 * VAPID key (`/api/push/config`) and the user's permission; the server files
 * the subscription under the signed-in account. `usePush` folds all of that
 * into one state and two actions for the Notifications sheet.
 */
export type PushState =
  | 'unsupported' // no service worker / Push API here (or not installed, on iOS)
  | 'unavailable' // the server has no VAPID key
  | 'denied' // the browser blocked notifications for this site
  | 'off'
  | 'on'
  | 'loading'

function supported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function toKey(b64url: string): Uint8Array {
  const padded = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null
  try {
    return await navigator.serviceWorker.ready
  } catch {
    return null
  }
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  return reg ? reg.pushManager.getSubscription() : null
}

/**
 * Whether `sub` was made against the server's current VAPID key. One made
 * against an older key is refused by the push service, so it has to be
 * replaced rather than reused. A browser that does not expose the key is
 * given the benefit of the doubt.
 */
function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
  const own = sub.options?.applicationServerKey
  if (!own) return true
  const bytes = new Uint8Array(own)
  return bytes.length === key.length && bytes.every((b, i) => b === key[i])
}

/** Every `usePush` on screen (the menu's status, the card, the sheet) looks
 *  again when one of them switches notifications on or off. */
const CHANGED = 'karpul:push-changed'
function announce() {
  window.dispatchEvent(new Event(CHANGED))
}

export function usePush() {
  const [state, setState] = useState<PushState>('loading')
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!supported()) return setState('unsupported')
    let key: string | null = null
    try {
      const cfg = await api.pushConfig()
      key = cfg.enabled ? cfg.public_key : null
    } catch {
      key = null
    }
    setPublicKey(key)
    if (!key) return setState('unavailable')
    if (Notification.permission === 'denied') return setState('denied')
    const sub = await currentSubscription()
    setState(sub && sameKey(sub, toKey(key)) ? 'on' : 'off')
  }, [])

  useEffect(() => {
    // Data fetching: the state is set after the awaits inside `refresh`.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const again = () => void refresh()
    window.addEventListener(CHANGED, again)
    return () => window.removeEventListener(CHANGED, again)
  }, [refresh])

  const enable = useCallback(async () => {
    if (!publicKey) return
    setError(null)
    setState('loading')
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') return setState('denied')
      const reg = await registration()
      if (!reg) return setState('unsupported')
      const key = toKey(publicKey)
      let sub = await reg.pushManager.getSubscription()
      if (sub && !sameKey(sub, key)) {
        await api.unsubscribePush(sub.endpoint).catch(() => undefined)
        await sub.unsubscribe()
        sub = null
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })
      await api.subscribePush(sub.toJSON(), getLocale())
      setState('on')
      announce()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState('off')
    }
  }, [publicKey])

  const disable = useCallback(async () => {
    setError(null)
    setState('loading')
    try {
      const sub = await currentSubscription()
      if (sub) {
        await api.unsubscribePush(sub.endpoint).catch(() => undefined)
        await sub.unsubscribe()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
    setState('off')
    announce()
  }, [])

  return { state, error, enable, disable }
}

/**
 * A subscription is filed under an account. Called from App whenever an
 * account signs in, since the browser may still be subscribed under whoever
 * used it last: sending it again moves it to whoever is signed in now. A
 * no-op while nothing is subscribed.
 */
export async function resubscribePush(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await api.subscribePush(sub.toJSON(), getLocale()).catch(() => undefined)
}

/**
 * Signing out: this browser stops receiving pushes altogether. Without it the
 * subscription would stay filed under the person who just left, and their ride
 * notifications would keep arriving on a machine they walked away from.
 */
export async function forgetPushHere(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await api.unsubscribePush(sub.endpoint).catch(() => undefined)
  await sub.unsubscribe().catch(() => undefined)
}

/** What this browser itself says, for the admins' tester. */
export interface DeviceCheck {
  supported: boolean
  permission: NotificationPermission | 'n/a'
  worker: boolean
  endpoint: string | null
}

export async function checkDevice(): Promise<DeviceCheck> {
  if (!supported()) return { supported: false, permission: 'n/a', worker: false, endpoint: null }
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null
  return { supported: true, permission: Notification.permission, worker: !!reg?.active, endpoint: sub?.endpoint ?? null }
}

/**
 * The phone card asking to turn notifications on (`PushCard`). Put away, it
 * stays away in this browser for `HINT_QUIET_DAYS`, then asks once more.
 */
const HINT_KEY = 'karpul.pushHint'
const HINT_QUIET_DAYS = 30

export function pushHintDismissed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(HINT_KEY))
    return at > 0 && now - at < HINT_QUIET_DAYS * 86_400_000
  } catch {
    return false
  }
}

export function dismissPushHint(now = Date.now()): void {
  try {
    localStorage.setItem(HINT_KEY, String(now))
  } catch {
    // Private mode: the card comes back next visit, which is fine.
  }
}
