import { useSyncExternalStore } from 'react'
import { api } from './api'
import { addDays, parseISODate, toISODate } from './dates'
import type { BusAnnouncement, BusBoard, BusDay, BusLine, Trip } from './types'

/**
 * The shared bus (backend: app/buses.py): a bus run by an outside provider,
 * hired for one day or running every week. With it come the colleagues' own
 * trips by train or bus (app/trips.py). The timetable, who is on which bus
 * from today on, what the providers have announced and those trips are one
 * small answer (`GET /api/buses`), kept in an external store like the seat
 * notices: `useBoard` loads it on every (re)connect, when the app comes back
 * to the foreground and on `buses.changed`. The rules below turn it into
 * what a day looks like.
 */
const EMPTY: BusBoard = { lines: [], days: [], announcements: [], trips: [] }
let current: BusBoard = EMPTY
/** Has this account's answer arrived at least once: a trip that is not in it is gone, not merely not loaded yet. */
let ready = false
let seq = 0
const listeners = new Set<() => void>()

function set(next: BusBoard): void {
  current = next
  listeners.forEach((fn) => fn())
}

export async function loadBuses(): Promise<void> {
  const mine = ++seq
  const board = await api.buses()
  ready = true
  if (mine === seq) set(board)
  else listeners.forEach((fn) => fn())
}

/** The answer to taking or giving up a seat, put in place at once; the socket's reload follows. */
export function putBusDay(day: BusDay): void {
  seq++
  const rest = current.days.filter((d) => !(d.line_id === day.line_id && d.date === day.date))
  set({ ...current, days: day.riders.length ? [...rest, day] : rest })
}

/** A trip as the server just answered it (posted, changed, joined or left), in board order. */
export function putTrip(trip: Trip): void {
  seq++
  const trips = [...current.trips.filter((t) => t.id !== trip.id), trip].sort(
    (a, b) => a.ride_date.localeCompare(b.ride_date) || a.departure_time.localeCompare(b.departure_time) || a.id - b.id,
  )
  set({ ...current, trips })
}

/** A trip its author called off. */
export function dropTrip(id: number): void {
  seq++
  set({ ...current, trips: current.trips.filter((t) => t.id !== id) })
}

