import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { api } from '../lib/api'
import { useT } from '../lib/i18n'
import { useLocale } from '../lib/locale'
import { mapsOn, SEARCH_MIN, SEARCH_PAUSE_MS, useMapConfig, useMapsAllowed } from '../lib/places'
import type { PlaceSuggestion, Point } from '../lib/types'
import { marks } from '../lib/people'
import { MapIcon, PinIcon, SearchIcon, XIcon } from './icons'
import { Popover } from './Popover'

interface Props {
  value: string
  /** The pin the place has, when it has one. */
  point: Point | null
  /** New words, and the pin that goes with them: a suggestion's, or none
   *  when the words were typed (a pin is about the words it was put on). */
  onChange: (value: string, point: Point | null) => void
  /** Another place of the route, so the search looks nearby first. */
  near?: Point | null
  /** Open the map picker for this place; without it there is no map entry. */
  onMap?: () => void
  label: string
  placeholder?: string
  required?: boolean
  autoFocus?: boolean
  maxLength?: number
  /** A search box of its own (the map picker's), drawn as every other one (`.sfield`): the glass at its head, a capsule. */
  search?: boolean
}

/**
 * A place, typed: a text input that suggests as you type, the places Karpul
 * knows first (the offices, the shared cars' homes, places colleagues pinned)
 * and then what the server's place search finds, with *Pick on the map* last
 * (the list opens only when something is found).
 * Picking a suggestion sets the words and the pin together. Typing words
 * nobody suggested is fine too: the place is then just its words. The small
 * map button beside it says whether the place is pinned and opens the picker.
 * No native datalist: the suggestions are a `Popover`, like every other list.
 *
 * It behaves as the app's search boxes do (`SearchField`): a ring spins at
 * the field's end while the server is asked (in place of the glass, when it
 * is a `search` box), a round button there empties the field while it has the
 * focus, what was typed is bold in each suggestion, the last suggestions stay,
 * dimmed, until the next come, and Escape puts the list away before it
 * closes anything. No suggestion is lit until an arrow asks: Enter on typed
 * words is the form's, not a pick.
 */
