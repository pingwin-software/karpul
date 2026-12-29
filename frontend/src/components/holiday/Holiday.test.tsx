import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setDecorations } from '../../lib/holiday'
import { render } from '../../test/render'
import { Logo } from '../Logo'
import { HolidayLights, HolidayRow, HolidaySwitch, Snowfall } from './Holiday'

const me = { id: 1, name: 'Ana Anić' }

function screen() {
  const { host } = render(
    <>
      <Logo />
      <HolidayLights />
      <Snowfall />
      <HolidaySwitch />
    </>,
    { me },
  )
  return {
    up: () => ['.santa-hat', '.holiday-lights', '.snow'].map((s) => host.querySelector(s) !== null),
    box: () => host.querySelector<HTMLInputElement>('input[type=checkbox]'),
  }
}
const UP = [true, true, true]
const DOWN = [false, false, false]

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  setDecorations(true)
  vi.useRealTimers()
})

describe('the holiday decorations', () => {
  it('go up at midnight on 24 December in an app left open', () => {
    vi.setSystemTime(new Date(2026, 11, 23, 23, 59, 50))
    const s = screen()
    expect(s.up()).toEqual(DOWN)
    expect(s.box()).toBeNull()
    act(() => vi.advanceTimersByTime(10_000))
    expect(s.up()).toEqual(UP)
    expect(s.box()?.checked).toBe(true)
  })
  it('come down after 14 January, the switch with them', () => {
    vi.setSystemTime(new Date(2027, 0, 14, 23, 59, 50))
    const s = screen()
    expect(s.up()).toEqual(UP)
    act(() => vi.advanceTimersByTime(10_000))
    expect(s.up()).toEqual(DOWN)
    expect(s.box()).toBeNull()
  })
  it('change over when a device that slept through midnight wakes', () => {
    vi.setSystemTime(new Date(2027, 0, 14, 20, 0))
    const s = screen()
    vi.setSystemTime(new Date(2027, 0, 15, 8, 0))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(s.up()).toEqual(DOWN)
  })
  it('are switched off and stay off in this browser, and can come back', () => {
    vi.setSystemTime(new Date(2026, 11, 25, 12, 0))
    const s = screen()
    act(() => s.box()?.click())
    expect(s.up()).toEqual(DOWN)
    expect(s.box()?.checked).toBe(false)
    expect(localStorage.getItem('karpul.holiday')).toBe('off')
    act(() => s.box()?.click())
    expect(s.up()).toEqual(UP)
  })
  it('are switched off from the You tab too', () => {
    vi.setSystemTime(new Date(2026, 11, 25, 12, 0))
    const { host } = render(
      <>
        <HolidayLights />
        <HolidayRow />
      </>,
      { me },
    )
    act(() => host.querySelector<HTMLInputElement>('input')?.click())
    expect(host.querySelector('.holiday-lights')).toBeNull()
  })
  it('leave a plain mark alone', () => {
    vi.setSystemTime(new Date(2026, 11, 25, 12, 0))
    const { host } = render(<Logo plain />, { me })
    expect(host.querySelector('.santa-hat')).toBeNull()
  })
})
