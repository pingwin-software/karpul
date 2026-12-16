import { describe, expect, it } from 'vitest'
import { placePopover, viewOf } from './popover'

const size = { width: 200, height: 150 }
const SAME = { left: 0, top: 0 }
const screen = { innerWidth: 390, innerHeight: 844 }

describe('viewOf', () => {
  it('is the window where there is no visual viewport to ask', () => {
    expect(viewOf(SAME, screen)).toEqual({ left: 0, top: 0, width: 390, height: 844 })
  })

  it('is what the keyboard leaves, not the whole window', () => {
    const win = { ...screen, visualViewport: { offsetLeft: 0, offsetTop: 0, width: 390, height: 500 } }
    expect(viewOf(SAME, win).height).toBe(500)
  })

  it('starts at the pan where rects count from the layout viewport', () => {
    const win = { ...screen, visualViewport: { offsetLeft: 0, offsetTop: 220, width: 390, height: 500 } }
    expect(viewOf(SAME, win)).toEqual({ left: 0, top: 220, width: 390, height: 500 })
  })

  it('starts at zero where rects count from what is on screen (WebKit)', () => {
    const win = { ...screen, visualViewport: { offsetLeft: 0, offsetTop: 220, width: 390, height: 500 } }
    // The fixed mark at 0,0 measures minus the pan there.
    expect(viewOf({ left: 0, top: -220 }, win)).toEqual({ left: 0, top: 0, width: 390, height: 500 })
  })
})

describe('placePopover', () => {
  const view = viewOf(SAME, screen)

  it('hangs under the anchor, by its left edge', () => {
    const anchor = { left: 40, top: 100, right: 340, bottom: 140 }
    expect(placePopover(anchor, size, view, SAME, 'left')).toEqual({ left: 40, top: 144, up: false })
  })

  it('lines up with the right edge when asked', () => {
    const anchor = { left: 40, top: 100, right: 340, bottom: 140 }
    expect(placePopover(anchor, size, view, SAME, 'right').left).toBe(140)
  })

  it('stays on the screen sideways', () => {
    const anchor = { left: 300, top: 100, right: 380, bottom: 140 }
    expect(placePopover(anchor, size, view, SAME, 'left').left).toBe(390 - 8 - 200)
  })

  it('goes above the anchor when the screen runs out below', () => {
    const anchor = { left: 40, top: 760, right: 340, bottom: 800 }
    expect(placePopover(anchor, size, view, SAME, 'left')).toEqual({ left: 40, top: 760 - 4 - 150, up: true })
  })

  it('goes above the anchor when the keyboard has taken the room below', () => {
    const win = { ...screen, visualViewport: { offsetLeft: 0, offsetTop: 0, width: 390, height: 480 } }
    const anchor = { left: 40, top: 380, right: 340, bottom: 420 }
    expect(placePopover(anchor, size, viewOf(SAME, win), SAME, 'left')).toEqual({ left: 40, top: 380 - 4 - 150, up: true })
  })

  it('follows the field when the keyboard has panned the page under WebKit', () => {
    // The screen jumped 220px: the field measures 100 from the top of what is
    // on screen, and a fixed box 0 from the top of the layout viewport is 220 above it.
    const origin = { left: 0, top: -220 }
    const win = { ...screen, visualViewport: { offsetLeft: 0, offsetTop: 220, width: 390, height: 500 } }
    const anchor = { left: 40, top: 100, right: 340, bottom: 140 }
    expect(placePopover(anchor, size, viewOf(origin, win), origin, 'left')).toEqual({ left: 40, top: 144 + 220, up: false })
  })

  it('is placed the same where the pan is already in the rects', () => {
    const win = { ...screen, visualViewport: { offsetLeft: 0, offsetTop: 220, width: 390, height: 500 } }
    // The same field, measured from the layout viewport: 320 down.
    const anchor = { left: 40, top: 320, right: 340, bottom: 360 }
    expect(placePopover(anchor, size, viewOf(SAME, win), SAME, 'left')).toEqual({ left: 40, top: 144 + 220, up: false })
  })
})
