import { useCallback } from 'react'

/**
 * What a ride answers a mouse with (the styles are the *Hover* block in
 * `styles/themes.css`). Nothing here re-renders: the pointer writes attributes
 * and custom properties straight onto the elements, and CSS does the moving,
 * transforms and opacity only, so no row is ever laid out again for a hover.
 * A finger sees none of it: the handlers ignore every pointer but a mouse,
 * and the styles sit behind `(hover: hover) and (pointer: fine)`.
 */

/** The seats of a car as discs: faces first, then the free seats as rings. */
export interface Crew {
  /** Whose face is drawn, in the order they got in. */
  faces: string[]
  /** The people there was no disc for (a disc reading `+2`). */
  more: number
  /** Empty rings drawn, one per free seat. */
  rings: number
  /** Free seats that did not fit as rings: one ring with this number in it. */
  ringCount: number
}

/** The most discs a row's trailing slot holds. */
export const CREW_DISCS = 4

/**
 * Who is in the car, in at most `cap` discs, without ever understating a
 * number: people who do not fit become `+n`, free seats that do not fit become
 * one ring with their count.
 */
export function crewDiscs(names: readonly string[], free: number, cap = CREW_DISCS): Crew {
  free = Math.max(0, free)
  if (names.length + free <= cap) return { faces: [...names], more: 0, rings: free, ringCount: 0 }
  const forFaces = cap - (free > 0 ? 1 : 0)
  const faces = names.length <= forFaces ? [...names] : names.slice(0, forFaces - 1)
  const more = names.length - faces.length
  const left = cap - faces.length - (more ? 1 : 0)
  return free <= left ? { faces, more, rings: free, ringCount: 0 } : { faces, more, rings: 0, ringCount: free }
}

/** A row as measured: x positions from the row's left edge, in px. */
export interface RowFit {
  /** Where the text column ends. */
  textRight: number
  /** Where the destination's text ends; null when the row shows no route (a named ride). */
  toRight: number | null
  /** The arrow and the destination share a line (a wrapped route has nothing to stretch). */
  sameLine: boolean
  /** Where the longest line of the row's text ends. */
  inkRight: number
  /** Where the faces would start; null when the car has no seats to show. */
  crewLeft: number | null
}

const GAP = 4
/** The road a car needs to be seen driving, and the longest it gets. */
export const WAY_MIN = 16
export const WAY_MAX = 34

/**
 * What a row has room for: the faces need the slot beside the text free, and
 * the route stretches by whatever is left before them, or not at all. Decided
 * from the row as it stands, so a hover never wraps a line or covers a word.
 */
export function rowRoom(m: RowFit): { way: number; peek: boolean } {
  const peek = m.crewLeft !== null && m.inkRight + GAP <= m.crewLeft
  if (m.toRight === null || !m.sameLine) return { way: 0, peek }
  const limit = peek && m.crewLeft !== null ? m.crewLeft - GAP : m.textRight
  const way = Math.min(WAY_MAX, Math.floor(limit - m.toRight))
  return { way: way >= WAY_MIN ? way : 0, peek }
}

/** Where an element's text ends, from the row's left edge (the element's own box may be wider). */
function inkRight(el: Element, rowLeft: number): number {
  const range = document.createRange()
  range.selectNodeContents(el)
  const rect = range.getBoundingClientRect()
  return rect.width ? rect.right - rowLeft : 0
}

const right = (el: HTMLElement) => el.offsetLeft + el.offsetWidth

/**
 * Measures a ride's row (`.session`) and writes what it has room for onto it:
 * `data-way` with `--way` (how far the route stretches) and `data-peek` (the
 * faces fit). The route's own parts are read through `offset*`, which a
 * transform still running from the last hover does not move.
 */
export function fitRow(row: HTMLElement) {
  const text = row.querySelector<HTMLElement>('.group-text')
  if (!text) return
  const way = row.querySelector<HTMLElement>('.session-way')
  const to = row.querySelector<HTMLElement>('.session-to')
  const from = row.querySelector<HTMLElement>('.session-from')
  const trail = row.querySelector<HTMLElement>('.session-trail')
  const crew = row.querySelector<HTMLElement>('.session-crew')
  const rowLeft = row.getBoundingClientRect().left
  let ink = 0
  for (const line of text.children) {
    const routed = line.contains(to) && way && to && from
    ink = Math.max(ink, routed ? Math.max(right(from), right(way), right(to)) : inkRight(line, rowLeft))
  }
  const fit = rowRoom({
    textRight: right(text),
    toRight: to ? right(to) : null,
    sameLine: !!way && !!to && Math.abs(way.offsetTop + way.offsetHeight / 2 - (to.offsetTop + to.offsetHeight / 2)) < 8,
    inkRight: ink,
    crewLeft: trail && crew ? right(trail) - crew.offsetWidth : null,
  })
  row.toggleAttribute('data-way', fit.way > 0)
  row.style.setProperty('--way', `${fit.way}px`)
  row.toggleAttribute('data-peek', fit.peek)
}

/**
 * One highlight for a whole list, gliding from row to row under the mouse
 * instead of each row lighting up by itself (the way the tab bar's pill and
 * the segmented control's thumb move one marker). The row under the pointer
 * gets `data-hot`; the marker, an absolutely placed child of the list, gets
 * `data-on` and where to be (`--glide-y`, `--glide-h`). `onRow` sees a row
 * just before it turns hot, to measure it. Returns what undoes it.
 */
