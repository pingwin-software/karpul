import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { addDays, fmtShortDate, parseISODate, startOfWeek, toISODate, todayISO } from '../lib/dates'
import { useT } from '../lib/i18n'
import { intlTag } from '../lib/locale'
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'
import { Popover } from './Popover'

interface Props {
  value: string
  onChange: (iso: string) => void
  label: string
  disabled?: boolean
  /** `control` is a form field; `link` is the small "Jump to…" text button;
   * `title` is a heading that opens the calendar (the week above the day pills). */
  variant?: 'control' | 'link' | 'title'
  linkText?: string
  /** Why a day cannot be picked (a shared car taken then), or null: such a day is red and not pressable. */
  busy?: (iso: string) => string | null
  /** The month on screen changed (any day of it), so the caller can fetch what `busy` reads. */
  onMonth?: (iso: string) => void
}

/** A month calendar in a popover, replacing the native date input. */
export function DatePicker({ value, onChange, label, disabled, variant = 'control', linkText, busy, onMonth }: Props) {
  const t = useT()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const id = useId()

  return (
    <>
      <button
        type="button"
        className={variant === 'control' ? 'control' : variant === 'link' ? 'link' : 'date-title'}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-controls={anchor ? id : undefined}
        disabled={disabled}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        {variant === 'link' ? (
          (linkText ?? t.dates.jumpTo)
        ) : variant === 'title' ? (
          <>
            <span className="date-title-text">{linkText}</span>
            <ChevronDownIcon size={16} />
          </>
        ) : (
          <>
            <span className="control-icon">
              <CalendarIcon size={16} />
            </span>
            <span className="control-value">{fmtShortDate(value)}</span>
          </>
        )}
      </button>
      {anchor && (
        <Popover id={id} role="dialog" aria-label={label} anchor={anchor} align={variant === 'link' ? 'right' : 'left'} className="cal-pop" onClose={() => setAnchor(null)}>
          <Calendar
            value={value}
            busy={busy}
            onMonth={onMonth}
            onPick={(iso) => {
              onChange(iso)
              setAnchor(null)
            }}
          />
        </Popover>
      )}
    </>
  )
}

interface CalendarProps {
  value: string
  onPick: (iso: string) => void
  busy?: (iso: string) => string | null
  onMonth?: (iso: string) => void
  /** The ride form's calendar: the days cascade in and the month slides. */
  flashy?: boolean
}

function Calendar({ value, onPick, busy, onMonth, flashy }: CalendarProps) {
  const t = useT()
  const selected = parseISODate(value)
  const [view, setView] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1))
  const [dir, setDir] = useState(0)
  const today = todayISO()

  // Six rows from the Monday on or before the 1st, so the grid never jumps in height.
  const first = startOfWeek(view)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  const weekdays = Array.from({ length: 7 }, (_, i) => addDays(first, i).toLocaleDateString(intlTag(), { weekday: 'narrow' }))
  const monthLabel = view.toLocaleDateString(intlTag(), { month: 'long', year: 'numeric' })
  // The month a picker opens on is the value's, which the caller already has.
  const shift = (n: number) => {
    const next = new Date(view.getFullYear(), view.getMonth() + n, 1)
    setDir(n)
    setView(next)
    onMonth?.(toISODate(next))
  }

  return (
    <div className={flashy ? 'cal cal-flashy' : 'cal'}>
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label={t.dates.prevMonth} onClick={() => shift(-1)}>
          <ChevronLeftIcon />
        </button>
        <strong key={flashy ? monthLabel : undefined} className={flashy ? 'cal-month' : undefined}>
          {monthLabel}
        </strong>
        <button type="button" className="icon-btn" aria-label={t.dates.nextMonth} onClick={() => shift(1)}>
          <ChevronRightIcon />
        </button>
      </div>
      <div
        key={flashy ? monthLabel : undefined}
        className={flashy ? `cal-grid ${dir < 0 ? 'cal-from-left' : dir > 0 ? 'cal-from-right' : ''}` : 'cal-grid'}
        role="grid"
      >
        {weekdays.map((w, i) => (
          <span key={i} className="cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          const iso = toISODate(d)
          const why = busy?.(iso) ?? null
          const cls = [
            'cal-day',
            d.getMonth() !== view.getMonth() && 'cal-day-out',
            iso === today && 'cal-day-today',
            iso === value && 'cal-day-selected',
            why && 'cal-day-busy',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <button
              key={iso}
              type="button"
              className={cls}
              aria-pressed={iso === value}
              aria-label={why ? `${fmtShortDate(iso)}: ${why}` : fmtShortDate(iso)}
              title={why ?? undefined}
              style={flashy ? ({ '--i': (i % 7) + Math.floor(i / 7) } as CSSProperties) : undefined}
              disabled={!!why && iso !== value}
              onClick={() => onPick(iso)}
            >
              {d.getDate()}
            </button>
          )
        })}
      </div>
      <div className="cal-foot">
        <button
          type="button"
          className="link"
          onClick={() => {
            setView(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
            onPick(today)
          }}
        >
          {t.common.today}
        </button>
      </div>
    </div>
  )
}

/** How many of the coming days the strip under the page offers. */
const STRIP_DAYS = 21

