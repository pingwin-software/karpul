import { useEffect, useState, type CSSProperties } from 'react'
import { setDecorations, useHoliday } from '../../lib/holiday'
import { useT } from '../../lib/i18n'
import { SantaHat } from './SantaHat'

/**
 * The holiday decorations (lib/holiday.ts says when). All of it is for the
 * eye only: hidden from a screen reader and deaf to taps. The styles are in
 * styles/holiday.css; under reduced motion the lights hold still and it does
 * not snow.
 */

/** Bulbs strung along the top edge of the app. */
export function HolidayLights() {
  const { on } = useHoliday()
  return on ? <div className="holiday-lights" aria-hidden="true" /> : null
}

/** A number in 0..1 that is always the same for the same flake, so a re-render never reshuffles the snow. */
function scatter(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

function flakeStyle(i: number, once: boolean): CSSProperties {
  const secs = once ? 5 + scatter(i, 3) * 3 : 9 + scatter(i, 3) * 9
  return {
    left: `${(scatter(i, 1) * 100).toFixed(2)}%`,
    ['--size' as string]: `${(3 + scatter(i, 2) * 5).toFixed(1)}px`,
    ['--drift' as string]: `${(scatter(i, 4) * 80 - 40).toFixed(0)}px`,
    animationDuration: `${secs.toFixed(2)}s`,
    // Endless snow is already falling when the screen opens; a flurry starts from the top.
    animationDelay: `${(once ? scatter(i, 5) * 2.5 : -scatter(i, 5) * secs).toFixed(2)}s`,
  }
}

function Snow({ flakes, once = false }: { flakes: number; once?: boolean }) {
  return (
    <div className={once ? 'snow snow-once' : 'snow'} aria-hidden="true">
      {Array.from({ length: flakes }, (_, i) => (
        <span key={i} className="snow-flake" style={flakeStyle(i, once)} />
      ))}
    </div>
  )
}

/** Quiet snow behind the sign-in card. */
export function Snowfall() {
  const { on } = useHoliday()
  return on ? <Snow flakes={40} /> : null
}

/** The slowest flake of a flurry: its delay and its fall. */
const FLURRY_MS = 11_000
let flurried = false

/** One short flurry over the app, once per page load, then it is gone. */
export function Flurry() {
  const { on } = useHoliday()
  const [falling, setFalling] = useState(() => !flurried)
  useEffect(() => {
    if (!on || !falling) return
    flurried = true
    const id = setTimeout(() => setFalling(false), FLURRY_MS)
    return () => clearTimeout(id)
  }, [on, falling])
  return on && falling ? <Snow flakes={28} once /> : null
}

/** The off switch at the foot of the dock, between the appearance and the language; in season only. */
export function HolidaySwitch() {
  const t = useT()
  const { season, on } = useHoliday()
  if (!season) return null
  return (
    <label className="switch-row holiday-switch">
      <span className="switch-row-text">
        <span className="switch-row-title">{t.theme.holiday}</span>
      </span>
      <input type="checkbox" checked={on} onChange={(e) => setDecorations(e.target.checked)} />
    </label>
  )
}

/** The same switch as a row of the *You* tab's settings. */
export function HolidayRow() {
  const t = useT()
  const { season, on } = useHoliday()
  if (!season) return null
  return (
    <label className="switch-row group-row drawer-item holiday-row">
      <span className="tile tile-green" aria-hidden="true">
        <svg width="18" height="18" viewBox="-20 -30 52 40">
          <SantaHat />
        </svg>
      </span>
      <span className="drawer-item-label">{t.theme.holiday}</span>
      <input type="checkbox" checked={on} onChange={(e) => setDecorations(e.target.checked)} />
    </label>
  )
}
