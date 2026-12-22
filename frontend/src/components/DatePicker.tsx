import { useEffect, useId, useRef, useState } from 'react'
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
  /** The ride form's calendar, laid into the form: as wide as its card, and the month slides the way you went. */
  inline?: boolean
}

function Calendar({ value, onPick, busy, onMonth, inline }: CalendarProps) {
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
    <div className={inline ? 'cal cal-inline' : 'cal'}>
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label={t.dates.prevMonth} onClick={() => shift(-1)}>
          <ChevronLeftIcon />
        </button>
        <strong className={inline ? 'cal-month' : undefined}>{monthLabel}</strong>
        <button type="button" className="icon-btn" aria-label={t.dates.nextMonth} onClick={() => shift(1)}>
          <ChevronRightIcon />
        </button>
      </div>
      <div
        key={inline ? monthLabel : undefined}
        className={inline && dir ? `cal-grid ${dir < 0 ? 'cal-from-left' : 'cal-from-right'}` : 'cal-grid'}
        role="grid"
      >
        {weekdays.map((w, i) => (
          <span key={i} className="cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((d) => {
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

/**
 * The ride form's day: one big button, a tear-off calendar page with the day
 * spelled out beside it. A tap unfolds the month right under it, in the form
 * (as iOS lays a date picker into its list), so nothing floats over the form
 * or flips above it on a short screen. Picking a day folds the month away and
 * rolls the new date into the page.
 */
export function DayHero({ value, onChange, label, busy, onMonth }: Omit<Props, 'variant' | 'linkText' | 'disabled'>) {
  const t = useT()
  const [open, setOpen] = useState(false)
  // The month stays in the page while it folds away, and leaves it afterwards.
  const [shown, setShown] = useState(false)
  const [burst, setBurst] = useState(0)
  const id = useId()
  const foldRef = useRef<HTMLDivElement>(null)
  const start = parseISODate(todayISO())

  const toggle = () => {
    if (!open) setShown(true)
    setOpen(!open)
  }

  // Escape folds the month away and leaves the sheet under it open: both
  // handlers live on window, so this one listens first and stops the other.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  // The whole month comes on screen as it unfolds: the sheet scrolls along
  // with its growing lower edge, frame by frame, so there is one movement
  // (a scroll asked for up front would stop at the end of a box still short).
  useEffect(() => {
    const fold = foldRef.current
    if (!open || !fold) return
    let scroller: HTMLElement | null = fold.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    if (!scroller) return
    const box = scroller
    const until = performance.now() + 500
    let frame = 0
    const follow = () => {
      const over = fold.getBoundingClientRect().bottom + 12 - box.getBoundingClientRect().bottom
      if (over > 0) box.scrollTop += over
      if (performance.now() < until) frame = requestAnimationFrame(follow)
    }
    frame = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(frame)
  }, [open])

  const pick = (iso: string) => {
    setOpen(false)
    if (iso === value) return
    onChange(iso)
    setBurst((b) => b + 1)
  }

  const d = parseISODate(value)
  const diff = Math.round((d.getTime() - start.getTime()) / 86_400_000)
  const weekday = d.toLocaleDateString(intlTag(), { weekday: 'long' })
  const rel = diff === 0 ? t.common.today : diff === 1 ? t.common.tomorrow : diff > 1 ? t.dates.inDays(diff) : null
  const thisYear = d.getFullYear() === start.getFullYear()
  const full = d.toLocaleDateString(intlTag(), { day: 'numeric', month: 'short', year: thisYear ? undefined : 'numeric' })
  const why = busy?.(value) ?? null

  return (
    <div className={open ? 'dh dh-is-open' : 'dh'}>
      <button
        type="button"
        className={why ? 'dh-card dh-card-busy' : 'dh-card'}
        aria-label={`${label}: ${fmtShortDate(value)}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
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
          <span className="dh-open-text">{t.dates.change}</span>
          <span className="dh-open-chev">
            <ChevronDownIcon size={14} />
          </span>
        </span>
      </button>

      <div
        ref={foldRef}
        id={id}
        role="group"
        aria-label={label}
        className="dh-fold"
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && !open) setShown(false)
        }}
      >
        <div className="dh-fold-in">{shown && <Calendar value={value} busy={busy} onMonth={onMonth} inline onPick={pick} />}</div>
      </div>
    </div>
  )
}
