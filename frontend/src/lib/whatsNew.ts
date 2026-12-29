/**
 * What's new: one entry per feature people will notice, newest first. Every
 * pull request that adds or changes something on screen adds an entry here
 * (CLAUDE.md, "What's new"), with its words in `whatsNew.entries` in both
 * languages of lib/i18n.ts and its moving picture in components/WhatsNewArt.tsx.
 *
 * The sheet opens by itself once after an entry lands (components/WhatsNew.tsx),
 * showing only what this account has not seen in this browser and nothing from
 * before the account existed: a newcomer is not handed the history.
 */
export type DemoKey = 'holiday' | 'guestGroups' | 'activity' | 'clientSeat' | 'handOver' | 'joinLink' | 'donate' | 'train' | 'bus' | 'busAdmin' | 'privateRide' | 'rideName' | 'newLook' | 'giveCar' | 'noDriver' | 'passkey' | 'imHere' | 'offlineRides' | 'forgotPassword' | 'officeMail' | 'carMail' | 'tourSpotlight' | 'noYou' | 'pickAfter' | 'whoWhere' | 'outOfService' | 'fleetUpkeep' | 'monthSummary' | 'pickColleague' | 'impact' | 'addedBy' | 'seatNotice' | 'carWhere' | 'carBusy' | 'prefill' | 'consent'

export type Audience = 'admins' | 'members'

export interface WhatsNewEntry {
  /** Stable: it is what "seen" remembers. Also the key of its words in i18n. */
  id: DemoKey
  /** The day it reached the app, `YYYY-MM-DD`. */
  date: string
  /** Who it is for: `admins` (their own screens) or `members` (what an admin
   *  already knows from the other side). Left out, everyone sees it. */
  for?: Audience
}

export const WHATS_NEW: readonly WhatsNewEntry[] = [
  { id: 'holiday', date: '2026-12-29' },
  { id: 'guestGroups', date: '2026-12-22' },
  { id: 'activity', date: '2026-12-21', for: 'admins' },
  { id: 'clientSeat', date: '2026-12-21' },
  { id: 'handOver', date: '2026-12-21' },
  { id: 'joinLink', date: '2026-12-10', for: 'admins' },
  { id: 'donate', date: '2026-12-10' },
  { id: 'train', date: '2026-12-08' },
  { id: 'bus', date: '2026-12-08' },
  { id: 'busAdmin', date: '2026-12-08', for: 'admins' },
  { id: 'privateRide', date: '2026-11-30' },
  { id: 'rideName', date: '2026-11-30' },
  { id: 'newLook', date: '2026-11-26' },
  { id: 'giveCar', date: '2026-11-26' },
  { id: 'noDriver', date: '2026-11-24' },
  { id: 'passkey', date: '2026-11-21' },
  { id: 'imHere', date: '2026-11-21' },
  { id: 'offlineRides', date: '2026-11-21' },
  { id: 'forgotPassword', date: '2026-11-20' },
  { id: 'officeMail', date: '2026-11-18' },
  { id: 'carMail', date: '2026-11-10' },
  { id: 'tourSpotlight', date: '2026-11-09' },
  { id: 'noYou', date: '2026-11-05' },
  { id: 'pickAfter', date: '2026-11-05' },
  { id: 'whoWhere', date: '2026-11-05' },
  { id: 'outOfService', date: '2026-11-05', for: 'members' },
  { id: 'fleetUpkeep', date: '2026-11-05', for: 'admins' },
  { id: 'monthSummary', date: '2026-11-05', for: 'admins' },
  { id: 'pickColleague', date: '2026-11-04' },
  { id: 'impact', date: '2026-11-04' },
  { id: 'addedBy', date: '2026-11-04', for: 'members' },
  { id: 'seatNotice', date: '2026-11-03' },
  { id: 'carWhere', date: '2026-11-03' },
  { id: 'carBusy', date: '2026-11-03' },
  { id: 'prefill', date: '2026-11-02' },
  { id: 'consent', date: '2026-11-02' },
]

/** The entries a reader is shown: everyone's, plus the admins' own to an admin
 *  and the members' own to everyone else, never the other side's. */
export function forReader(entries: readonly WhatsNewEntry[], admin: boolean): WhatsNewEntry[] {
  return entries.filter((e) => !e.for || e.for === (admin ? 'admins' : 'members'))
}

const SEEN_KEY = 'karpul.whatsNewSeen'

/** The entries to show: not seen yet, and from after the day of `joined` (an ISO date or
 *  timestamp). Someone who signs up on the day a feature lands found the app with it. */
export function unseen(entries: readonly WhatsNewEntry[], seen: readonly string[], joined: string): WhatsNewEntry[] {
  const since = joined.slice(0, 10)
  return entries.filter((e) => !seen.includes(e.id) && e.date > since)
}

/** What this account has seen in this browser. */
export function loadSeen(userId: number): string[] {
  try {
    const raw = localStorage.getItem(`${SEEN_KEY}.${userId}`)
    const list: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function markSeen(userId: number, ids: readonly string[]): void {
  try {
    const all = Array.from(new Set([...loadSeen(userId), ...ids]))
    localStorage.setItem(`${SEEN_KEY}.${userId}`, JSON.stringify(all))
  } catch {
    /* no storage: it shows again next time, which is harmless */
  }
}
