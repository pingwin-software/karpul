import { useEffect, useId, useState } from 'react'
import { api } from '../lib/api'
import { useT } from '../lib/i18n'
import { addable, type Person } from '../lib/people'
import type { Ride } from '../lib/types'
import { Avatar } from './Avatar'
import { SearchIcon, XIcon } from './icons'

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

/**
 * Putting a colleague in the car: a search over the people with an account,
 * never a typed name (backend: join_ride refuses one nobody answers to). An
 * admin picking a driver for a car whose driver cancelled uses it too, with
 * `drivable` as its `candidates`.
 */
export function PassengerPicker({ ride, busy, onPick, onCancel, candidates = addable, among, label }: Props) {
  const t = useT()
  const listId = useId()
  const [people, setPeople] = useState<Person[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let live = true
    api
      .people()
      .then((p) => live && setPeople(p))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])

  const matches = !people ? [] : among ? among(people, query) : ride ? candidates(people, ride, query) : []
  const searchLabel = label ?? t.detail.findColleague
  const shown = matches.slice(0, SHOWN)

  return (
    <div className="pax-pick people-pick">
      <div className="pax-add">
        <label className="input-icon people-pick-search">
          <SearchIcon size={16} />
          <input
            type="text"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-label={searchLabel}
            placeholder={searchLabel}
            maxLength={80}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Enter takes the only match left, the way a search box should.
              if (e.key === 'Enter') {
                e.preventDefault()
                if (shown.length === 1 && !busy) onPick(shown[0])
              }
            }}
          />
        </label>
        <button type="button" className="icon-btn" aria-label={t.common.cancel} onClick={onCancel}>
          <XIcon size={18} />
        </button>
      </div>
      <div id={listId} className="listbox people-pick-list" role="listbox" aria-label={searchLabel}>
        {people === null ? (
          <p className="people-pick-note">{failed ? t.common.somethingWrong : t.common.loading}</p>
        ) : shown.length === 0 ? (
          <p className="people-pick-note">{t.form.noPeople}</p>
        ) : (
          shown.map((p) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={false}
              className="option people-pick-option"
              disabled={busy}
              onClick={() => onPick(p)}
            >
              <Avatar name={p.display_name} size="sm" />
              <span className="option-text">{p.display_name}</span>
            </button>
          ))
        )}
        {matches.length > SHOWN && <p className="people-pick-note">{t.detail.moreColleagues(matches.length - SHOWN)}</p>}
      </div>
    </div>
  )
}
