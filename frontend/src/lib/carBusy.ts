import { useEffect, useState } from 'react'
import { api } from './api'
import { addDays, firstName, parseISODate, startOfWeek, toISODate } from './dates'
import { messages } from './i18n'
import type { CarBusy } from './types'

/** The six weeks a month calendar shows (components/DatePicker.tsx), as ISO days. */
export function monthGrid(iso: string): { from: string; to: string } {
  const d = parseISODate(iso)
  const first = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1))
  return { from: toISODate(first), to: toISODate(addDays(first, 41)) }
}

/**
 * Whether `[dep, ret)` clashes with a ride holding the car, the way the server
 * counts it (backend: services._overlaps): half-open, so a car back at 12:00 may
 * leave again at 12:00, and no return holds the car to the end of the day.
 */
export function clashOn(busy: CarBusy[], day: string, dep: string, ret: string | null): CarBusy | null {
  const end = ret ?? '24:00'
  for (const b of busy) {
    if (b.ride_date !== day) continue
    const bStart = b.departure_time.slice(0, 5)
    const bEnd = b.return_time?.slice(0, 5) ?? '24:00'
    if (dep < bEnd && bStart < end) return b
  }
  return null
}

/**
 * The first day from `from` on (at most `days` ahead) the car is free in those
 * hours: `null` when one of them is not known yet (`unknown` is that day, to fetch).
 */
export function firstFreeDay(
  busy: CarBusy[],
  known: (day: string) => boolean,
  from: string,
  dep: string,
  ret: string | null,
  days = 92,
): { free: string | null; unknown: string | null } {
  for (let i = 0; i <= days; i++) {
    const day = toISODate(addDays(parseISODate(from), i))
    if (!known(day)) return { free: null, unknown: day }
    if (!clashOn(busy, day, dep, ret)) return { free: day, unknown: null }
  }
  return { free: null, unknown: null }
}

/** The server's own words for a clash (services.ensure_car_available), so `apiError` has them in Serbian too. */
export function clashText(b: CarBusy): string {
  if (b.out_of_service) return 'That car is out of service that day'
  return (
    `That corporate car is already booked by ${b.driver_name} from ${b.departure_time.slice(0, 5)}` +
    (b.return_time ? ` to ${b.return_time.slice(0, 5)}` : '') +
    ' that day'
  )
}

/**
 * When a shared car is taken, month by month as the calendar asks for them
 * (`months`: any day of each month wanted). `null` for no car: nothing is fetched.
 * `known(day)` says whether that day's month has come back yet; a month that
 * could not be fetched counts as known and empty (the server still refuses a clash).
 */
export function useCarBusy(carId: number | null, exclude: number | null, months: string[]): { busy: CarBusy[]; known: (day: string) => boolean } {
  const [got, setGot] = useState<Record<string, CarBusy[]>>({})
  const grids = [...new Set(months.map((m) => monthGrid(m).from))].sort()
  const key = `${carId}:${exclude}`
  const wanted = grids.filter((g) => got[`${key}:${g}`] === undefined).join(',')

  useEffect(() => {
    if (carId === null || wanted === '') return
    const ctl = new AbortController()
    for (const from of wanted.split(',')) {
      const to = toISODate(addDays(parseISODate(from), 41))
      api
        .carBusy(carId, from, to, exclude, ctl.signal)
        .then((rows) => setGot((g) => ({ ...g, [`${key}:${from}`]: rows })))
        .catch((e) => {
          // No marks: the server still refuses a clash. An abort is a re-ask, not a failure.
          if (!ctl.signal.aborted) setGot((g) => ({ ...g, [`${key}:${from}`]: [] }))
          void e
        })
    }
    return () => ctl.abort()
  }, [carId, exclude, key, wanted])

  if (carId === null) return { busy: [], known: () => true }
  const seen = new Set<number>()
  const busy = grids.flatMap((g) => got[`${key}:${g}`] ?? []).filter((b) => (seen.has(b.ride_id) ? false : (seen.add(b.ride_id), true)))
  return { busy, known: (day) => got[`${key}:${monthGrid(day).from}`] !== undefined }
}

/**
 * How a shared car stands on a day, in a line for the form's list of cars:
 * free, out of service, or when it is taken (and by whom, when it is one
 * ride). `free` is nothing on it all day.
 */
export function carDay(busy: CarBusy[], day: string): { text: string; free: boolean } {
  const t = messages()
  const rows = busy.filter((b) => b.ride_date === day)
  if (rows.length === 0) return { text: t.plan.freeAllDay, free: true }
  if (rows.some((b) => b.out_of_service)) return { text: t.fleet.outOfService, free: false }
  const span = (b: CarBusy) => {
    const from = b.departure_time.slice(0, 5)
    return b.return_time ? `${from}–${b.return_time.slice(0, 5)}` : t.plan.from(from)
  }
  const when = rows.map(span).join(', ')
  return { text: rows.length === 1 ? t.plan.takenBy(when, firstName(rows[0].driver_name)) : t.plan.taken(when), free: false }
}

/**
 * When each of the shared cars is taken on one day, by car id, for the form's
 * list of cars. A car whose answer has not come (or failed) is not in it: the
 * list then says nothing about it, and the server still refuses a clash.
 */
export function useCarsOnDay(carIds: number[], day: string, exclude: number | null): Record<number, CarBusy[]> {
  const [got, setGot] = useState<{ key: string; busy: Record<number, CarBusy[]> }>({ key: '', busy: {} })
  const ids = carIds.join(',')
  const key = `${day}:${exclude}:${ids}`
  useEffect(() => {
    if (ids === '') return
    const ctl = new AbortController()
    for (const id of ids.split(',').map(Number)) {
      api
        .carBusy(id, day, day, exclude, ctl.signal)
        .then((rows) => {
          if (!ctl.signal.aborted) setGot((g) => ({ key, busy: { ...(g.key === key ? g.busy : {}), [id]: rows } }))
        })
        .catch(() => undefined)
    }
    return () => ctl.abort()
  }, [ids, day, exclude, key])
  return got.key === key ? got.busy : {}
}
