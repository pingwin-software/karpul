import { useState } from 'react'
import { api } from '../lib/api'
import { dropTrip, inTrip, putTrip, tripLeft } from '../lib/buses'
import { fmtDayDate, fmtDayLabel, fmtTime } from '../lib/dates'
import { errMsg } from '../lib/errors'
import { useT } from '../lib/i18n'
import { useMe } from '../lib/me'
import type { Trip } from '../lib/types'
import { Avatar } from './Avatar'
import { ConfirmDialog } from './ConfirmDialog'
import { ArrowRightIcon, PencilIcon } from './icons'
import { Sheet } from './Sheet'

interface Props {
  /** The trip on screen; null when it is no longer there (called off while the sheet was open, or an old link). */
  trip: Trip | null
  onEdit: (trip: Trip) => void
  onNotice: (text: string) => void
  onClose: () => void
}

/**
 * A colleague's trip by train or bus (lib/buses.ts, backend app/trips.py):
 * when and where, the author's own line about it, who is going, and the one
 * thing to do: *I'm coming too*, or *Not coming after all*. Whoever posted it
 * changes it or calls it off instead.
 */
export function TripSheet({ trip, onEdit, onNotice, onClose }: Props) {
  const t = useT()
  const me = useMe()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  if (trip === null) {
    return (
      <Sheet id="trip-title" title={t.trip.modes.train} onClose={onClose} className="panel-short">
        <div className="card empty-card empty-card-short">
          <strong>{t.trip.missing}</strong>
        </div>
      </Sheet>
    )
  }

  const mine = trip.author_id === me.id
  const going = inTrip(trip, me.id)
  const left = tripLeft(trip)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const toggle = () => run(async () => putTrip(await (going ? api.leaveTrip(trip.id) : api.joinTrip(trip.id))))
  const callOff = () =>
    run(async () => {
      await api.deleteTrip(trip.id)
      dropTrip(trip.id)
      onNotice(t.trip.calledOff)
      onClose()
    })

  return (
    <Sheet id="trip-title" title={t.trip.modes[trip.mode]} onClose={onClose} className="trip-sheet">
      <div className="card bus-trip">
        <div className="bus-trip-head">
          <span className="bus-trip-time when-value">{fmtTime(trip.departure_time)}</span>
          <span className="bus-trip-text">
            <strong>
              {trip.origin} <ArrowRightIcon size={14} className="session-arrow" /> {trip.destination}
            </strong>
            <small>
              {fmtDayLabel(trip.ride_date)}, {fmtDayDate(trip.ride_date)}
            </small>
          </span>
          {left && <span className="bus-state">{t.trip.left}</span>}
        </div>
        {trip.note && <p className="bus-trip-note">{trip.note}</p>}
      </div>

      <h3 className="section-title">{t.trip.people(trip.riders.length)}</h3>
      <ul className="group trip-riders">
        {trip.riders.map((r) => (
          <li key={r.id}>
            <div className="group-row">
              <Avatar name={r.name} size="sm" />
              <span className="group-text">
                <strong>{r.name}</strong>
              </span>
            </div>
          </li>
        ))}
      </ul>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!left &&
        (mine ? (
          <div className="trip-own">
            <button type="button" className="btn btn-block" disabled={busy} onClick={() => onEdit(trip)}>
              <PencilIcon size={16} /> {t.common.edit}
            </button>
            <button type="button" className="btn btn-outline-danger btn-block" disabled={busy} onClick={() => setAsking(true)}>
              {t.trip.callOff}
            </button>
          </div>
        ) : (
          <button type="button" className={going ? 'btn btn-block' : 'btn btn-primary btn-block'} disabled={busy} onClick={() => void toggle()}>
            {going ? t.trip.leave : t.trip.join}
          </button>
        ))}

      {asking && (
        <ConfirmDialog
          title={t.trip.callOffTitle}
          body={t.trip.callOffBody(trip.riders.length - 1)}
          confirmLabel={t.trip.callOff}
          busy={busy}
          onConfirm={() => void callOff()}
          onCancel={() => setAsking(false)}
        />
      )}
    </Sheet>
  )
}
