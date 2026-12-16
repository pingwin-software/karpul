import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '../test/render'
import { Popover } from './Popover'

const me = { id: 1, name: 'Ana Test', admin: false }

function rect(left: number, top: number, width = 0, height = 0): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

/** jsdom lays nothing out: the anchor and the fixed mark measure what a browser would say. */
function measure(anchor: DOMRect, mark: DOMRect) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('popover-origin')) return mark
    if (this.dataset.anchor) return anchor
    return rect(0, 0)
  })
}

function open() {
  const anchor = document.createElement('input')
  anchor.dataset.anchor = '1'
  document.body.appendChild(anchor)
  render(
    <Popover anchor={anchor} onClose={() => {}} className="place-list">
      places
    </Popover>,
    { me },
  )
  return { anchor, pop: document.querySelector<HTMLElement>('.place-list')! }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.querySelectorAll('[data-anchor]').forEach((el) => el.remove())
})

describe('Popover', () => {
  it('sits under its anchor where rects and fixed boxes count from one corner', () => {
    measure(rect(40, 100, 300, 40), rect(0, 0))
    const { pop } = open()
    expect(pop.style.top).toBe('144px')
    expect(pop.style.left).toBe('40px')
    expect(pop.style.visibility).toBe('visible')
  })

  it('still sits under it when a keyboard has panned the page under WebKit', () => {
    // The fixed mark at 0,0 measures 220 above what is on screen: so does the popover's own 0.
    measure(rect(40, 100, 300, 40), rect(0, -220))
    const { pop } = open()
    expect(pop.style.top).toBe('364px')
    expect(pop.style.left).toBe('40px')
  })
})
