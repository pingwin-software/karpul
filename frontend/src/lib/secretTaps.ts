import { useCallback, useEffect, useRef } from 'react'

/**
 * Iris's way into its Backoffice, kept for Karpul's admins: five taps on the
 * wordmark within three seconds (a convenience, not a lock: the server still
 * refuses anyone who is not an admin). Returns the click handler.
 */
export const TAPS = 5
export const WITHIN_MS = 3000

export function secretTaps(onOpen: () => void, now: () => number = Date.now): () => void {
  let taps: number[] = []
  return () => {
    const t = now()
    taps = [...taps.filter((at) => t - at < WITHIN_MS), t]
    if (taps.length >= TAPS) {
      taps = []
      onOpen()
    }
  }
}

/** `secretTaps` for a component: the handler stays the same across renders
 * and always calls the newest `onOpen` (nothing when it is undefined). */
export function useSecretTaps(onOpen: (() => void) | undefined): () => void {
  const latest = useRef(onOpen)
  const taps = useRef<() => void>(null)
  useEffect(() => {
    latest.current = onOpen
  })
  return useCallback(() => {
    taps.current ??= secretTaps(() => latest.current?.())
    taps.current()
  }, [])
}
