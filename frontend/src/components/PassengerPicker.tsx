import { useId, useRef, useState } from 'react'
import { useT } from '../lib/i18n'
import { addable, marks, MIN_SEARCH, type Person } from '../lib/people'
import { usePeopleSearch } from '../lib/usePeopleSearch'
import type { Ride } from '../lib/types'
import { Avatar } from './Avatar'
import { CheckIcon, PlusIcon } from './icons'
import { SearchField } from './SearchField'

interface Props {
  /** The car someone is put in; none when the people are picked for something else (`among`). */
  ride?: Ride
  busy: boolean
  onPick: (person: Person) => void
  onCancel: () => void
  /** Who may be picked; by default `addable`, the colleagues not in the car yet. */
  candidates?: (people: Person[], ride: Ride, query: string) => Person[]
  /** Who may be picked when there is no ride to ask (the guest list): wins over `candidates`. */
  among?: (people: Person[], query: string) => Person[]
  /** The search box's words; by default *Search colleagues*. */
  label?: string
}

/** At most this many names under the search box; typing narrows it down. */
const SHOWN = 8
/** A name's row, in px: the highlight glides by whole rows (`.psearch-option` in styles/sheets.css). */
const ROW = 52

/**
 * Putting a colleague in the car: a search over the people with an account,
 * never a typed name (backend: join_ride refuses one nobody answers to). An
 * admin picking a driver for a car whose driver cancelled uses it too, with
 * `drivable` as its `candidates`.
 *
 * Nobody is loaded until `MIN_SEARCH` letters are typed (`usePeopleSearch`);
 * the names of the last answer stay, dimmed, while the next one is on its
 * way. Arrows move through the list, Enter takes the lit name, Escape empties
 * the box (`SearchField`) and then closes it.
 *
 * Motion, each one layer moved by transform or opacity: one highlight glides
 * from name to name, an answer rises in whole (never row by row), the panel
 * grows to it where the browser can animate a height, and the plus of the
 * name taken turns into a tick while the seat is saved.
 */
export function PassengerPicker({ ride, busy, onPick, onCancel, candidates = addable, among, label }: Props) {
  const t = useT()
  const listId = useId()
  const list = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [lit, setLit] = useState({ q: '', i: 0 })
  /** The name just taken: its plus is a tick until the picker goes. */
  const [picked, setPicked] = useState<number | null>(null)
  const { q, people, shownFor, stale, loading, failed, retry } = usePeopleSearch(query)

  // The server did the matching; here only who may not be picked goes (already in the car, on the list).
  const matches = !people ? [] : among ? among(people, '') : ride ? candidates(people, ride, '') : []
  const shown = matches.slice(0, SHOWN)
  const searchLabel = label ?? t.detail.findColleague
  const active = shown.length === 0 ? -1 : lit.q === q ? Math.min(lit.i, shown.length - 1) : 0
  const optionId = (i: number) => `${listId}-${i}`
  const mayPick = !busy && !stale

  const pick = (p: Person) => {
    setPicked(p.id)
    onPick(p)
  }
  const move = (by: number) => {
    if (shown.length === 0) return
    const i = (active + by + shown.length) % shown.length
    setLit({ q, i })
    list.current?.querySelector(`#${CSS.escape(optionId(i))}`)?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <div className="pax-pick psearch">
      <div className="psearch-bar">
        <SearchField
          type="text"
          autoFocus
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          label={searchLabel}
          loading={loading}
          autoCapitalize="words"
          maxLength={80}
          value={query}
          onChange={(value) => {
            setQuery(value)
            setPicked(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              move(e.key === 'ArrowDown' ? 1 : -1)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (active >= 0 && mayPick) pick(shown[active])
            } else if (e.key === 'Escape' && !query) {
              // An empty box closes; with words in it Escape empties it first. Neither closes the sheet around it.
              e.preventDefault()
              e.stopPropagation()
              onCancel()
            }
          }}
        />
        <button type="button" className="psearch-cancel" onClick={onCancel}>
          {t.common.cancel}
        </button>
      </div>

      <div id={listId} ref={list} className={`psearch-list${stale ? ' is-stale' : ''}${shown.length === 0 && !loading ? ' is-bare' : ''}`} role="listbox" aria-label={searchLabel} aria-busy={loading}>
        {active >= 0 && <span className="psearch-glow" style={{ transform: `translateY(${active * ROW}px)` }} aria-hidden="true" />}
        <div className="psearch-rows" key={shownFor}>
          {shown.map((p, i) => (
            <button
              key={p.id}
              id={optionId(i)}
              type="button"
              role="option"
              aria-selected={i === active}
              aria-label={p.display_name}
              className={`psearch-option${i === active ? ' is-lit' : ''}${p.id === picked ? ' is-picked' : ''}`}
              disabled={!mayPick}
              // A tap must not take the focus from the box before it lands.
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => (lit.q !== q || lit.i !== i) && setLit({ q, i })}
              onClick={() => pick(p)}
            >
              <Avatar name={p.display_name} size="sm" />
              <span className="psearch-name">
                {marks(p.display_name, q).map((m, k) => (m.hit ? <mark key={k}>{m.text}</mark> : <span key={k}>{m.text}</span>))}
              </span>
              <span className="psearch-add" aria-hidden="true">
                <PlusIcon size={15} />
                <CheckIcon size={15} />
              </span>
            </button>
          ))}
        </div>
        {shown.length === 0 &&
          (q === '' ? (
            <p className="psearch-note">{t.detail.searchMin(MIN_SEARCH)}</p>
          ) : failed ? (
            <p className="psearch-note">
              {t.common.somethingWrong}{' '}
              <button type="button" className="link" onClick={retry}>
                {t.offline.retry}
              </button>
            </p>
          ) : loading ? (
            <div className="psearch-wait" aria-hidden="true">
              {[62, 44, 54].map((w) => (
                <span key={w} className="psearch-ghost">
                  <span className="skel psearch-ghost-face" />
                  <span className="skel" style={{ width: `${w}%` }} />
                </span>
              ))}
            </div>
          ) : (
            <p className="psearch-note">{t.form.noPeople}</p>
          ))}
        {matches.length > SHOWN && <p className="psearch-note psearch-more">{t.detail.moreColleagues(matches.length - SHOWN)}</p>}
      </div>
      <p className="sr-only" role="status">
        {people && !stale ? t.detail.peopleFound(matches.length) : ''}
      </p>
    </div>
  )
}
