import { describe, expect, it } from 'vitest'
import { concerns, daysLabel, hasLeft, isoWeekday, lineLabel, mySeats, newsForMe, nextBusDay, runsOn, tripOf, tripsOn } from './buses'
import type { BusAnnouncement, BusBoard, BusLine } from './types'

const line = (over: Partial<BusLine> = {}): BusLine => ({
  id: 1,
  provider_id: 1,
  provider: 'Lasta',
  provider_phone: null,
  name: '',
  origin: 'Novi Sad',
  destination: 'Beograd',
  stops: [],
  departure_time: '06:45:00',
  arrival_time: null,
  days: '12345',
  seats: 3,
  note: '',
  active: true,
  ...over,
})

const said = (over: Partial<BusAnnouncement> = {}): BusAnnouncement => ({
  id: 1,
  provider_id: 1,
  provider: 'Lasta',
  line_id: null,
  day: null,
  kind: 'info',
  delay_minutes: null,
  body: '',
  author: 'Lasta',
  by_provider: true,
  until: '2026-12-31',
  created_at: '2026-12-08T08:00:00Z',
  ...over,
})

// 2026-12-08 is a Tuesday.
const TUE = '2026-12-08'
const WED = '2026-12-09'
const SAT = '2026-12-12'
const morning = line()
const evening = line({ id: 2, origin: 'Beograd', destination: 'Novi Sad', departure_time: '16:30:00' })
const board = (over: Partial<BusBoard> = {}): BusBoard => ({ lines: [evening, morning], days: [], announcements: [], ...over })

describe('the timetable', () => {
  it('knows the ISO weekday of a local date', () => {
    expect(isoWeekday(TUE)).toBe(2)
    expect(isoWeekday('2026-12-13')).toBe(7)
  })

  it('runs a line only on its days', () => {
    expect(runsOn(morning, TUE)).toBe(true)
    expect(runsOn(morning, SAT)).toBe(false)
  })

  it('lists a day in order of departure, and nothing on a day off', () => {
    expect(tripsOn(board(), TUE, 7).map((t) => t.line.id)).toEqual([1, 2])
    expect(tripsOn(board(), SAT, 7)).toEqual([])
    expect(tripsOn(board({ lines: [line({ active: false })] }), TUE, 7)).toEqual([])
  })

  it('says a bus has left from its minute on', () => {
    expect(hasLeft(morning, TUE, new Date(2026, 11, 8, 6, 44))).toBe(false)
    expect(hasLeft(morning, TUE, new Date(2026, 11, 8, 6, 45))).toBe(true)
    expect(hasLeft(morning, WED, new Date(2026, 11, 8, 23, 0))).toBe(false)
  })

  it('words the days a line runs on', () => {
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    expect(daysLabel('12345', names, 'Every day')).toBe('Mon–Fri')
    expect(daysLabel('1234567', names, 'Every day')).toBe('Every day')
    expect(daysLabel('135', names, 'Every day')).toBe('Mon, Wed, Fri')
    expect(daysLabel('12367', names, 'Every day')).toBe('Mon–Wed, Sat, Sun')
  })

  it('names a line by its name, or its time and way', () => {
    expect(lineLabel(morning)).toBe('06:45 Novi Sad → Beograd')
    expect(lineLabel(line({ name: 'Morning bus' }))).toBe('Morning bus')
  })

  it('finds the next day a bus runs', () => {
    expect(nextBusDay(board(), SAT)).toBe('2026-12-14')
    expect(nextBusDay(board(), TUE)).toBe(TUE)
    expect(nextBusDay(board({ lines: [] }), SAT)).toBe(SAT)
  })
})

describe('a departure', () => {
  const riders = [
    { id: 7, name: 'Ana Anić' },
    { id: 8, name: 'Marko Marić' },
  ]
  const taken = board({ days: [{ line_id: 1, date: TUE, riders }] })
  const early = new Date(2026, 11, 8, 5, 0)

  it('counts the free seats and knows your own', () => {
    const trip = tripOf(taken, morning, TUE, 7, early)
    expect([trip.free, trip.mine, trip.cancelled, trip.delay, trip.left]).toEqual([1, true, false, 0, false])
    expect(tripOf(taken, morning, TUE, 9, early).mine).toBe(false)
    expect(tripOf(taken, morning, WED, 7, early).free).toBe(3)
  })

  it('is cancelled by word about that day, for the line or the whole provider', () => {
    expect(tripOf(board({ announcements: [said({ kind: 'cancelled', line_id: 1, day: TUE })] }), morning, TUE, 7, early).cancelled).toBe(true)
    expect(tripOf(board({ announcements: [said({ kind: 'cancelled', day: TUE })] }), evening, TUE, 7, early).cancelled).toBe(true)
    expect(tripOf(board({ announcements: [said({ kind: 'cancelled', line_id: 2, day: TUE })] }), morning, TUE, 7, early).cancelled).toBe(false)
    expect(tripOf(board({ announcements: [said({ kind: 'cancelled', line_id: 1, day: WED })] }), morning, TUE, 7, early).cancelled).toBe(false)
    expect(tripOf(board({ announcements: [said({ kind: 'cancelled', day: TUE, provider_id: 2 })] }), morning, TUE, 7, early).cancelled).toBe(false)
  })

  it('runs late by the newest word', () => {
    const news = [said({ id: 2, kind: 'delay', day: TUE, delay_minutes: 30 }), said({ id: 1, kind: 'delay', day: TUE, delay_minutes: 10 })]
    expect(tripOf(board({ announcements: news }), morning, TUE, 7, early).delay).toBe(30)
  })
})

describe('what is yours', () => {
  const me = [{ id: 7, name: 'Ana Anić' }]
  const mine = board({
    days: [
      { line_id: 2, date: WED, riders: me },
      { line_id: 1, date: WED, riders: me },
      { line_id: 1, date: TUE, riders: [{ id: 8, name: 'Marko Marić' }] },
      { line_id: 1, date: '2026-12-01', riders: me },
    ],
  })

  it('lists your seats from today on, in order', () => {
    expect(mySeats(mine, 7, TUE).map((t) => [t.date, t.line.id])).toEqual([
      [WED, 1],
      [WED, 2],
    ])
  })

  it('shows you the news about a bus you are on, and only that', () => {
    const news = [
      said({ id: 1, kind: 'delay', line_id: 1, day: WED, delay_minutes: 15 }),
      said({ id: 2, kind: 'cancelled', line_id: 1, day: TUE }),
      said({ id: 3, body: 'New stop' }),
      said({ id: 4, body: 'Other company', provider_id: 9 }),
    ]
    expect(newsForMe({ ...mine, announcements: news }, 7, TUE).map((a) => a.id)).toEqual([1, 3])
    expect(newsForMe({ ...mine, announcements: news }, 99, TUE)).toEqual([])
  })

  it('matches an announcement to a line and a day', () => {
    expect(concerns(said({ line_id: 2 }), morning, TUE)).toBe(false)
    expect(concerns(said({ day: WED }), morning, TUE)).toBe(false)
    expect(concerns(said(), morning, TUE)).toBe(true)
  })
})
