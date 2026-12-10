import { useEffect } from 'react'
import { api } from '../lib/api'
import { setSession, type Session } from '../lib/auth'
import { safeNext } from '../lib/handover'

// A code is good once, so it is asked about once per page even when React
// runs the effect twice (StrictMode in development).
const asked = new Map<string, Promise<Session | null>>()

/**
 * `/handover?next=/ride/12#<code>`: the firm's page trading the one-time code
 * www made (components/Finder.tsx) for a session of its own, then going on to
 * the page the browser was on. The code rides in the fragment, which never
 * reaches a server log. A code that does not work just leaves the door.
 */
export function Handover({ code, onDone }: { code: string; onDone: () => void }) {
  useEffect(() => {
    let live = true
    const next = safeNext(new URLSearchParams(window.location.search).get('next'))
    let redeem = asked.get(code)
    if (!redeem) {
      redeem = api.redeemHandover(code).catch(() => null)
      asked.set(code, redeem)
    }
    void redeem.then((session) => {
      if (!live) return
      if (session) setSession(session)
      window.history.replaceState(null, '', next)
      onDone()
    })
    return () => {
      live = false
    }
  }, [code, onDone])
  return null
}
