import { describe, expect, it } from 'vitest'
import { secretTaps } from './secretTaps'

describe('secretTaps', () => {
  it('opens on the fifth tap within three seconds, and starts over after', () => {
    let clock = 0
    let opened = 0
    const tap = secretTaps(() => opened++, () => clock)
    for (let i = 0; i < 4; i++) {
      tap()
      clock += 500
    }
    expect(opened).toBe(0)
    tap()
    expect(opened).toBe(1)
    tap()
    expect(opened).toBe(1)
  })

  it('does not open when the taps are spread out', () => {
    let clock = 0
    let opened = 0
    const tap = secretTaps(() => opened++, () => clock)
    for (let i = 0; i < 10; i++) {
      tap()
      clock += 800
    }
    expect(opened).toBe(0)
  })
})
