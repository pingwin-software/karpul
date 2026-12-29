import { describe, expect, it } from 'vitest'
import { inSeason, msToNextDay } from './holiday'

describe('inSeason', () => {
  it('opens on 24 December and closes after 14 January', () => {
    expect(inSeason(new Date(2026, 11, 23, 23, 59, 59))).toBe(false)
    expect(inSeason(new Date(2026, 11, 24, 0, 0, 0))).toBe(true)
    expect(inSeason(new Date(2026, 11, 31, 23, 59))).toBe(true)
    expect(inSeason(new Date(2027, 0, 1))).toBe(true)
    expect(inSeason(new Date(2027, 0, 14, 23, 59, 59))).toBe(true)
    expect(inSeason(new Date(2027, 0, 15, 0, 0, 0))).toBe(false)
  })
  it('comes round every year and stays away the rest of it', () => {
    expect(inSeason(new Date(2031, 11, 25))).toBe(true)
    for (let m = 1; m <= 10; m++) expect(inSeason(new Date(2027, m, 24))).toBe(false)
  })
})

describe('msToNextDay', () => {
  it('counts to the next midnight, across the year too', () => {
    expect(msToNextDay(new Date(2026, 11, 23, 23, 59, 0))).toBe(60_000)
    expect(msToNextDay(new Date(2026, 11, 31, 23, 0, 0))).toBe(3_600_000)
    expect(msToNextDay(new Date(2027, 0, 1, 0, 0, 0))).toBe(86_400_000)
  })
})
