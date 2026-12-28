import { describe, expect, it } from 'vitest'
import { carDay, clashOn, clashText, firstFreeDay, monthGrid } from './carBusy'
import type { CarBusy } from './types'

const ride = (day: string, dep: string, ret: string | null, id = 1): CarBusy => ({
  ride_id: id,
  ride_date: day,
  departure_time: `${dep}:00`,
  return_time: ret ? `${ret}:00` : null,
  driver_name: 'Ana Petrović',
})

describe('clashOn', () => {
  const busy = [ride('2026-11-10', '08:00', '12:00')]

  it('finds a ride holding the car in the hours asked for', () => {
    expect(clashOn(busy, '2026-11-10', '10:00', '14:00')).toBe(busy[0])
    expect(clashOn(busy, '2026-11-10', '07:00', '08:30')).toBe(busy[0])
  })

  it('lets the car be handed over back to back, and other days are free', () => {
    expect(clashOn(busy, '2026-11-10', '12:00', '15:00')).toBeNull()
    expect(clashOn(busy, '2026-11-10', '06:00', '08:00')).toBeNull()
    expect(clashOn(busy, '2026-11-11', '10:00', '14:00')).toBeNull()
  })

  it('holds the car to midnight when there is no return', () => {
    expect(clashOn(busy, '2026-11-10', '06:00', null)).toBe(busy[0])
    const open = [ride('2026-11-10', '15:00', null)]
    expect(clashOn(open, '2026-11-10', '20:00', '21:00')).toBe(open[0])
    expect(clashOn(open, '2026-11-10', '09:00', '15:00')).toBeNull()
  })
})

describe('clashText', () => {
  it('is the server’s own wording', () => {
    expect(clashText(ride('2026-11-10', '08:00', '12:00'))).toBe('That corporate car is already booked by Ana Petrović from 08:00 to 12:00 that day')
    expect(clashText(ride('2026-11-10', '08:00', null))).toBe('That corporate car is already booked by Ana Petrović from 08:00 that day')
  })
})

describe('monthGrid', () => {
  it('is the six weeks from the Monday on or before the 1st', () => {
    // 1 November 2026 is a Sunday.
    expect(monthGrid('2026-11-20')).toEqual({ from: '2026-10-26', to: '2026-12-06' })
  })
})

describe('firstFreeDay', () => {
  const busy = [ride('2026-11-10', '08:00', '12:00', 1), ride('2026-11-11', '07:00', null, 2)]
  const all = () => true

  it('keeps a free day and moves off taken ones to the next free', () => {
    expect(firstFreeDay(busy, all, '2026-11-09', '09:00', '11:00')).toEqual({ free: '2026-11-09', unknown: null })
    expect(firstFreeDay(busy, all, '2026-11-10', '09:00', '11:00')).toEqual({ free: '2026-11-12', unknown: null })
    // Free that day in other hours: the day stays.
    expect(firstFreeDay(busy, all, '2026-11-10', '13:00', '15:00').free).toBe('2026-11-10')
  })

  it('waits for a month that has not come back', () => {
    const known = (d: string) => d < '2026-11-11'
    expect(firstFreeDay(busy, known, '2026-11-10', '09:00', '11:00')).toEqual({ free: null, unknown: '2026-11-11' })
  })
})

describe('carDay', () => {
  const day = '2026-11-10'
  it('says a car with nothing on it is free', () => {
    expect(carDay([ride('2026-11-11', '08:00', '16:00')], day)).toEqual({ text: 'Free all day', free: true })
  })

  it('says when it is taken and by whom', () => {
    const busy = [ride(day, '08:00', '12:00')]
    expect(carDay(busy, day)).toEqual({ text: 'Taken 08:00–12:00 (Ana)', free: false })
  })

  it('names no one when there are several rides, and has a word for no return', () => {
    expect(carDay([ride(day, '08:00', '12:00'), ride(day, '15:00', null, 2)], day)).toEqual({ text: 'Taken 08:00–12:00, from 15:00', free: false })
  })

  it('says a car is out of service rather than who has it', () => {
    expect(carDay([{ ...ride(day, '00:00', null, 0), driver_name: 'Tyres', out_of_service: true }], day)).toEqual({ text: 'Out of service', free: false })
  })
})
