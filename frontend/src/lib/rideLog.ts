import type { Messages } from './i18n'
import { kmByDriver, kmDriven, odometerSpan } from './odometer'
import type { Booking, Ride } from './types'
import { allStops } from './stops'

/**
 * The admin's table of every ride (components/RideLog.tsx), without React:
 * the filters, the column sort, the totals line and the spreadsheet.
 */

export type LogKind = 'all' | 'corporate' | 'own'
export type SortKey = 'date' | 'driver' | 'car' | 'from' | 'to' | 'taken' | 'km' | 'driven'
export interface LogSort {
  key: SortKey
  dir: 1 | -1
}

/** Lower case without accents, so "dordevic" and "djordjevic" both find "Đorđević". */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/dj/g, 'd')
}

export function filterLog(rides: Ride[], kind: LogKind, query: string): Ride[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  return rides.filter((r) => {
    if (kind !== 'all' && r.car_type !== kind) return false
    if (!words.length) return true
    const text = fold(
      [r.driver_name, r.car_name, r.origin, r.destination, ...allStops(r), ...r.bookings.map((b) => b.passenger_name), ...r.legs.map((l) => l.driver_name), r.notes].join(' '),
    )
    // Every word somewhere in the row: "ana octavia" is Ana's rides in the Octavia.
    return words.every((w) => text.includes(w))
  })
}

const chronological = (a: Ride, b: Ride) =>
  a.ride_date.localeCompare(b.ride_date) || a.departure_time.localeCompare(b.departure_time) || a.id - b.id

function compare(key: SortKey, a: Ride, b: Ride): number {
  switch (key) {
    case 'date':
      return chronological(a, b)
    case 'driver':
      return a.driver_name.localeCompare(b.driver_name)
    case 'car':
      return a.car_name.localeCompare(b.car_name)
    case 'from':
      return a.origin.localeCompare(b.origin)
    case 'to':
      return a.destination.localeCompare(b.destination)
    case 'taken':
      return a.bookings.length - b.bookings.length
    case 'km':
      return (a.distance_km ?? -1) - (b.distance_km ?? -1)
    case 'driven':
      return (kmDriven(a) ?? -1) - (kmDriven(b) ?? -1)
  }
}

/** By the column, then by when, so equal cells keep the board's order. */
export function sortLog(rides: Ride[], sort: LogSort): Ride[] {
  return [...rides].sort((a, b) => sort.dir * compare(sort.key, a, b) || chronological(a, b))
}

export function logTotals(rides: Ride[]): { rides: number; pax: number; km: number; driven: number } {
  return {
    rides: rides.length,
    pax: rides.reduce((n, r) => n + r.bookings.length, 0),
    km: Math.round(rides.reduce((n, r) => n + (r.distance_km ?? 0), 0)),
    driven: rides.reduce((n, r) => n + (kmDriven(r) ?? 0), 0),
  }
}

/**
 * Who drove how far, as one cell: "Ana Petrović 120 km, Marko Marković 40 km".
 * With no odometer kept (a ride still to come, an own car, nobody noted it)
 * it is whoever booked the ride, and `wheelBooked` says so; a ride that
 * needs a driver has nobody yet.
 */
export function atWheel(ride: Ride, locale?: string): string {
  if (wheelBooked(ride)) return ride.needs_driver ? '' : ride.driver_name
  return kmByDriver(ride)
    .map((d) => `${d.name} ${d.km.toLocaleString(locale)} km`)
    .join(', ')
}

/** Is the "at the wheel" cell the booking rather than the odometer? */
export function wheelBooked(ride: Ride): boolean {
  return ride.legs.length === 0
}

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')

/** A passenger as the log names them: a client says so, with the company when given. */
export function passengerLabel(b: Booking, client: string): string {
  if (!b.client) return b.passenger_name
  return `${b.passenger_name} (${[client, b.client_company].filter(Boolean).join(', ')})`
}

/**
 * The rows as a spreadsheet opens them in an office in Germany or Serbia:
 * semicolons between cells and a decimal comma (Excel there reads a comma
 * file as one column), a UTF-8 byte order mark so č and ć survive, ISO dates
 * and 24-hour times a spreadsheet recognises. A cell that starts like a
 * formula gets a leading apostrophe, so a note can never run as one.
 */
export function logCsv(rides: Ride[], t: Messages): string {
  const c = t.rideLog.col
  const header = [
    c.date, c.departs, c.back, c.driver, c.phone, c.car, c.type, c.from, c.stops, c.to, c.seats, c.taken, c.passengers, c.waiting, c.km,
    c.odoStart, c.odoEnd, c.driven, c.gap, c.atWheel, c.chipIn, c.note, c.addedBy, c.officeMail,
  ]
  const rows = rides.map((r) => {
    const odo = odometerSpan(r)
    const driven = kmDriven(r)
    return [
    r.ride_date,
    hhmm(r.departure_time),
    hhmm(r.return_time),
    r.driver_name,
    r.driver_phone ?? '',
    r.car_name,
    r.car_type === 'corporate' ? t.rideLog.company : t.rideLog.own,
    r.origin,
    allStops(r).join(', '),
    r.destination,
    String(r.seats),
    String(r.bookings.length),
    r.bookings.map((b) => passengerLabel(b, t.detail.client)).join(', '),
    r.waitlist.map((w) => w.name).join(', '),
    r.distance_km == null ? '' : String(r.distance_km).replace('.', ','),
    odo.start == null ? '' : String(odo.start),
    odo.end == null ? '' : String(odo.end),
    driven == null ? '' : String(driven),
    r.km_gap == null ? '' : String(r.km_gap),
    // Plain digits here: a thousands separator would read as a decimal comma.
    wheelBooked(r)
      ? r.needs_driver ? '' : `${r.driver_name} (${t.rideLog.booked})`
      : kmByDriver(r).map((d) => `${d.name} ${d.km} km`).join(', '),
    r.chip_in,
    r.notes,
    r.added_by_name,
    officeMailCell(r),
    ]
  })
  return '﻿' + [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n'
}

/** When the office was mailed about a shared car, as a spreadsheet reads a local date and time; "" for anything else. */
function officeMailCell(r: Ride): string {
  if (!r.office_mailed_at) return ''
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(r.office_mailed_at) ? r.office_mailed_at : `${r.office_mailed_at}Z`
  const d = new Date(iso)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
