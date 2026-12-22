import type { Ride } from './types'
import { sameName } from './dates'

/** Someone with an account, as anyone signed in may see them (backend: routers/people.py). */
export interface Person {
  id: number
  display_name: string
  /** An admin (by the flag or by `KARPUL_ADMINS`): shared-car mails go to them. */
  is_admin?: boolean
}

/** Lower case without the accents, so "jovic" finds "Jović". */
export function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/**
 * Who can still be put in `ride`: everyone with an account but the driver and
 * whoever already has a seat, matching `query` anywhere in the name.
 */
export function addable(people: Person[], ride: Ride, query: string): Person[] {
  const q = fold(query.trim())
  const taken = (p: Person) =>
    p.id === ride.driver_id ||
    sameName(p.display_name, ride.driver_name) ||
    ride.bookings.some((b) => b.passenger_id === p.id || (b.passenger_id === null && !b.client && sameName(b.passenger_name, p.display_name)))
  return people.filter((p) => !taken(p) && (!q || fold(p.display_name).includes(q)))
}

/**
 * Who an admin may put at the wheel of a shared car whose driver cancelled:
 * everyone with an account but the driver who gave it up, passengers in it
 * included (backend: routers/drivers.pick_driver), passengers first.
 */
export function drivable(people: Person[], ride: Ride, query: string): Person[] {
  const q = fold(query.trim())
  const seated = (p: Person) => ride.bookings.some((b) => b.passenger_id === p.id)
  return people
    .filter((p) => p.id !== ride.driver_id && (!q || fold(p.display_name).includes(q)))
    .sort((a, b) => Number(seated(b)) - Number(seated(a)))
}

/** The passengers a shared car may be handed to (backend: give_car): an account, and in the car. */
export function givable(ride: Ride) {
  return ride.bookings.filter((b) => b.passenger_id != null && !b.no_show)
}

/** The picker loads nobody until this many letters are typed (backend: MIN_QUERY in routers/people.py). */
export const MIN_SEARCH = 2

/** What is typed as the server is asked for it: trimmed, one space between words, and nothing under `MIN_SEARCH` letters. */
export function searchable(query: string): string {
  const words = query.trim().split(/\s+/).filter(Boolean)
  return words.join('').length < MIN_SEARCH ? '' : words.join(' ')
}

/** One letter as the search compares it: lower case, no accent, "đ" as "d" (backend: `_plain`). */
function plain(ch: string): string {
  return fold(ch).replace(/đ/g, 'd')[0] ?? ch
}

/**
 * `name` cut where the words of `query` are found in it, for showing the
 * match in bold: "jov" in "Marko Jovanović" is ["Marko ", "Jov"*, "anović"].
 */
export function marks(name: string, query: string): { text: string; hit: boolean }[] {
  const chars = Array.from(name)
  const flat = chars.map(plain).join('')
  const hit = chars.map(() => false)
  for (const word of query.trim().split(/\s+/).filter(Boolean)) {
    const w = Array.from(word).map(plain).join('')
    const at = flat.indexOf(w)
    if (at >= 0) for (let i = at; i < at + w.length; i++) hit[i] = true
  }
  const out: { text: string; hit: boolean }[] = []
  chars.forEach((ch, i) => {
    const last = out[out.length - 1]
    if (last && last.hit === hit[i]) last.text += ch
    else out.push({ text: ch, hit: hit[i] })
  })
  return out
}
