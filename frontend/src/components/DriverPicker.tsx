import { useId, useState } from 'react'
import { useT } from '../lib/i18n'
import { useMe } from '../lib/me'
import { marks, MIN_SEARCH } from '../lib/people'
import { usePeopleSearch } from '../lib/usePeopleSearch'
import { Avatar } from './Avatar'
import { CheckIcon, ChevronDownIcon } from './icons'
import { Popover } from './Popover'
import { SearchField } from './SearchField'

export interface Driver {
  id: number
  name: string
}

interface Props {
  value: Driver
  /** The admin filling in the form: listed first, as "you". */
  meId: number
  onChange: (driver: Driver) => void
}

/**
 * The form's driver line, for an admin adding a ride: the same line that
 * says who drives, made into a control. A tap opens a search over the people
 * with an account, so a company car can be booked in a colleague's name.
 * Until two letters are typed it offers only the driver chosen and you;
 * nobody else is loaded before that (`usePeopleSearch`).
 * Everyone else gets the plain line (the ride is theirs).
 */
export function DriverPicker({ value, meId, onChange }: Props) {
  const t = useT()
  const me = useMe()
  const id = useId()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [query, setQuery] = useState('')
  const { q, people, stale, loading, failed, retry } = usePeopleSearch(query)

  const shown: Driver[] = q
    ? // You first, then everyone the search found.
      (people ?? []).map((p) => ({ id: p.id, name: p.display_name })).sort((a, b) => Number(b.id === meId) - Number(a.id === meId))
    : value.id === meId
      ? [value]
      : [value, { id: meId, name: me.name }]

  return (
    <>
      <button
        type="button"
        className="form-driver form-driver-pick"
        aria-haspopup="listbox"
        aria-expanded={anchor !== null}
        aria-controls={anchor ? id : undefined}
        aria-label={t.form.pickDriver(value.name)}
        onClick={(e) => {
          setQuery('')
          setAnchor(anchor ? null : e.currentTarget)
        }}
      >
        <Avatar name={value.name} size="sm" />
        <span className="form-driver-name">{value.name}</span>
        <span className="form-driver-role">{value.id === meId ? t.form.driver : t.form.drivenBy}</span>
        <ChevronDownIcon size={18} className="control-chevron" />
      </button>
      {anchor && (
        <Popover id={id} role="dialog" aria-label={t.form.pickDriverTitle} anchor={anchor} align="stretch" className="people-pick" onClose={() => setAnchor(null)}>
          <SearchField autoFocus autoCapitalize="words" label={t.form.searchPeople} loading={loading} maxLength={80} value={query} onChange={setQuery} />
          <div className={stale ? 'listbox people-pick-list is-stale' : 'listbox people-pick-list'} role="listbox" aria-label={t.form.pickDriverTitle} aria-busy={loading}>
            {shown.map((p) => {
              const on = p.id === value.id
              return (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  aria-label={p.name}
                  className={on ? 'option option-on people-pick-option' : 'option people-pick-option'}
                  disabled={stale}
                  onClick={() => {
                    onChange(p)
                    setAnchor(null)
                  }}
                >
                  <Avatar name={p.name} size="sm" />
                  <span className="option-text">
                    {marks(p.name, q).map((m, k) => (m.hit ? <mark key={k}>{m.text}</mark> : <span key={k}>{m.text}</span>))}
                    {p.id === meId && <span className="control-hint">{t.detail.you}</span>}
                  </span>
                  {on && <CheckIcon size={18} />}
                </button>
              )
            })}
            {q === '' ? (
              <p className="people-pick-note">{t.detail.searchMin(MIN_SEARCH)}</p>
            ) : failed ? (
              <p className="people-pick-note">
                {t.common.somethingWrong}{' '}
                <button type="button" className="link" onClick={retry}>
                  {t.offline.retry}
                </button>
              </p>
            ) : shown.length === 0 && !loading ? (
              <p className="people-pick-note">{t.form.noPeople}</p>
            ) : null}
          </div>
        </Popover>
      )}
    </>
  )
}