export function PlaceInput({ value, point, onChange, near, onMap, label, placeholder, required, autoFocus, maxLength = 120, search = false }: Props) {
  const t = useT()
  const locale = useLocale()
  const config = useMapConfig()
  const id = useId()
  const [input, setInput] = useState<HTMLInputElement | null>(null)
  const [open, setOpen] = useState(false)
  /** The last answer, and what it answered: a newer question shows it dimmed until its own lands. */
  const [answer, setAnswer] = useState<{ q: string; list: PlaceSuggestion[] }>({ q: '', list: [] })
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(-1)
  const [query, setQuery] = useState<string | null>(null)
  const map = onMap && mapsOn(config)
  // Without the maps it is a plain text field, as it always was.
  const allowed = useMapsAllowed()

  // Ask once the typing pauses; a newer question cancels the one in flight.
  useEffect(() => {
    if (query === null || !allowed) return
    const q = query.trim()
    if (q.length < SEARCH_MIN) return
    const ctl = new AbortController()
    const timer = window.setTimeout(() => {
      api.places(q, locale, near ?? null, ctl.signal).then(
        (list) => {
          setAnswer({ q, list })
          setActive(-1)
        },
        () => {
          // Offline or throttled: no suggestions, the words still count, and the ring stops.
          if (!ctl.signal.aborted) setAnswer({ q, list: [] })
        },
      )
    }, SEARCH_PAUSE_MS)
    return () => {
      window.clearTimeout(timer)
      ctl.abort()
    }
  }, [query, locale, near, allowed])

  const found = answer.list
  const asked = allowed && query !== null && query.trim().length >= SEARCH_MIN ? query.trim() : ''
  const loading = asked !== '' && answer.q !== asked
  const choices = found.length + (map ? 1 : 0)
  // Only real suggestions open the list (the map entry rides along at its
  // foot); the pin button beside the field is always the way to the map.
  const showing = allowed && open && query !== null && query.trim().length >= SEARCH_MIN && found.length > 0

  function choose(i: number) {
    if (i < found.length) {
      const place = found[i]
      onChange(place.name, { lat: place.lat, lng: place.lng })
    } else if (map) {
      onMap?.()
    }
    setOpen(false)
    setQuery(null)
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (!showing) return
    if (e.key === 'Escape') {
      // The list goes first; the sheet around the field stays.
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % choices)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a <= 0 ? choices - 1 : a - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      // A pick, not the form's submit.
      e.preventDefault()
      choose(active)
    }
  }

  const sourceLabel = (s: PlaceSuggestion['source']) =>
    s === 'office' ? t.map.sourceOffice : s === 'car_home' ? t.map.sourceCar : s === 'learned' ? t.map.sourceLearned : ''

  return (
    <span className={search ? 'place-input place-input-search' : 'place-input'}>
      <span className={`${search ? 'sfield' : 'place-field'}${loading ? ' is-loading' : ''}`}>
        {search ? (
          <span className="sfield-glyph" aria-hidden="true">
            <SearchIcon size={17} />
            <span className="sfield-spin" />
          </span>
        ) : (
          <span className="place-field-spin sfield-spin" aria-hidden="true" />
        )}
        <input
          ref={setInput}
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={showing}
          aria-controls={showing ? id : undefined}
          aria-activedescendant={showing && active >= 0 ? `${id}-${active}` : undefined}
          aria-busy={loading}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={search ? 'search' : undefined}
          required={required}
          autoFocus={autoFocus}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value, null)
            setQuery(e.target.value)
            setOpen(true)
          }}
          onKeyDown={onKey}
          onFocus={() => setFocused(true)}
          // Leaving the field puts the list away; a pick keeps the focus (onMouseDown below).
          onBlur={() => {
            setOpen(false)
            setFocused(false)
          }}
        />
        {focused && value !== '' && !(loading && !search) && (
          <button
            type="button"
            className="sfield-clear"
            aria-label={t.common.clear}
            tabIndex={-1}
            // The field keeps the focus through the tap.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('', null)
              setQuery('')
              setOpen(false)
            }}
          >
            <XIcon size={12} />
          </button>
        )}
      </span>
      {map && (
        <button
          type="button"
          className={point ? 'place-pin place-pin-on' : 'place-pin'}
          aria-label={point ? t.map.movePin(value || label) : t.map.pickOnMap}
          title={point ? t.map.pinned : t.map.pickOnMap}
          onClick={onMap}
        >
          {point ? <PinIcon size={16} /> : <MapIcon size={16} />}
          <span className="place-pin-label">{point ? t.map.pinnedShort : t.map.mapButton}</span>
        </button>
      )}
      {showing && (
        <Popover id={id} role="listbox" aria-label={label} anchor={input} align="stretch" className={loading ? 'listbox place-list is-stale' : 'listbox place-list'} onClose={() => setOpen(false)}>
          {found.map((place, i) => (
            <button
              key={`${place.name}-${i}`}
              id={`${id}-${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              className={i === active ? 'option option-active' : 'option'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              <PinIcon size={16} />
              <span className="option-text">
                {marks(place.name, asked || answer.q).map((m, k) => (m.hit ? <mark key={k}>{m.text}</mark> : <span key={k}>{m.text}</span>))}
                {sourceLabel(place.source) && <span className="control-hint">{sourceLabel(place.source)}</span>}
              </span>
            </button>
          ))}
          {map && (
            <button
              id={`${id}-${found.length}`}
              type="button"
              role="option"
              aria-selected={active === found.length}
              className={active === found.length ? 'option option-map option-active' : 'option option-map'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(found.length)}
            >
              <MapIcon size={16} />
              <span className="option-text">{t.map.pickOnMap}</span>
            </button>
          )}
        </Popover>
      )}
    </span>
  )
}
