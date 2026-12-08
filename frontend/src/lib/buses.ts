import { useSyncExternalStore } from 'react'
import { api } from './api'
import { addDays, parseISODate, toISODate } from './dates'
import type { BusAnnouncement, BusBoard, BusDay, BusLine } from './types'

/**
 * The bus (backend: app/buses.py): a company bus between the offices, run by
 * an outside provider. The timetable, who is on which bus from today on and
 * what the providers have announced are one small answer (`GET /api/buses`),
 * kept in an external store like the seat notices: `useBoard` loads it on
 * every (re)connect, when the app comes back to the foreground and on
 * `buses.changed`. The rules below turn it into what a day looks like.
 */
const EMPTY: BusBoard = { lines: [], days: [], announcements: [] }
let current: BusBoard = EMPTY
let seq = 0
const listeners = new Set<() => void>()

function set(next: BusBoard): void {
  current = next
  listeners.forEach((fn) => fn())
}

export async function loadBuses(): Promise<void> {
  const mine = ++seq
  const board = await api.buses()
  if (mine === seq) set(board)
}

/** The answer to taking or giving up a seat, put in place at once; the socket's reload follows. */
export function putBusDay(day: BusDay): void {
  seq++
  const rest = current.days.filter((d) => !(d.line_id === day.line_id && d.date === day.date))
  set({ ...current, days: day.riders.length ? [...rest, day] : rest })
}

/** Signing out: the next account starts with none. */
export function clearBuses(): void {
  seq++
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

// --- the rules (mirrors of app/buses.py) -------------------------------------

/** ISO weekday of a local date: Monday is 1, Sunday 7. */
export function isoWeekday(iso: string): number {
  return parseISODate(iso).getDay() || 7
}

export function runsOn(line: BusLine, iso: string): boolean {
  return line.days.includes(String(isoWeekday(iso)))
}

/** Has that departure gone already (`now` is the browser's clock). */
export function hasLeft(line: BusLine, iso: string, now: Date = new Date()): boolean {
  const [h, m] = line.departure_time.split(':').map(Number)
  const leaves = parseISODate(iso)
  leaves.setHours(h, m, 0, 0)
  return leaves.getTime() <= now.getTime()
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

/** The first day from `from` on (within `within` days) a bus runs, or `from` itself. */
export function nextBusDay(board: BusBoard, from: string, within = 14): string {
  const start = parseISODate(from)
  for (let i = 0; i <= within; i++) {
    const iso = toISODate(addDays(start, i))
    if (board.lines.some((l) => l.active && runsOn(l, iso))) return iso
  }
  return from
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
