import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { placePopover, viewOf, type Corner } from '../lib/popover'
import { useBackClose } from '../lib/useBackClose'

interface Props {
  /** The element the popover hangs off. */
  anchor: HTMLElement | null
  onClose: () => void
  children: ReactNode
  /** Which edge of the anchor to line up with; `stretch` also matches its width. */
  align?: 'left' | 'right' | 'stretch'
  className?: string
  role?: string
  'aria-label'?: string
  id?: string
}

/**
 * A floating panel rendered on <body> and positioned against its anchor, so
 * it is never clipped by a scrolling sheet body. Sits below the anchor and
 * flips above when what is on screen runs out (a phone's keyboard takes its
 * share), but never leaves it; it follows the anchor every frame, because the
 * board can reflow under it (a live update) without anything scrolling, and a
 * keyboard pans the page. Where it goes is worked out in lib/popover.ts,
 * from a fixed mark of its own (`origin`): rects and fixed boxes do not count
 * from the same corner in every browser. Closes on an outside tap or
 * Escape. It grows out of the anchor's edge (the
 * `popover-up` class and `transform-origin` say which), so placement reads
 * the layout size (`offsetWidth`) rather than the scaled bounding box.
 */
export function Popover({ anchor, onClose, children, align = 'left', className, role, id, ...aria }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const originRef = useRef<HTMLSpanElement>(null)
  // The phone's back button closes the popover, and the sheet under it
  // stays open: the popover is the topmost layer.
  useBackClose(onClose)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !anchor) return
    const place = (a: DOMRect, origin: Corner) => {
      if (align === 'stretch') el.style.minWidth = `${a.width}px`
      const size = { width: el.offsetWidth, height: el.offsetHeight }
      const { left, top, up } = placePopover(a, size, viewOf(origin, window), origin, align)
      el.style.top = `${top}px`
      el.style.left = `${left}px`
      el.style.transformOrigin = `${up ? 'bottom' : 'top'} ${align === 'right' ? 'right' : 'left'}`
      el.classList.toggle('popover-up', up)
      el.style.visibility = 'visible'
    }
    // Scrolling, a resize, a reflow or a keyboard moves the anchor or what is
    // on screen; place again only when one of them moved.
    let last = ''
    let frame = 0
    const follow = () => {
      const a = anchor.getBoundingClientRect()
      const mark = originRef.current?.getBoundingClientRect()
      const origin: Corner = { left: mark?.left ?? 0, top: mark?.top ?? 0 }
      const vv = window.visualViewport
      const key = `${a.left} ${a.top} ${a.width} ${a.height} ${origin.left} ${origin.top} ${window.innerWidth} ${window.innerHeight} ${vv?.offsetLeft} ${vv?.offsetTop} ${vv?.width} ${vv?.height}`
      if (key !== last) {
        last = key
        place(a, origin)
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [anchor, align])

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor?.contains(t)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Both this and the sheet's Escape handler live on window, so only
        // stopImmediatePropagation keeps the sheet open when a popover closes.
        e.stopImmediatePropagation()
        onClose()
      }
    }
    document.addEventListener('pointerdown', onDown)
    // Capture phase, so the sheet behind does not also close on the same Escape.
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [anchor, onClose])

  return createPortal(
    <>
      <span ref={originRef} className="popover-origin" aria-hidden="true" />
      <div
        ref={ref}
        id={id}
        role={role}
        {...aria}
        className={['popover', className].filter(Boolean).join(' ')}
        style={{ visibility: 'hidden' }}
      >
        {children}
      </div>
    </>,
    document.body,
  )
}
