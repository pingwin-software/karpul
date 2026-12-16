/**
 * Where a popover goes (components/Popover.tsx), as plain arithmetic.
 *
 * A popover is a `position: fixed` box placed from its anchor's
 * `getBoundingClientRect()`, and the two do not always count from the same
 * corner. With a phone's keyboard up the page is panned under a smaller
 * visual viewport: a fixed box stays with the layout viewport, while WebKit
 * (every browser on an iPhone) measures rects from what is on screen. Placed
 * straight from the rect, the list of places sat above its field by however
 * far the screen had jumped.
 *
 * So the popover measures instead of guessing the browser: a fixed mark at
 * 0,0 (`origin`, its own rect) says where fixed boxes start in rect
 * coordinates. It reads 0,0 where the two agree, and minus the pan where
 * they do not.
 */

/** A rect's edges, as `getBoundingClientRect()` gives them. */
export interface Edges {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Corner {
  left: number
  top: number
}

/** The part of the page on screen, in rect coordinates. */
export interface View extends Corner {
  width: number
  height: number
}

/** The window as far as placing goes; `visualViewport` is missing in old browsers and in tests. */
export interface Viewport {
  innerWidth: number
  innerHeight: number
  visualViewport?: { offsetLeft: number; offsetTop: number; width: number; height: number } | null
}

const PAD = 8
const GAP = 4

/**
 * What is on screen, in rect coordinates: the visual viewport, which a
 * keyboard shrinks while `innerHeight` stays as it was. Its offset is counted
 * from the layout viewport, which is where `origin` sits.
 */
export function viewOf(origin: Corner, win: Viewport): View {
  const vv = win.visualViewport
  if (!vv) return { left: origin.left, top: origin.top, width: win.innerWidth, height: win.innerHeight }
  return { left: origin.left + vv.offsetLeft, top: origin.top + vv.offsetTop, width: vv.width, height: vv.height }
}

/**
 * The popover's `left` and `top` as a fixed box: under the anchor, above it
 * (`up`) when what is on screen runs out below, and never off the screen.
 */
export function placePopover(
  anchor: Edges,
  size: { width: number; height: number },
  view: View,
  origin: Corner,
  align: 'left' | 'right' | 'stretch',
): { left: number; top: number; up: boolean } {
  const right = view.left + view.width
  const bottom = view.top + view.height
  let left = align === 'right' ? anchor.right - size.width : anchor.left
  left = Math.max(view.left + PAD, Math.min(left, right - PAD - size.width))
  let top = anchor.bottom + GAP
  const up = top + size.height > bottom - PAD
  if (up) top = Math.max(view.top + PAD, Math.min(anchor.top - GAP - size.height, bottom - PAD - size.height))
  return { left: left - origin.left, top: top - origin.top, up }
}