/**
 * The ride form's day: a big tear-off calendar page with the coming three weeks
 * under it, one tap each, and the full month a tap on the page away. Picking a
 * day rolls the new date into the page, glides the strip's green pill to it and
 * sends a thin light across the card.
 */
export function DayHero({ value, onChange, label, busy, onMonth }: Omit<Props, 'variant' | 'linkText' | 'disabled'>) {
  const t = useT()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [burst, setBurst] = useState(0)
  const id = useId()
  const strip = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const today = todayISO()
  const start = parseISODate(today)
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => toISODate(addDays(start, i)))

  const pick = (iso: string) => {
    if (iso === value) return
    onChange(iso)
    setBurst((b) => b + 1)
  }

  // Keep the picked day in the middle of the strip (by scrolling the strip
  // itself: scrollIntoView would scroll the sheet too).
  useEffect(() => {
    const box = strip.current
    const chip = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !chip) return
    const left = chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2
    box.scrollTo({ left: Math.max(0, left), behavior: burst ? 'smooth' : 'auto' })
    // One green pill glides from the old day to the new one.
    const pill = thumb.current
    if (pill) {
      pill.style.width = `${chip.offsetWidth}px`
      pill.style.height = `${chip.offsetHeight}px`
      pill.style.transform = `translate(${chip.offsetLeft}px, ${chip.offsetTop}px)`
      pill.classList.toggle('dh-thumb-busy', chip.classList.contains('dh-chip-busy'))
      if (!pill.classList.contains('dh-thumb-ready')) requestAnimationFrame(() => pill.classList.add('dh-thumb-ready'))
    }
  }, [value, burst])

  const d = parseISODate(value)
  const diff = Math.round((d.getTime() - start.getTime()) / 86_400_000)
  const weekday = d.toLocaleDateString(intlTag(), { weekday: 'long' })
  const rel = diff === 0 ? t.common.today : diff === 1 ? t.common.tomorrow : diff > 1 ? t.dates.inDays(diff) : null
  const full = d.toLocaleDateString(intlTag(), { day: 'numeric', month: 'long', year: 'numeric' })
  const why = busy?.(value) ?? null

  return (
    <div className="dh">
      <button
        type="button"
        className={why ? 'dh-card dh-card-busy' : 'dh-card'}
        aria-label={`${label}: ${fmtShortDate(value)}`}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-controls={anchor ? id : undefined}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        {burst > 0 && (
          <span key={`sheen${burst}`} className="dh-fx" aria-hidden="true">
            <span className="dh-sheen" />
          </span>
        )}
        <span className="dh-page-wrap" aria-hidden="true">
          <span className="dh-page">
            <span className="dh-page-month">
              <span key={`${d.getMonth()}`} className={burst ? 'dh-roll' : undefined}>
                {d.toLocaleDateString(intlTag(), { month: 'short' })}
              </span>
            </span>
            <span className="dh-page-num">
              <span key={value} className={burst ? 'dh-roll' : undefined}>
                {d.getDate()}
              </span>
            </span>
          </span>
        </span>
        <span className="dh-text" key={`t${value}`}>
          <span className={burst ? 'dh-rel dh-rise' : 'dh-rel'}>{rel ?? weekday}</span>
          <span className={burst ? 'dh-full dh-rise dh-rise-2' : 'dh-full'}>{rel ? `${weekday}, ${full}` : full}</span>
          {why && <span className="dh-why">{why}</span>}
        </span>
        <span className="dh-open" aria-hidden="true">
          <CalendarIcon size={20} />
        </span>
      </button>

      <div className="dh-strip" ref={strip} role="group" aria-label={t.dates.pickDay}>
        <span className="dh-thumb" ref={thumb} aria-hidden="true" />
        {days.map((iso, i) => {
          const day = parseISODate(iso)
          const no = busy?.(iso) ?? null
          const on = iso === value
          const weekend = day.getDay() === 0 || day.getDay() === 6
          const cls = ['dh-chip', on && 'dh-chip-on', no && 'dh-chip-busy', weekend && 'dh-chip-weekend', day.getDate() === 1 && 'dh-chip-first']
            .filter(Boolean)
            .join(' ')
          return (
            <button
              key={iso}
              type="button"
              className={cls}
              style={{ '--i': i } as CSSProperties}
              aria-pressed={on}
              aria-label={no ? `${fmtShortDate(iso)}: ${no}` : fmtShortDate(iso)}
              title={no ?? undefined}
              disabled={!!no && !on}
              onClick={() => pick(iso)}
            >
              <span className="dh-chip-wd">{i === 0 ? t.common.today : day.toLocaleDateString(intlTag(), { weekday: 'short' })}</span>
              <span className="dh-chip-num">{day.getDate()}</span>
              <span className="dh-chip-mo">{day.toLocaleDateString(intlTag(), { month: 'short' })}</span>
            </button>
          )
        })}
      </div>

      {anchor && (
        <Popover id={id} role="dialog" aria-label={label} anchor={anchor} align="stretch" className="cal-pop cal-pop-flashy" onClose={() => setAnchor(null)}>
          <Calendar
            value={value}
            busy={busy}
            onMonth={onMonth}
            flashy
            onPick={(iso) => {
              pick(iso)
              setAnchor(null)
            }}
          />
        </Popover>
      )}
    </div>
  )
}