/** Signing out: the next account starts with none. */
export function clearBuses(): void {
  seq++
  ready = false
  set(EMPTY)
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const snapshot = () => current

export function useBuses(): BusBoard {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

const isReady = () => ready

export function useBusesReady(): boolean {
  return useSyncExternalStore(subscribe, isReady, isReady)
}

// --- the rules (mirrors of app/buses.py) -------------------------------------

/** ISO weekday of a local date: Monday is 1, Sunday 7. */
export function isoWeekday(iso: string): number {
  return parseISODate(iso).getDay() || 7
}

/** A bus that runs once runs on its day; any other on its weekdays. */
export function runsOn(line: BusLine, iso: string): boolean {
  return line.day !== null ? line.day === iso : line.days.includes(String(isoWeekday(iso)))
}

function gone(iso: string, hhmm: string, now: Date): boolean {
  const [h, m] = hhmm.split(':').map(Number)
  const leaves = parseISODate(iso)
  leaves.setHours(h, m, 0, 0)
  return leaves.getTime() <= now.getTime()
}

/** Has that departure gone already (`now` is the browser's clock). */
export function hasLeft(line: BusLine, iso: string, now: Date = new Date()): boolean {
  return gone(iso, line.departure_time, now)
}

/** Is `a` about that line on that day: its own line or every line of its provider, that day or no day in particular. */
export function concerns(a: BusAnnouncement, line: BusLine, iso: string): boolean {
  if (a.provider_id !== line.provider_id) return false
  if (a.line_id !== null && a.line_id !== line.id) return false
  return a.day === null || a.day === iso
}

/** One departure on one day, as a row shows it. */
export interface BusTrip {
  line: BusLine
  date: string
  riders: BusDay['riders']
  /** Seats still free; 0 when it is full. */
  free: number
  /** You have a seat on it. */
  mine: boolean
  /** The provider called it off that day. */
  cancelled: boolean
  /** Minutes late, by the newest word on it; 0 when on time. */
  delay: number
  left: boolean
}

export function tripOf(board: BusBoard, line: BusLine, iso: string, meId: number, now: Date = new Date()): BusTrip {
  const riders = board.days.find((d) => d.line_id === line.id && d.date === iso)?.riders ?? []
  // Only what is said of that very day closes or delays it; general news does neither.
  const said = board.announcements.filter((a) => a.day === iso && concerns(a, line, iso))
  // Newest first, as the server lists them.
  const late = said.find((a) => a.kind === 'delay')
  return {
    line,
    date: iso,
    riders,
    free: Math.max(line.seats - riders.length, 0),
    mine: riders.some((r) => r.id === meId),
    cancelled: said.some((a) => a.kind === 'cancelled'),
    delay: late?.delay_minutes ?? 0,
    left: hasLeft(line, iso, now),
  }
}

/** The departures of a day in timetable order. */
export function tripsOn(board: BusBoard, iso: string, meId: number, now: Date = new Date()): BusTrip[] {
  return board.lines
    .filter((l) => l.active && runsOn(l, iso))
    .sort((a, b) => a.departure_time.localeCompare(b.departure_time) || a.id - b.id)
    .map((l) => tripOf(board, l, iso, meId, now))
}

/** Your seats from `from` on, in board order: day, then departure. */
export function mySeats(board: BusBoard, meId: number, from: string, now: Date = new Date()): BusTrip[] {
  const out: BusTrip[] = []
  for (const day of board.days) {
    if (day.date < from || !day.riders.some((r) => r.id === meId)) continue
    const line = board.lines.find((l) => l.id === day.line_id)
    if (line) out.push(tripOf(board, line, day.date, meId, now))
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.line.departure_time.localeCompare(b.line.departure_time) || a.line.id - b.line.id)
}

/**
 * What the board shows of the buses from `from` on, in board order: the seats
 * you hold, and every bus that runs once and has not left, because a bus hired
 * for one day is news to everyone while a weekly one would fill every day.
 */
export function boardBuses(board: BusBoard, meId: number, from: string, now: Date = new Date()): BusTrip[] {
  const out = mySeats(board, meId, from, now)
  for (const line of board.lines) {
    if (!line.active || line.day === null || line.day < from || out.some((x) => x.line.id === line.id)) continue
    const trip = tripOf(board, line, line.day, meId, now)
    if (!trip.left) out.push(trip)
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.line.departure_time.localeCompare(b.line.departure_time) || a.line.id - b.line.id)
}

/**
 * The first day from `from` on a bus runs: within `within` days for a weekly
 * one, however far off for one that runs once. `from` itself when none does.
 */
export function nextBusDay(board: BusBoard, from: string, within = 14): string {
  const lines = board.lines.filter((l) => l.active)
  const once = lines.map((l) => l.day).filter((d): d is string => d !== null && d >= from).sort()[0]
  const start = parseISODate(from)
  for (let i = 0; i <= within; i++) {
    const iso = toISODate(addDays(start, i))
    if (once !== undefined && once <= iso) return once
    if (lines.some((l) => l.day === null && runsOn(l, iso))) return iso
  }
  return once ?? from
}

// --- a colleague's trip by train or bus (mirrors of app/trips.py) -------------

export function tripLeft(trip: Trip, now: Date = new Date()): boolean {
  return gone(trip.ride_date, trip.departure_time, now)
}

/** Are you going: you posted it, or you said you come along. */
export function inTrip(trip: Trip, meId: number): boolean {
  return trip.riders.some((r) => r.id === meId)
}

/**
 * When a new trip starts out: today an hour from now, on the half hour (the
 * 07:00 of a morning long gone helps nobody); any other day, or once that
 * runs past midnight, at 07:00.
 */
export function tripStart(date: string, today: string, now: Date = new Date()): { day: string; time: string } {
  if (date > today) return { day: date, time: '07:00' }
  const half = 30 * 60_000
  const at = new Date(Math.ceil((now.getTime() + 2 * half) / half) * half)
  if (toISODate(at) !== today) return { day: toISODate(addDays(parseISODate(today), 1)), time: '07:00' }
  return { day: today, time: `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` }
}

/** The trips from `from` on, as the board lists them (the server's order). */
export function tripsFrom(board: BusBoard, from: string): Trip[] {
  return board.trips.filter((t) => t.ride_date >= from)
}

/**
 * The announcements that are about you: about a bus you have a seat on (that
 * day, or in general while you have a seat ahead on that provider's lines).
 * These are the ones the board shows on top; the rest wait on the bus's screen.
 */
export function newsForMe(board: BusBoard, meId: number, today: string): BusAnnouncement[] {
  const seats = mySeats(board, meId, today)
  return board.announcements.filter((a) => seats.some((s) => concerns(a, s.line, s.date)))
}

/**
 * The weekdays a line runs on, in words: "Mon–Fri" for a run of three or more,
 * the names one by one otherwise. `names` is Monday first (i18n `bus.days`).
 */
export function daysLabel(days: string, names: readonly string[], everyDay: string): string {
  const on = [1, 2, 3, 4, 5, 6, 7].filter((d) => days.includes(String(d)))
  if (on.length === 7) return everyDay
  const parts: string[] = []
  for (let i = 0; i < on.length; ) {
    let j = i
    while (j + 1 < on.length && on[j + 1] === on[j] + 1) j++
    if (j - i >= 2) parts.push(`${names[on[i] - 1]}–${names[on[j] - 1]}`)
    else for (let k = i; k <= j; k++) parts.push(names[on[k] - 1])
    i = j + 1
  }
  return parts.join(', ')
}

/** A line as one phrase where there is no room for more: its name, or its time and way. */
export function lineLabel(line: BusLine): string {
  return line.name || `${line.departure_time.slice(0, 5)} ${line.origin} → ${line.destination}`
}

/** The line an announcement names, if it names one that still runs. */
export function lineOf(board: BusBoard, a: BusAnnouncement): BusLine | null {
  return a.line_id === null ? null : (board.lines.find((l) => l.id === a.line_id) ?? null)
}

// --- which announcements this browser has put away ---------------------------

const SEEN_KEY = 'karpul.busNewsSeen'

export function loadSeenNews(userId: number): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(`${SEEN_KEY}.${userId}`) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}

export function markNewsSeen(userId: number, ids: number[]): number[] {
  // Only the newest few hundred: old announcements never come back.
  const seen = [...new Set([...loadSeenNews(userId), ...ids])].slice(-300)
  try {
    localStorage.setItem(`${SEEN_KEY}.${userId}`, JSON.stringify(seen))
  } catch {
    /* private mode etc. */
  }
  return seen
}