export function glide(list: HTMLElement, rowSelector: string, markerSelector: string, onRow?: (row: HTMLElement) => void): () => void {
  let hot: HTMLElement | null = null

  const set = (row: HTMLElement | null) => {
    if (row === hot) return
    hot?.removeAttribute('data-hot')
    hot = row
    const marker = list.querySelector<HTMLElement>(markerSelector)
    if (!row) {
      marker?.removeAttribute('data-on')
      return
    }
    onRow?.(row)
    row.setAttribute('data-hot', '')
    if (!marker) return
    const item = row.closest('li') ?? row
    // Coming from outside the list it fades in where it is needed; it only
    // glides from a place it can still be seen in.
    const fresh = !marker.hasAttribute('data-on') && getComputedStyle(marker).opacity === '0'
    if (fresh) marker.style.transition = 'none'
    marker.style.setProperty('--glide-y', `${item.offsetTop}px`)
    marker.style.setProperty('--glide-h', `${item.offsetHeight}px`)
    if (fresh) {
      void marker.offsetWidth
      marker.style.transition = ''
    }
    marker.setAttribute('data-on', '')
  }
  const over = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') set((e.target as Element).closest<HTMLElement>(rowSelector))
  }
  const leave = () => set(null)

  list.addEventListener('pointerover', over)
  list.addEventListener('pointerleave', leave)
  return () => {
    list.removeEventListener('pointerover', over)
    list.removeEventListener('pointerleave', leave)
    set(null)
  }
}

/** `glide` as a ref for the list: `<ul ref={useGlide('.row', '.marker')}>`. */
export function useGlide<T extends HTMLElement>(rowSelector: string, markerSelector: string, onRow?: (row: HTMLElement) => void) {
  return useCallback((list: T | null) => (list ? glide(list, rowSelector, markerSelector, onRow) : undefined), [rowSelector, markerSelector, onRow])
}

/** How quickly the card follows the pointer, and how slowly it settles once the pointer has gone (ms). */
const FOLLOW = 90
const SETTLE = 220
const TILT_PROPS = ['--tx', '--ty', '--gx', '--gy', '--lit']

/**
 * A card that leans under the mouse, with a light where the pointer is.
 * Every frame the card moves a part of the way to where the pointer asks it
 * to be, so it never snaps: not when the pointer comes in at a corner, not
 * when it leaves. It writes `--tx` / `--ty` (-1…1 across the card), `--gx` /
 * `--gy` (the pointer, in px), `--lit` (0…1) and `data-tilt` while any of it
 * is on; at rest the card carries none of them. Reduced motion gets no tilt.
 * Returns what undoes it.
 */
export function tilt(el: HTMLElement): () => void {
  // Where the card is, and where the pointer wants it.
  const now = { x: 0, y: 0, gx: 0, gy: 0, lit: 0 }
  const want = { x: 0, y: 0, gx: 0, gy: 0, lit: 0 }
  let raf = 0
  let last = 0

  const rest = () => {
    now.x = now.y = now.lit = last = 0
    el.removeAttribute('data-tilt')
    for (const p of TILT_PROPS) el.style.removeProperty(p)
  }
  const frame = (time: number) => {
    raf = 0
    const dt = last ? Math.min(64, time - last) : 16
    last = time
    const k = 1 - Math.exp(-dt / (want.lit ? FOLLOW : SETTLE))
    now.x += (want.x - now.x) * k
    now.y += (want.y - now.y) * k
    now.gx += (want.gx - now.gx) * k
    now.gy += (want.gy - now.gy) * k
    now.lit += (want.lit - now.lit) * k
    if (!want.lit && now.lit < 0.004) return rest()
    el.setAttribute('data-tilt', '')
    el.style.setProperty('--tx', now.x.toFixed(4))
    el.style.setProperty('--ty', now.y.toFixed(4))
    el.style.setProperty('--gx', `${now.gx.toFixed(1)}px`)
    el.style.setProperty('--gy', `${now.gy.toFixed(1)}px`)
    el.style.setProperty('--lit', now.lit.toFixed(4))
    raf = requestAnimationFrame(frame)
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // The pointer is read against the card as it is laid out, not as it leans.
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height) return
    const fx = (e.clientX - box.left) / box.width
    const fy = (e.clientY - box.top) / box.height
    want.gx = fx * el.offsetWidth
    want.gy = fy * el.offsetHeight
    want.x = Math.max(-1, Math.min(1, fx * 2 - 1))
    want.y = Math.max(-1, Math.min(1, fy * 2 - 1))
    // The light starts under the pointer rather than sliding in from a corner.
    if (now.lit < 0.004) {
      now.gx = want.gx
      now.gy = want.gy
    }
    want.lit = 1
    if (!raf) raf = requestAnimationFrame(frame)
  }
  const leave = () => {
    want.x = want.y = want.lit = 0
    if (!raf && now.lit) raf = requestAnimationFrame(frame)
  }

  el.addEventListener('pointermove', move)
  el.addEventListener('pointerleave', leave)
  return () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerleave', leave)
    cancelAnimationFrame(raf)
    rest()
  }
}

/** `tilt` as a ref for the card: `<div ref={useTilt()}>`. */
export function useTilt<T extends HTMLElement>() {
  return useCallback((el: T | null) => (el ? tilt(el) : undefined), [])
}
