import { useState, type FormEvent } from 'react'
import { errMsg } from '../lib/errors'
import { addGroup, addGroupMember, addGuest, removeGroup, removeGroupMember, removeGuest, renameGroup, useGuestList } from '../lib/guests'
import { useT } from '../lib/i18n'
import { fold, type Person } from '../lib/people'
import { useMe } from '../lib/me'
import { Avatar } from './Avatar'
import { PlusIcon, UserIcon, XIcon } from './icons'
import { PassengerPicker } from './PassengerPicker'
import { Sheet } from './Sheet'

interface Props {
  onClose: () => void
  /** Opened over another sheet (the ride form). */
  stacked?: boolean
}

/** What the name field is for: a new group, or the open one's new name. */
type Naming = 'new' | 'rename' | null

/**
 * Your guest list and your groups: the people who get into the private rides
 * you drive (backend: routers/guests.py). The guest list is the one every
 * private ride is for unless you say otherwise; beside it you keep a few named
 * groups (the chips on top, one open at a time) and say on a ride's form which
 * of them it is for. Each is filled in from the people with an account, the
 * way a colleague is put in a car. Taking someone off leaves a seat they
 * already have alone; that is the passenger list's job.
 */
export function GuestList({ onClose, stacked = false }: Props) {
  const t = useT()
  const me = useMe()
  const { guests, groups } = useGuestList()
  // Which list is open: 0 is the guest list, else a group's id.
  const [open, setOpen] = useState(0)
  const [adding, setAdding] = useState(false)
  const [naming, setNaming] = useState<Naming>(null)
  // Deleting a group takes a second tap.
  const [sure, setSure] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const group = groups.find((g) => g.id === open) ?? null
  const people = group ? group.members : guests

  async function run(call: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      await call()
      return true
    } catch (e) {
      setError(errMsg(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const show = (id: number) => {
    setOpen(id)
    setAdding(false)
    setNaming(null)
    setSure(false)
    setError(null)
  }

  async function saveName(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    const wanted = name.trim()
    if (!wanted) return
    if (naming === 'rename' && group) {
      if (await run(() => renameGroup(group.id, wanted))) setNaming(null)
      return
    }
    let made = 0
    const ok = await run(async () => {
      const list = await addGroup(wanted)
      made = list.groups.find((g) => g.name.toLowerCase() === wanted.toLowerCase())?.id ?? 0
    })
    if (ok) {
      show(made)
      setAdding(true)
    }
  }

  const listed = new Set(people.map((g) => g.id))
  const among = (all: Person[], query: string) => {
    const q = fold(query.trim())
    return all.filter((p) => p.id !== me.id && !listed.has(p.id) && (!q || fold(p.display_name).includes(q)))
  }
  const add = (id: number) => (group ? addGroupMember(group.id, id) : addGuest(id))
  const remove = (id: number) => (group ? removeGroupMember(group.id, id) : removeGuest(id))

  return (
    <Sheet id="guests-title" title={t.guests.title} className="guests" stacked={stacked} onClose={onClose}>
      <p className="hint">{t.guests.lead}</p>
      <div className="guest-tabs" role="tablist" aria-label={t.guests.lists}>
        <button type="button" role="tab" aria-selected={!group && naming !== 'new'} className={!group && naming !== 'new' ? 'chip chip-on' : 'chip'} onClick={() => show(0)}>
          {t.guests.everyone}
        </button>
        {groups.map((g) => (
          <button key={g.id} type="button" role="tab" aria-selected={g.id === group?.id && naming !== 'new'} className={g.id === group?.id && naming !== 'new' ? 'chip chip-on' : 'chip'} onClick={() => show(g.id)}>
            {g.name}
          </button>
        ))}
        <button
          type="button"
          className={naming === 'new' ? 'chip chip-on guest-tab-new' : 'chip guest-tab-new'}
          disabled={busy}
          onClick={() => {
            setName('')
            setAdding(false)
            setError(null)
            setNaming('new')
          }}
        >
          <PlusIcon size={15} />
          {t.guests.newGroup}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {naming && (
        <form className="guest-name" onSubmit={(e) => void saveName(e)}>
          <input
            autoFocus
            maxLength={40}
            aria-label={t.guests.groupName}
            placeholder={t.guests.groupNamePlaceholder}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {naming === 'new' ? t.guests.create : t.common.save}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => setNaming(null)}>
            {t.common.cancel}
          </button>
        </form>
      )}
      {naming !== 'new' && (
        <>
          <ul className="group pax-list" aria-label={group ? group.name : t.guests.everyone}>
            {people.length === 0 && (
              <li className="pax-slot">
                <div className="pax-row pax-free">
                  <span className="pax-empty" aria-hidden="true" />
                  <span className="pax-name">
                    <span className="pax-pickup">{t.guests.empty}</span>
                  </span>
                </div>
              </li>
            )}
            {people.map((g) => (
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
                    onClick={() => void run(() => remove(g.id))}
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
              onPick={(person) => void run(() => add(person.id)).then(() => setAdding(false))}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button type="button" className="add-row add-row-quiet" disabled={busy} onClick={() => setAdding(true)}>
              <UserIcon size={18} />
              {t.guests.add}
            </button>
          )}
          {group && naming !== 'rename' && (
            <div className="guest-group-foot">
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => {
                  setName(group.name)
                  setNaming('rename')
                }}
              >
                {t.guests.rename}
              </button>
              {sure ? (
                <>
                  <button type="button" className="link" disabled={busy} onClick={() => setSure(false)}>
                    {t.common.cancel}
                  </button>
                  <button type="button" className="link link-danger" disabled={busy} onClick={() => void run(() => removeGroup(group.id)).then((ok) => ok && show(0))}>
                    {t.guests.removeGroupSure(group.name)}
                  </button>
                </>
              ) : (
                <button type="button" className="link link-danger" disabled={busy} onClick={() => setSure(true)}>
                  {t.guests.removeGroup}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
