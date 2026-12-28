import { addDays, parseISODate, toISODate } from './dates'
import { inRide, type Me } from './me'
import type { Ride } from './types'

/**
 * Which ride is open, and which days are loaded (App.tsx). Plain functions
 * of the board, so the rules can be read in one place and tested.
 */

/** The two places, in tab order: the rides ahead and your own corner. */
export type View = 'upcoming' | 'you'
export const VIEWS: View[] = ['upcoming', 'you']
/** How far ahead the upcoming list looks. The API caps a range at 92 days. */
export const UPCOMING_DAYS = 90

/** The days the board loads: `today` and the next UPCOMING_DAYS (*You* keeps the list loaded under it). */
export function boardRange(today: string): { from: string; to: string } {
  return { from: today, to: toISODate(addDays(parseISODate(today), UPCOMING_DAYS)) }
}

/**
 * The open row in the upcoming list: only an explicit tap opens one; side by
 * side on a wide screen the pane is never empty, so with nothing picked it
 * shows your next ride, else the first.
 */
export function upcomingSelection(picked: number | null, rides: Ride[], me: Me, wide: boolean): number | null {
  if (picked !== null && rides.some((r) => r.id === picked)) return picked
  if (!wide) return null
  return rides.find((r) => inRide(r, me))?.id ?? rides[0]?.id ?? null
}
