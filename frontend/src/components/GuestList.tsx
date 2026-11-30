import { useState } from 'react'
import { errMsg } from '../lib/errors'
import { addGuest, removeGuest, useGuestList } from '../lib/guests'
import { useT } from '../lib/i18n'
import { fold, type Person } from '../lib/people'
import { useMe } from '../lib/me'
import { Avatar } from './Avatar'
import { UserIcon, XIcon } from './icons'
import { PassengerPicker } from './PassengerPicker'
import { Sheet } from './Sheet'

interface Props {
  onClose: () => void
  /** Opened over another sheet (the ride form). */
  stacked?: boolean
}

/**
 * Your guest list: the people who get into the private rides you drive
 * (backend: routers/guests.py). One list for all of them, filled in from the
 * people with an account the way a colleague is put in a car. Taking someone
 * off leaves a seat they already have alone; that is the passenger list's job.
 */
export function GuestList({ onClose, stacked = false }: Props) {
  const t = useT()
  const me = useMe()
  const { guests } = useGuestList()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(call: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await call()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const listed = new Set(guests.map((g) => g.id))
  const among = (people: Person[], query: string) => {
    const q = fold(query.trim())
    return people.filter((p) => p.id !== me.id && !listed.has(p.id) && (!q || fold(p.display_name).includes(q)))
  }

  return (
    <Sheet id="guests-title" title={t.guests.title} className="guests" stacked={stacked} onClose={onClose}>
      <p className="hint">{t.guests.lead}</p>
      {error && <p className="error">{error}</p>}
      <ul className="group pax-list" aria-label={t.guests.title}>
        {guests.length === 0 && (
          <li className="pax-slot">
            <div className="pax-row pax-free">
              <span className="pax-empty" aria-hidden="true" />
              <span className="pax-name">
                <span className="pax-pickup">{t.guests.empty}</span>
              </span>
            </div>
          </li>
        )}
        {guests.map((g) => (
          <li key={g.id} className="pax-slot">
            <div className="pax-row">
              <Avatar name={g.display_name} />
              <span className="pax-name">
                <span className="pax-name-row">
                  <span className="pax-name-text">{g.display_name}</span>
                </span>
              </span>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                title={t.guests.remove(g.display_name)}
                aria-label={t.guests.remove(g.display_name)}
                disabled={busy}
                onClick={() => void run(() => removeGuest(g.id))}
              >
                <XIcon size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {adding ? (
        <PassengerPicker
          busy={busy}
          among={among}
          label={t.form.searchPeople}
          onPick={(person) => void run(() => addGuest(person.id)).then(() => setAdding(false))}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="add-row add-row-quiet" disabled={busy} onClick={() => setAdding(true)}>
          <UserIcon size={18} />
          {t.guests.add}
        </button>
      )}
    </Sheet>
  )
}
