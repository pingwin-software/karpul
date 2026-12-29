import { useSyncExternalStore } from 'react'

/**
 * The holiday decorations (components/holiday): on by themselves every year
 * from 24 December through 14 January, Serbian New Year, by the device's own
 * clock. Whoever has had enough of them turns them off under *Settings*,
 * remembered per browser (`karpul.holiday`); the switch is only there in
 * season. An app left open changes over at midnight.
 */
const KEY = 'karpul.holiday'

export function inSeason(d: Date): boolean {
  const day = d.getDate()
  return (d.getMonth() === 11 && day >= 24) || (d.getMonth() === 0 && day <= 14)
}

/** Until the next local midnight; the calendar does the sum, so a clock change does not matter. */
export function msToNextDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - d.getTime()
}

function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

let wanted = load()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

function tell() {
  listeners.forEach((fn) => fn())
}

function waitForMidnight() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    tell()
    waitForMidnight()
  }, msToNextDay(new Date()))
}

/** A phone asleep over midnight never ran the timer: look again when the app is back on screen. */
function onVisible() {
  if (document.visibilityState !== 'visible') return
  tell()
  waitForMidnight()
}

function subscribe(fn: () => void) {
  if (listeners.size === 0) {
    waitForMidnight()
    document.addEventListener('visibilitychange', onVisible)
  }
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (listeners.size > 0) return
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

export function setDecorations(on: boolean) {
  wanted = on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* keep in memory only */
  }
  tell()
}

const season = () => inSeason(new Date())
const chosen = () => wanted

/** `season`: the switch has something to switch. `on`: the decorations are up. */
export function useHoliday(): { season: boolean; on: boolean } {
  const now = useSyncExternalStore(subscribe, season)
  const want = useSyncExternalStore(subscribe, chosen)
  return { season: now, on: now && want }
}
